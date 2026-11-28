import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createECDH, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { URL } from 'node:url';
import { createOnlinePush, validPushEndpoint } from '../deploy/push.mjs';

const user = '00000000-0000-4000-8000-000000000001';
const id = '00000000-0000-4000-8000-000000000002';
const secondaryId = '00000000-0000-4000-8000-000000000003';
const claim = '00000000-0000-4000-8000-000000000004';
const endpoint = 'https://fcm.googleapis.com/fcm/send/disposable';
const secondEndpoint = 'https://updates.push.services.mozilla.com/wpush/v2/disposable';
const keyPair = createECDH('prime256v1');
keyPair.generateKeys();
const publicKey = keyPair.getPublicKey().toString('base64url');
const auth = randomBytes(16).toString('base64url');
const updatedAt = '2026-11-27T16:00:00Z';
const device = { endpoint, id, p256dh: publicKey, auth, language: 'ru', updatedAt };
const req = (method, body) => ({ method, path: '/api/beta/push', query: '', authorization: 'Bearer header.payload.signature', body });
const defaultPreferences = { care: true, photo: false, gifts: false, messages: false, comments: false };
const reply = (body, status = 200) => globalThis.Response.json(body, { status });

async function temporaryKeys(t) {
  const dir = await mkdtemp(join(tmpdir(), 'bloomverse-push-mock-'));
  t.after(async () => {
    await unlink(join(dir, 'web-push-vapid.json')).catch(failure => {
      if (failure.code !== 'ENOENT') throw failure;
    });
    await rmdir(dir);
  });
  return dir;
}

function fixture(privateDir, rpc, pushFetch = () => assert.fail('Unexpected provider request')) {
  return {
    privateDir, serviceKey: 'private-service-fixture', publishableKey: 'public-fixture',
    fetchImpl: (input, config) => {
      const url = new URL(input);
      assert.equal(url.origin, 'http://127.0.0.1:8080');
      assert.equal(config.redirect, 'error');
      if (url.pathname === '/auth/v1/user') {
        assert.equal(config.headers.apikey, 'public-fixture');
        return reply({ id: user, role: 'authenticated', is_anonymous: false });
      }
      assert.equal(config.headers.authorization, 'Bearer private-service-fixture');
      return rpc(url.pathname.split('/').at(-1), JSON.parse(config.body));
    },
    pushFetch,
  };
}

test('accept only fixed HTTPS provider-specific push endpoints', () => {
  for (const allowed of [endpoint, secondEndpoint, 'https://web.push.apple.com/TEST_DASH',
    'https://wns2-am3p.notify.windows.com/w/?token=Disposable%2Ftoken%3D']) {
    assert.equal(validPushEndpoint(allowed), true, allowed);
  }
  for (const invalid of ['http://fcm.googleapis.com/fcm/send/test', 'https://127.0.0.1/fcm/send/test',
    'https://169.254.169.254/fcm/send/test', 'https://fcm.googleapis.com:444/fcm/send/test',
    'https://fcm.googleapis.com.evil.example/fcm/send/test', 'https://user@fcm.googleapis.com/fcm/send/test',
    'https://fcm.googleapis.com/fcm/send/test#go', 'https://fcm.googleapis.com/fcm/send/test?next=hello',
    'https://fcm.googleapis.com/fcm/send/%2f', 'https://fcm.googleapis.com/admin',
    'https://wns2-am3p.notify.windows.com/admin/?token=test',
    'https://wns2-am3p.notify.windows.com/w/?token=test&redirect=other', 'https://example.com/somewhere']) {
    assert.equal(validPushEndpoint(invalid), false, invalid);
  }
});

test('publish just the stable public key and leave a damaged private file untouched', async (t) => {
  const privateDir = await temporaryKeys(t);
  const options = fixture(privateDir, (name, args) => {
    assert.equal(name, 'bv_push_device');
    assert.equal(args.p_action, 'list');
    assert.equal(args.p_user_id, user);
    return reply({ devices: 2 });
  });
  const [first, second] = await Promise.all([createOnlinePush(options), createOnlinePush(options)]);
  const response = await first.handle(req('GET'));
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(response.body).sort(), ['devices', 'publicKey']);
  assert.equal(response.body.devices, 2);
  assert.equal(Buffer.from(response.body.publicKey, 'base64url').length, 65);
  assert.deepEqual(await second.handle(req('GET')), response);
  const filename = join(privateDir, 'web-push-vapid.json');
  await writeFile(filename, 'damaged-test-file', 'utf8');
  const disabled = await createOnlinePush(options);
  assert.equal((await disabled.handle(req('GET'))).status, 503);
  assert.equal(await readFile(filename, 'utf8'), 'damaged-test-file');
});

test('validate browser keys, consent payload shape, bearer and account transfer response', async (t) => {
  const privateDir = await temporaryKeys(t);
  let calls = 0;
  const worker = await createOnlinePush(fixture(privateDir, (name, args) => {
    assert.equal(name, 'bv_push_device');
    assert.equal(args.p_user_id, user);
    calls++;
    if (args.p_action === 'status') return reply({ enabled: false });
    assert.equal(args.p_action, 'subscribe');
    assert.equal(args.p_timezone, 'UTC');
    assert.equal(args.p_endpoint, endpoint);
    assert.equal(args.p_p256dh, publicKey);
    assert.equal(args.p_auth_key, auth);
    return reply({ code: 'BVP01' }, 400);
  }));
  const form = { action: 'subscribe', timezone: 'UTC', language: 'ru', subscription: { endpoint, keys: { p256dh: publicKey, auth } } };
  assert.equal((await worker.handle({ ...req('GET'), authorization: undefined })).status, 401);
  for (const input of [{ ...form, owner: 'someone-else' }, { ...form, timezone: 'Imaginary/City' },
    { ...form, subscription: { ...form.subscription, keys: { p256dh: auth, auth } } },
    { ...form, subscription: { ...form.subscription, endpoint: 'https://localhost/' } }]) {
    assert.equal((await worker.handle(req('POST', input))).status, 400);
  }
  assert.equal(calls, 0);
  assert.deepEqual(await worker.handle(req('POST', form)), { status: 409, body: { error: 'push-device-conflict' } });
  assert.deepEqual(await worker.handle(req('POST', { action: 'status', endpoint })), { status: 200, body: { enabled: false, preferences: defaultPreferences } });
});

test('notification preferences validate every boolean and bind updates to the verified session', async (t) => {
  const privateDir = await temporaryKeys(t);
  let calls = 0;
  let missing = false;
  const preferences = { care: false, photo: true, gifts: true, messages: true, comments: false };
  const worker = await createOnlinePush(fixture(privateDir, (name, args) => {
    calls++;
    assert.equal(name, 'bv_push_preferences');
    assert.deepEqual(args, { p_user_id: user, p_endpoint: endpoint, p_preferences: preferences });
    return reply(missing ? null : { ok: true, preferences });
  }));
  const body = { action: 'preferences', endpoint, preferences };
  for (const malformed of [{ ...body, ownerId: user }, { ...body, preferences: {} },
    { ...body, preferences: { ...preferences, messages: 'yes' } },
    { ...body, preferences: { ...preferences, unknown: true } }, { ...body, endpoint: 'https://localhost/' }]) {
    assert.equal((await worker.handle(req('POST', malformed))).status, 400);
  }
  assert.equal(calls, 0);
  assert.equal((await worker.handle(req('POST', body))).status, 200);
  missing = true;
  assert.equal((await worker.handle(req('POST', body))).status, 404);
  assert.equal(calls, 2);
});

test('scheduler sends each approved kind and skips unknown or changed claims before contacting providers', async (t) => {
  const privateDir = await temporaryKeys(t);
  const topics = [];
  let kind = 'photo';
  let changed = false;
  const worker = await createOnlinePush({ ...fixture(privateDir, (name) => {
    if (name === 'bv_push_claim_due') return reply([{ claimId: claim, deviceIds: [id], kind }]);
    assert.equal(name, 'bv_push_due_device');
    return reply({ ...device, kind: changed ? 'care' : kind, expiresAt: '2026-11-28T16:30:00Z' });
  }, (_destination, config) => {
    topics.push(config.headers.Topic);
    assert.equal(config.headers.TTL, 900);
    return new globalThis.Response(null, { status: 201 });
  }), now: () => Date.parse('2026-11-28T16:00:00Z') });
  for (kind of ['photo', 'gift', 'message', 'comment']) await worker.runOnce();
  assert.deepEqual(topics, ['bloomverse-photo', 'bloomverse-gift', 'bloomverse-message', 'bloomverse-comment']);
  kind = 'not-supported';
  await worker.runOnce();
  kind = 'gift'; changed = true;
  await worker.runOnce();
  assert.equal(topics.length, 4);
});

test('encrypt a test message, report actual response and remove only the expired device revision', async (t) => {
  const privateDir = await temporaryKeys(t);
  let code = 201;
  let published = 0;
  let skipDevice = false;
  const removals = [];
  const worker = await createOnlinePush(fixture(privateDir, (name, args) => {
    if (name === 'bv_push_expired') {
      removals.push(args);
      return reply(null);
    }
    assert.equal(args.p_action, 'test');
    assert.equal(args.p_user_id, user);
    return reply(skipDevice ? null : device);
  }, (destination, config) => {
    published++;
    assert.equal(destination, endpoint);
    assert.equal(config.method, 'POST');
    assert.equal(config.redirect, 'manual');
    assert.equal(config.headers['Content-Encoding'], 'aes128gcm');
    assert.equal(config.headers.TTL, 60);
    assert.match(config.headers.Authorization, /^vapid t=/);
    assert.ok(Buffer.isBuffer(config.body) && config.body.length > 100);
    assert.equal(config.body.includes('BLOOMVERSE'), false);
    return new globalThis.Response(null, { status: code, headers: { Location: 'https://localhost/' } });
  }));
  assert.deepEqual(await worker.handle(req('POST', { action: 'test', endpoint })), { status: 200, body: { ok: true } });
  code = 302;
  assert.equal((await worker.handle(req('POST', { action: 'test', endpoint }))).status, 503);
  code = 410;
  assert.equal((await worker.handle(req('POST', { action: 'test', endpoint }))).status, 404);
  assert.deepEqual(removals, [{ p_device_id: id, p_updated_at: updatedAt }]);
  skipDevice = true;
  assert.equal((await worker.handle(req('POST', { action: 'test', endpoint }))).status, 404);
  assert.equal(published, 3);
});

test('recheck live care and device records, fall back after expiry and cap reminder TTL', async (t) => {
  const privateDir = await temporaryKeys(t);
  const delivered = [];
  const now = Date.parse('2026-11-28T16:00:00Z');
  let claimReturned = false;
  let eligibility = true;
  const worker = await createOnlinePush({ ...fixture(privateDir, (name, args) => {
    if (name === 'bv_push_claim_due') {
      assert.equal(args.p_limit, 8);
      if (claimReturned) return reply([]);
      claimReturned = true;
      return reply([{ claimId: claim, deviceIds: [id, secondaryId] }]);
    }
    if (name === 'bv_push_expired') return reply(null);
    assert.equal(name, 'bv_push_due_device');
    assert.equal(args.p_claim_id, claim);
    if (!eligibility) return reply(null);
    return reply({ ...device, id: args.p_device_id, endpoint: args.p_device_id === id ? endpoint : secondEndpoint,
      expiresAt: '2026-11-28T16:03:00Z' });
  }, (destination, config) => {
    delivered.push(destination);
    assert.equal(config.headers.TTL, 180);
    return new globalThis.Response(null, { status: destination === endpoint ? 410 : 201 });
  }), now: () => now });
  await worker.runOnce();
  await worker.runOnce();
  assert.deepEqual(delivered, [endpoint, secondEndpoint]);
  claimReturned = false;
  eligibility = false;
  await worker.runOnce();
  assert.deepEqual(delivered, [endpoint, secondEndpoint]);
});
