import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { URL } from 'node:url';
import sharp from 'sharp';
import { createOnlineTestFixtures } from './online-security.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const giftFixtureEmail = /^bloomverse-gift-[a-z]-[0-9a-f-]{36}@example\.test$/;
const frontend = new URL(process.env.BLOOM_ONLINE_FRONTEND_URL ?? 'http://127.0.0.1:8787');
assert.equal(frontend.protocol, 'http:');
assert.equal(frontend.hostname, '127.0.0.1');
assert.ok(frontend.pathname === '/' && !frontend.username && !frontend.password && !frontend.search && !frontend.hash);

function code(result) {
  return /^[a-z0-9_]+$/i.test(result.error?.code ?? '') ? result.error.code : 'unknown';
}
function allowed(result, label) {
  assert.ok(!result.error, label + ' failed (' + code(result) + ')');
  return result.data;
}
function denied(result, label, ...codes) {
  assert.ok(result.error && codes.includes(code(result)), label + ' not denied (' + code(result) + ')');
}
const rpc = async (client, name, params) => allowed(await client.rpc(name, params), name);
const snapshot = (owner, plant = owner.plant) => rpc(owner.client, 'bv_game_snapshot', { p_plant_id: plant });
const action = (owner, kind, payload = {}, { request = randomUUID(), plant = owner.plant } = {}) => (
  owner.client.rpc('bv_game_action', { p_action: kind, p_plant_id: plant, p_request_id: request, p_payload: payload })
);
const run = async (owner, kind, payload, options) => allowed(await action(owner, kind, payload, options), kind);
const choose = (itemId, targetId, caption) => ({ itemId, targetId, ...(caption === undefined ? {} : { caption }) });
const follow = (a, b) => rpc(a.client, 'bv_follow_plant', { p_from_plant_id: a.plant, p_to_plant_id: b.plant, p_following: true });

async function befriend(a, b) {
  await follow(a, b);
  await follow(b, a);
}

const optIn = (owner, allowGifts = true) => run(owner, 'gift_preferences', { allowGifts });
const setPublic = (owner, isPublic = true) => rpc(owner.client, 'bv_set_plant_public', { p_plant_id: owner.plant, p_is_public: isPublic });
const block = (owner, target, blocked = true) => rpc(owner.client, 'bv_block_plant', {
  p_target_plant_id: target.plant, p_blocked: blocked,
});

function fixtureSql(sql) {
  const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
  const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
  assert.match(database, /^[a-z][a-z0-9_.-]*$/i);
  try {
    return execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
      input: sql, stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8', timeout: 15_000,
    }).trim();
  } catch {
    throw new Error('Local gift fixture SQL failed.');
  }
}

function seedFixtureWallet(owner, coins) {
  assert.match(owner.account.id, uuid);
  assert.match(owner.account.email, giftFixtureEmail);
  assert.match(owner.plant, uuid);
  assert.ok(Number.isInteger(coins) && coins >= 0 && coins <= 200);
  const changed = fixtureSql([
    'insert into bloomverse_private.bv_game_wallets(owner_id,coins)',
    'select u.id,' + coins + ' from auth.users u join public.bv_plants p on p.owner_id=u.id',
    "where u.id='" + owner.account.id + "'::uuid and u.email='" + owner.account.email + "'",
    "and u.raw_user_meta_data->>'bloomverse_test_run' ~ '^[0-9a-f-]{36}$' and p.id='" + owner.plant + "'::uuid",
    'on conflict(owner_id) do update set coins=excluded.coins returning owner_id;',
  ].join('\n'));
  assert.equal(changed, owner.account.id, 'Only the verified disposable wallet should change.');
}

function verifyGrants() {
  const sql = `select has_function_privilege('authenticated','public.bv_game_action(text,uuid,uuid,jsonb)','EXECUTE')
      and not has_function_privilege('anon','public.bv_game_action(text,uuid,uuid,jsonb)','EXECUTE')
      and not has_function_privilege('service_role','public.bv_game_action(text,uuid,uuid,jsonb)','EXECUTE')
      and not exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        where p.oid='public.bv_game_action(text,uuid,uuid,jsonb)'::regprocedure and a.grantee=0 and a.privilege_type='EXECUTE')
      and not exists(select 1 from (values ('authenticated'),('anon'),('service_role')) as roles(role)
        where has_function_privilege(role,'bloomverse_private.bv_game_action_base(text,uuid,uuid,jsonb)','EXECUTE')
          or has_function_privilege(role,'bloomverse_private.bv_game_gift_budget(uuid,uuid,date)','EXECUTE')
          or has_any_column_privilege(role,'bloomverse_private.bv_game_decoration_gifts','SELECT')
          or has_any_column_privilege(role,'bloomverse_private.bv_game_decoration_gifts','INSERT'))
      and (select relrowsecurity from pg_class where oid='bloomverse_private.bv_game_decoration_gifts'::regclass);`;
  assert.equal(fixtureSql(sql), 't', 'Only authenticated callers can execute the public dispatcher, never the private base or table.');
}

async function activate(owner, color) {
  const token = allowed(await owner.client.auth.getSession(), 'Disposable session').session?.access_token;
  assert.ok(token);
  const photo = await sharp({ create: { width: 48, height: 32, channels: 3, background: color } }).jpeg().toBuffer();
  const saved = await globalThis.fetch(new URL('/api/beta/photos', frontend), {
    method: 'POST', redirect: 'error',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Origin: frontend.origin },
    body: JSON.stringify({ plantId: owner.plant, date: new Date().toISOString().slice(0, 10), caption: 'Disposable gift test', inputBase64: photo.toString('base64') }),
  });
  assert.equal(saved.status, 201, 'Upload disposable activation photo');
  assert.match((await saved.json()).id, uuid);
  assert.ok((await snapshot(owner)).plant.activatedAt);
}

async function createPlant(ci, nickname) {
  const id = await rpc(ci, 'bv_create_plant', { p_name: nickname, p_species: 'Фикус', p_avatar: 'fred' });
  assert.match(id, uuid);
  return id;
}

async function makeOwner(fixtures, label) {
  const account = await fixtures.create('gift-' + label);
  const client = await fixtures.signIn(account);
  await rpc(client, 'bv_accept_rules');
  const plant = await createPlant(client, 'Gift QA ' + label.toUpperCase());
  return { account, client, plant };
}

async function main() {
  verifyGrants();
  const fixtures = await createOnlineTestFixtures();
  try {
    const a = await makeOwner(fixtures, 'a');
    const b = await makeOwner(fixtures, 'b');
    const c = await makeOwner(fixtures, 'c');
    const d = await makeOwner(fixtures, 'd');
    const e = await makeOwner(fixtures, 'e');
    const bOther = { ...b, plant: await createPlant(b.client, 'Gift QA B2') };
    assert.equal((await snapshot(b)).wallet.allowGifts, false);
    denied(await action(b, 'gift_preferences', { allowGifts: 'yes' }), 'Reject a nonboolean preference', '22023');
    denied(await action({ client: fixtures.anonymous(), plant: a.plant }, 'gift_send', choose('badge_friendship', b.plant)),
      'Anonymous gift send', '42501', 'PGRST202');
    denied(await action(a, 'gift_preferences', { allowGifts: true }, { plant: b.plant }), 'Change another owner’s opt-in', '42501');
    denied(await action(a, 'gift_send', choose('badge_friendship', b.plant), { plant: c.plant }), 'Spoof another sender', '42501');
    denied(await action(b, 'gift_send', choose('badge_friendship', bOther.plant)), 'Self gift to another owned plant', 'BVG07');
    denied(await action(a, 'gift_send', choose('badge_friendship', b.plant)), 'Private drafts unavailable', 'BVG07');
    for (const [owner, color] of [[a,'#36835a'], [b,'#818a38'], [c,'#6e5a9c'], [d,'#87525a'], [e,'#1e8799'], [bOther,'#4b6b45']]) {
      await activate(owner, color);
      await setPublic(owner);
    }
    await follow(a,b);
    denied(await action(a, 'gift_send', choose('badge_friendship', b.plant)), 'One-direction follow cannot send', 'BVG01');
    await follow(b,a);
    denied(await action(a, 'gift_send', choose('badge_friendship', b.plant)), 'Receiver must opt in', 'BVG02');
    assert.deepEqual((await rpc(a.client, 'bv_game_public_profile', { p_plant_id: b.plant })).network.mutualPlantIds, [a.plant]);
    assert.deepEqual((await rpc(c.client, 'bv_game_public_profile', { p_plant_id: b.plant })).network.mutualPlantIds, []);
    await optIn(b);
    assert.equal((await snapshot(b)).wallet.allowGifts, true);
    assert.equal((await snapshot(bOther)).wallet.allowGifts, false);
    assert.equal((await snapshot(a)).wallet.catalog.find((item) => item.id === 'badge_friendship')?.giftable, true);
    assert.equal((await snapshot(a)).wallet.catalog.find((item) => item.id === 'badge_moon')?.giftable, false);
    for (const item of ['badge_moon','card_leaf','pot_clay']) {
      denied(await action(a, 'gift_send', choose(item, b.plant)), 'Reject nongiftable ' + item, '22023');
    }
    denied(await action(a, 'gift_send', choose('badge_friendship', b.plant, 'x'.repeat(121))), 'Caption limit', '22023');
    denied(await action(a, 'gift_send', choose('badge_friendship', b.plant, { bad: true })), 'Caption type', '22023');
    denied(await action(a, 'gift_send', { ...choose('badge_friendship', b.plant), price: 0 }), 'Client cannot dictate price', '22023');
    log('PASS gift auth, private/draft checks, mutual follow, per-plant consent and catalog validation');

    const paid = choose('pot_sage', b.plant, 'Enjoy the sage pot');
    seedFixtureWallet(a, 0);
    denied(await action(a, 'gift_send', paid), 'Insufficient wallet', 'BVG05');
    assert.deepEqual((await snapshot(b)).gifts, []);
    seedFixtureWallet(a, 105);
    await run(a,'buy',{ itemId: paid.itemId });
    assert.equal((await snapshot(a)).wallet.coins,55);
    const sendId = randomUUID();
    const received = await Promise.all([run(a,'gift_send',paid,{ request: sendId }), run(a,'gift_send',paid,{ request: sendId })]);
    const gift = received[0];
    assert.deepEqual(received[1], gift);
    assert.match(gift.id, uuid);
    assert.equal((await snapshot(a)).wallet.coins, 5);
    assert.ok((await snapshot(a)).wallet.owned.includes(paid.itemId), 'The sender keeps their copy.');
    denied(await action(a, 'gift_send', { ...paid, caption: 'Changed caption' }, { request: sendId }), 'UUID tied to original payload', '22023');
    denied(await action(a, 'gift_send', paid), 'Pending duplicate', 'BVG03');
    assert.equal((await snapshot(a)).wallet.coins, 5);
    const bState = await snapshot(b);
    assert.deepEqual(bState.gifts.map(({ id, itemId, caption, fromPlantId, fromName, openedAt }) => ({ id, itemId, caption, fromPlantId, fromName, openedAt })),
      [{ id: gift.id, itemId: paid.itemId, caption: paid.caption, fromPlantId: a.plant, fromName: 'Gift QA A', openedAt: null }]);
    assert.equal(bState.wallet.owned.includes(paid.itemId), false);
    assert.deepEqual((await snapshot(bOther)).gifts, []);
    assert.deepEqual((await snapshot(c)).gifts, []);
    await optIn(bOther);
    await befriend(a,bOther);
    denied(await action(a, 'gift_send', choose('badge_friendship', bOther.plant)), 'Pair limit across recipient plants', 'BVG04');
    await befriend(c,bOther);
    const otherFriend = await run(c, 'gift_send', choose('badge_friendship', bOther.plant));
    await run(bOther, 'gift_open', { giftId: otherFriend.id });
    denied(await action(b, 'buy', { itemId: paid.itemId }), 'Pending gift prevents additional purchase', 'BVG06');
    denied(await action(b, 'equip', { itemId: paid.itemId }), 'Cannot equip before opening', '42501');
    denied(await action(a, 'gift_open', { giftId: gift.id }), 'Sender cannot claim', 'BVG07');
    denied(await action(c, 'gift_open', { giftId: gift.id }), 'Third account cannot claim', 'BVG07');
    denied(await action(bOther, 'gift_open', { giftId: gift.id }), 'Wrong recipient plant cannot claim', 'BVG07');
    log('PASS atomic debit, receipt retry, pending reservation, recipient quota and claim isolation');

    await block(b,a);
    assert.deepEqual((await snapshot(b)).gifts, []);
    denied(await action(b, 'gift_open', { giftId: gift.id }), 'Blocked gifts cannot open', 'BVG07');
    denied(await action(a, 'gift_send', paid, { request: sendId }), 'Blocked retry cannot reveal gift', 'BVG07');
    await block(b,a,false);
    await optIn(b,false);
    await setPublic(a,false);
    assert.equal((await snapshot(b)).gifts[0]?.fromName,'Закрытый профиль');
    const openId = randomUUID();
    const opened = await Promise.all([run(b,'gift_open',{ giftId: gift.id },{ request: openId }), run(b,'gift_open',{ giftId: gift.id })]);
    assert.deepEqual(opened, [gift,gift]);
    assert.deepEqual(await run(b,'gift_open',{ giftId: gift.id },{ request: openId }), gift);
    await run(b,'equip',{ itemId: paid.itemId });
    const bAfter = await snapshot(b);
    assert.equal(bAfter.wallet.equipped.pot, paid.itemId);
    assert.ok(bAfter.gifts[0]?.openedAt);
    assert.equal(bAfter.wallet.coins, bState.wallet.coins);
    await setPublic(a);
    await befriend(a,b);
    await optIn(b);
    denied(await action(a, 'gift_send', paid), 'Owned duplicate', 'BVG03');
    log('PASS blocked inbox, protected receipt replay, private sender redaction and atomic inventory claim');

    for (const friend of [c,d,e]) {
      await befriend(a,friend);
      await optIn(friend);
    }
    const free = choose('badge_friendship', c.plant);
    const freeSends = await Promise.all([action(a, 'gift_send', free), action(a, 'gift_send', free)]);
    assert.equal(freeSends.filter((result) => !result.error).length,1);
    denied(freeSends.find((result) => result.error), 'Concurrent fresh UUID cannot reserve twice', 'BVG03');
    const freeGift = freeSends.find((result) => !result.error).data;
    denied(await action(a,'buy',{ itemId: free.itemId }), 'Gift-only badge cannot be purchased', '42501');
    assert.equal((await snapshot(a)).wallet.coins,5);
    assert.equal((await snapshot(a)).wallet.owned.includes(free.itemId),false);
    await run(c,'gift_open',{ giftId: freeGift.id });
    await run(c,'equip',{ itemId: free.itemId });
    assert.equal((await snapshot(c)).wallet.equipped.badge,free.itemId);

    const blockedPayload = choose('badge_friendship', d.plant);
    const blockedRequest = randomUUID();
    const blockedGift = await run(a,'gift_send',blockedPayload,{ request: blockedRequest });
    assert.equal((await snapshot(a)).wallet.coins,5);
    denied(await action(a,'gift_send',choose('badge_friendship',e.plant)), 'Three successful sends per UTC day', 'BVG04');
    await block(d,a);
    await befriend(c,d);
    const replacement = await run(c,'gift_send',blockedPayload);
    assert.deepEqual((await snapshot(d)).gifts.map((item) => item.id), [replacement.id]);
    await run(d,'gift_open',{ giftId: replacement.id });
    await block(d,a,false);
    denied(await action(a,'gift_send',blockedPayload,{ request: blockedRequest }), 'Cancelled gift cannot replay after unblock', 'BVG07');
    denied(await action(d,'gift_open',{ giftId: blockedGift.id }), 'Cancelled gift cannot open after unblock', 'BVG07');
    assert.deepEqual((await snapshot(d)).gifts.map((item) => item.id), [replacement.id]);
    await block(d,a);

    await befriend(c,e);
    seedFixtureWallet(c,60);
    const blockedPaid = await run(c,'gift_send',choose('room_rose',e.plant));
    assert.equal((await snapshot(c)).wallet.coins,20);
    await block(e,c);
    seedFixtureWallet(e,80);
    await run(e,'buy',{ itemId: 'room_rose' });
    assert.equal((await snapshot(e)).wallet.coins,40);
    denied(await action(e,'gift_open',{ giftId: blockedPaid.id }), 'Blocked gifted copy remains unclaimable', 'BVG07');
    log('PASS free friendship badge, competing reservations, sender quota, blocked reservation replacement and ordinary buying under a block');

    const exportA = (await rpc(a.client, 'bv_export_my_data')).game.gifts;
    const exportB = (await rpc(b.client, 'bv_export_my_data')).game.gifts;
    assert.deepEqual(exportA.map((item) => item.id), [gift.id,freeGift.id]);
    assert.deepEqual(exportB.map((item) => item.id), [gift.id,otherFriend.id]);
    assert.deepEqual((await rpc(e.client, 'bv_export_my_data')).game.gifts, []);
    assert.equal(exportB[0].price_paid, 50);
    for (const item of [...exportA,...exportB]) {
      assert.equal(Object.hasOwn(item,'sender_owner_id'),false);
      assert.equal(Object.hasOwn(item,'recipient_owner_id'),false);
    }
    await rpc(b.client, 'bv_delete_my_data');
    assert.deepEqual((await rpc(b.client, 'bv_export_my_data')).game.gifts, []);
    assert.deepEqual((await rpc(b.client, 'bv_export_my_data')).game.inventory, []);
    assert.deepEqual((await rpc(a.client, 'bv_export_my_data')).game.gifts.map((item) => item.id), [freeGift.id]);
    denied(await action(a,'gift_send',paid,{ request: sendId }), 'Retry after recipient deletion', 'BVG07');
    log('PASS participant-only gift export, privacy-preserving blocks and account data cleanup');
  } finally {
    await fixtures.close();
  }
}

main().catch((failure) => {
  error(failure.message);
  process.exitCode = 1;
});
