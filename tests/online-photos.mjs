import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import process from 'node:process';
import { URL } from 'node:url';
import sharp from 'sharp';
import { createOnlineTestFixtures } from './online-security.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const origin = new URL(process.env.BLOOM_ONLINE_FRONTEND_URL ?? 'http://127.0.0.1:8787');
assert.equal(origin.hostname, '127.0.0.1');
assert.equal(origin.protocol, 'http:');
assert.ok(!origin.username && !origin.password && origin.pathname === '/' && !origin.search && !origin.hash);

function ok(result, action) {
  assert.ok(!result.error, `${action} failed (${result.error?.code ?? 'unknown'}).`);
  return result.data;
}

async function rpc(client, name, args) {
  return ok(await client.rpc(name, args), name);
}

async function request(client, path, method = 'GET', data) {
  const token = client ? ok(await client.auth.getSession(), 'Read disposable session').session?.access_token : undefined;
  const headers = { Origin: origin.origin };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (data) headers['Content-Type'] = 'application/json';
  return globalThis.fetch(new URL(path, origin), { method, headers, body: data ? JSON.stringify(data) : undefined, redirect: 'error' });
}

async function expectJson(response, status, action) {
  assert.equal(response.status, status, action);
  const data = await response.json();
  assert.ok(response.headers.get('cache-control')?.includes('no-store'), `${action}: no-store`);
  return data;
}

function sqlForFixture(statement) {
  const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
  assert.match(database, /^[a-z][a-z0-9_.-]*$/i);
  return execFileSync(process.env.BLOOM_ONLINE_DOCKER ?? 'docker', ['exec', '-i', database, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: `${statement}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 15_000,
  }).trim();
}

function review(photoId) {
  assert.match(photoId, uuid);
  assert.equal(sqlForFixture(`select bloomverse_private.bv_photo_review('${photoId}', true);`), 't', 'Operator review of the disposable photo');
}

async function verifyPhotos(fixtures) {
  const ownerAccount = await fixtures.create('photo-owner');
  const owner = await fixtures.signIn(ownerAccount);
  const viewer = await fixtures.signIn(await fixtures.create('photo-viewer'));
  await rpc(owner, 'bv_accept_rules');
  await rpc(viewer, 'bv_accept_rules');
  const plant = await rpc(owner, 'bv_create_plant', { p_name: 'QA photo fern', p_species: 'Фикус', p_avatar: 'fred' });
  const target = await rpc(owner, 'bv_create_plant', { p_name: 'QA restored orchid', p_species: 'Орхидея', p_avatar: 'bella' });
  assert.ok(uuid.test(plant) && uuid.test(target));
  const list = id => `/api/beta/photos?plantId=${id}`;
  const image = id => `/api/beta/photos/${id}`;
  const backup = id => `/api/beta/backup?plantId=${id}`;
  const encoded = await sharp({ create: { width: 48, height: 32, channels: 3, background: '#4a805c' } })
    .jpeg().withExif({ IFD0: { ImageDescription: 'Disposable EXIF test' } }).toBuffer();
  assert.ok((await sharp(encoded).metadata()).exif, 'Photo fixture must contain EXIF.');

  assert.ok([401, 403].includes((await request(null, list(plant))).status));
  await expectJson(await request(owner, '/api/beta/photos', 'POST', { plantId: plant, date: '2026-11-01', caption: '', inputBase64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64') }), 422, 'reject other file formats');
  const photo = await expectJson(await request(owner, '/api/beta/photos', 'POST', { plantId: plant, date: '2026-11-01', caption: 'QA early photo', inputBase64: encoded.toString('base64') }), 201, 'save photo');
  assert.ok(uuid.test(photo.id) && photo.width === 48 && photo.height === 32 && photo.publicReady === false);
  const result = await request(owner, image(photo.id));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('content-type'), 'image/jpeg');
  assert.ok(result.headers.get('cache-control')?.includes('no-store'));
  const bytes = Buffer.from(await result.arrayBuffer());
  assert.equal((await sharp(bytes).metadata()).exif, undefined);
  assert.ok(bytes.length <= 120_000);
  assert.equal((await rpc(owner, 'bv_game_snapshot', { p_plant_id: plant })).progress.xp, 20);
  log('PASS authenticated upload, server JPEG re-encode, EXIF removal and first-photo activation');

  for (const [path, method, data] of [[list(plant), 'GET'], [image(photo.id), 'GET'], [backup(plant), 'GET'],
    [image(photo.id), 'PATCH', { date: '2026-11-03', caption: 'Unexpected edit' }], [image(photo.id), 'DELETE']]) {
    assert.equal((await request(viewer, path, method, data)).status, 404);
  }
  const direct = await viewer.rpc('bv_photo_read', { p_user_id: randomUserId, p_photo_id: photo.id });
  assert.ok(['42501', 'PGRST202'].includes(direct.error?.code), 'Photo RPC was exposed to the authenticated role.');
  const changed = await expectJson(await request(owner, image(photo.id), 'PATCH', { date: '2026-11-03', caption: 'QA edited photo' }), 200, 'edit photo date and caption');
  assert.equal(changed.date, '2026-11-03');
  assert.equal(changed.caption, 'QA edited photo');
  await rpc(owner, 'bv_set_plant_public', { p_plant_id: plant, p_is_public: true });
  await expectJson(await request(owner, image(photo.id), 'PATCH', { requestPublication: true }), 200, 'request moderation');
  assert.equal((await request(viewer, image(photo.id))).status, 404);
  review(photo.id);
  assert.equal((await request(viewer, image(photo.id))).status, 200);
  await expectJson(await request(owner, image(photo.id), 'PATCH', { requestPublication: false }), 200, 'revoke sharing');
  assert.equal((await request(viewer, image(photo.id))).status, 404);
  log('PASS owner-only access, scoped moderation approval, and immediate revocation');

  const album = await expectJson(await request(owner, backup(plant)), 200, 'download album');
  assert.equal(album.format, 'bloomverse.online.album');
  assert.equal(album.photos.length, 1);
  assert.equal(album.photos[0].caption, 'QA edited photo');
  album.notes.push({ kind: 'leaf', text: 'QA restored note', createdAt: Date.parse('2026-11-03T12:00:00.000Z') });
  const unfounded = { ...album, xp: 9999 };
  await expectJson(await request(owner, '/api/beta/backup', 'POST', { plantId: target, album: unfounded }), 400, 'reject client-supplied XP');
  const upload = { plantId: target, album };
  assert.deepEqual(await expectJson(await request(owner, '/api/beta/backup', 'POST', upload), 200, 'restore album'), { photosAdded: 1, notesAdded: 1 });
  assert.deepEqual(await expectJson(await request(owner, '/api/beta/backup', 'POST', upload), 200, 'repeat restore'), { photosAdded: 0, notesAdded: 0 });
  const restored = await expectJson(await request(owner, list(target)), 200, 'read restored photos');
  assert.equal(restored.length, 1);
  assert.equal(restored[0].publicReady, false);
  const game = await rpc(owner, 'bv_game_snapshot', { p_plant_id: target });
  assert.equal(game.progress.xp, 0);
  assert.equal(game.wallet.coins, 0);
  assert.equal(game.journal.filter(note => note.body === 'QA restored note' && note.xp === 0).length, 1);
  await expectJson(await request(owner, image(photo.id), 'DELETE'), 200, 'delete original photo');
  assert.equal((await request(owner, image(photo.id))).status, 404);
  assert.equal((await rpc(owner, 'bv_game_snapshot', { p_plant_id: plant })).progress.xp, 20);
  log('PASS private photo and diary backup/restore, replay deduplication, and no imported XP or coins');

  assert.match(ownerAccount.id, uuid);
  assert.match(ownerAccount.email, /^bloomverse-photo-owner-[0-9a-f-]{36}@example\.test$/);
  const queued = sqlForFixture(`select count(*) from bloomverse_private.bv_photo_uploads where owner_id = '${ownerAccount.id}';`);
  assert.equal(queued, '1', 'The successful upload remains counted after its photo is deleted.');
  await expectJson(await request(owner, '/api/beta/photos', 'POST', { plantId: target, date: '2026-11-17', caption: 'QA leave for account cascade', inputBase64: encoded.toString('base64') }), 201, 'save a photo for Auth cascade');
  sqlForFixture(`insert into bloomverse_private.bv_photo_uploads(owner_id)
    select u.id from auth.users u cross join generate_series(1,28) where u.id = '${ownerAccount.id}' and u.email = '${ownerAccount.email}';`);
  await expectJson(await request(owner, '/api/beta/photos', 'POST', { plantId: plant, date: '2026-11-20', caption: 'QA monthly limit', inputBase64: encoded.toString('base64') }), 429, 'enforce rolling upload limit after deletion');
  log('PASS successful uploads count toward rolling quota even after deletion');
}

const randomUserId = '00000000-0000-4000-8000-000000000001';

async function main() {
  const fixtures = await createOnlineTestFixtures();
  try { await verifyPhotos(fixtures); }
  finally { await fixtures.close(); }
}

main().catch(failure => {
  error(failure instanceof Error ? failure.message : 'Photo and diary checks failed.');
  process.exitCode = 1;
});
