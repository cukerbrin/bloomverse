import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { error, log } from 'node:console';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import process from 'node:process';
import { URL } from 'node:url';
import { createOnlineTestFixtures } from './online-security.mjs';

const frontend = new URL(process.env.BLOOM_ONLINE_FRONTEND_URL ?? 'http://127.0.0.1:8787');
assert.ok(frontend.protocol === 'http:' && frontend.hostname === '127.0.0.1'
  && frontend.pathname === '/' && !frontend.username && !frontend.password && !frontend.hash && !frontend.search);
const path = '/api/beta/push';
const endpoint = 'https://fcm.googleapis.com/fcm/send/bloomverse-http-qa-' + randomUUID();
const keyPair = createECDH('prime256v1');
keyPair.generateKeys();
const p256dh = keyPair.getPublicKey().toString('base64url');
const auth = randomBytes(16).toString('base64url');
const secrets = [endpoint, p256dh, auth];
const subscription = { action: 'subscribe', subscription: { endpoint, keys: { p256dh, auth } }, timezone: 'America/Toronto', language: 'en' };
const defaults = { care: true, photo: false, gifts: false, messages: false, comments: false };
const off = { care: false, photo: false, gifts: false, messages: false, comments: false };
const all = { care: true, photo: true, gifts: true, messages: true, comments: true };

async function signIn(fixture, label) {
  const client = await fixture.signIn(await fixture.create(label));
  const result = await client.rpc('bv_accept_rules');
  assert.ok(!result.error && result.data === true, 'Disposable owner must accept beta rules.');
  const plants = await client.rpc('bv_my_plants');
  assert.ok(!plants.error && Array.isArray(plants.data) && plants.data.length === 0, 'Disposable owner must have no plants.');
  const session = await client.auth.getSession();
  const token = session.data.session?.access_token;
  assert.ok(!session.error && token, 'Missing disposable session.');
  secrets.push(token);
  return token;
}

async function request(route, { token, method = 'GET', body, status, operation }) {
  const headers = { Origin: frontend.origin };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await globalThis.fetch(new URL(route, frontend), {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error', signal: globalThis.AbortSignal.timeout(6_000),
  });
  const text = await response.text();
  assert.ok(secrets.every(value => !text.includes(value)), 'Device credentials or an access token leaked in the HTTP response.');
  assert.equal(response.status, status, operation);
  assert.ok(response.headers.get('cache-control')?.includes('no-store'), operation + ' must not be cached.');
  return JSON.parse(text);
}

const get = (token, status = 200) => request(path, { token, status, operation: 'Push GET status' });
const post = (token, body, status = 200) => request(path, {
  token, method: 'POST', body, status, operation: 'Push POST ' + body.action,
});
const deviceStatus = token => post(token, { action: 'status', endpoint });
const setPreferences = (token, preferences, status = 200) => post(token, { action: 'preferences', endpoint, preferences }, status);
const exportData = token => request('/api/rest/v1/rpc/bv_export_my_data', {
  token, method: 'POST', body: {}, status: 200, operation: 'Owner data export',
});

async function main() {
  const fixture = await createOnlineTestFixtures();
  try {
    const owner = await signIn(fixture, 'push-http-owner');
    const visitor = await signIn(fixture, 'push-http-visitor');
    await get(undefined, 401);
    const [header, payload, signature] = owner.split('.');
    const replacement = signature[0] === 'a' ? 'b' : 'a';
    await get([header, payload, replacement + signature.slice(1)].join('.'), 401);

    const initial = await get(owner);
    assert.deepEqual(Object.keys(initial).sort(), ['devices', 'publicKey']);
    assert.match(initial.publicKey, /^[A-Za-z0-9_-]{87}$/);
    assert.equal(Buffer.from(initial.publicKey, 'base64url').length, 65);
    assert.equal(initial.devices, 0);
    assert.deepEqual(await get(visitor), initial);
    assert.deepEqual(await deviceStatus(owner), { enabled: false, preferences: defaults });
    assert.deepEqual(await setPreferences(owner, all, 404), { error: 'push-device-unavailable' });
    log('PASS live auth boundary, no-cache and public-key-only discovery');

    assert.deepEqual(await post(owner, subscription), { ok: true });
    assert.deepEqual(await deviceStatus(owner), { enabled: true, preferences: defaults });
    assert.deepEqual(await get(owner), { ...initial, devices: 1 });
    assert.deepEqual(await deviceStatus(visitor), { enabled: false, preferences: defaults });
    assert.deepEqual(await post(visitor, { action: 'unsubscribe', endpoint }), { ok: true });
    assert.deepEqual(await deviceStatus(owner), { enabled: true, preferences: defaults });
    assert.deepEqual(await post(visitor, subscription, 409), { error: 'push-device-conflict' });
    assert.deepEqual(await get(visitor), initial);

    await setPreferences(undefined, all, 401);
    assert.deepEqual(await setPreferences(visitor, all, 404), { error: 'push-device-unavailable' });
    const missing = { ...defaults };
    delete missing.photo;
    for (const invalid of [missing, { ...defaults, unknown: true }, { ...defaults, photo: 'true' }, { ...defaults, gifts: 1 }, { ...defaults, care: null }, Object.values(defaults)]) {
      assert.deepEqual(await setPreferences(owner, invalid, 400), { error: 'push-invalid-request' });
    }
    assert.deepEqual(await deviceStatus(owner), { enabled: true, preferences: defaults });
    const selected = { ...all, messages: false };
    assert.deepEqual(await setPreferences(owner, all), { ok: true });
    assert.deepEqual(await deviceStatus(owner), { enabled: true, preferences: all });
    assert.deepEqual(await setPreferences(owner, off), { ok: true });
    assert.deepEqual(await deviceStatus(owner), { enabled: true, preferences: off });
    assert.deepEqual(await setPreferences(owner, selected), { ok: true });
    assert.deepEqual(await deviceStatus(owner), { enabled: true, preferences: selected });
    assert.deepEqual(await deviceStatus(visitor), { enabled: false, preferences: defaults });
    assert.deepEqual(await post(owner, subscription), { ok: true });
    assert.deepEqual(await deviceStatus(owner), { enabled: true, preferences: selected });
    assert.deepEqual(await get(owner), { ...initial, devices: 1 });
    const records = (await exportData(owner)).push.devices;
    assert.equal(records.length, 1);
    assert.deepEqual(Object.keys(records[0]).sort(), ['language', 'preferences', 'timezone', 'updatedAt']);
    assert.equal(records[0].timezone, subscription.timezone);
    assert.equal(records[0].language, subscription.language);
    assert.deepEqual(records[0].preferences, selected);
    assert.deepEqual((await exportData(visitor)).push.devices, []);
    log('PASS real subscription, strict preference validation, persistence, cross-owner denial and export redaction');

    assert.deepEqual(await post(owner, { action: 'unsubscribe', endpoint }), { ok: true });
    assert.deepEqual(await post(owner, { action: 'unsubscribe', endpoint }), { ok: true });
    assert.deepEqual(await deviceStatus(owner), { enabled: false, preferences: defaults });
    assert.deepEqual(await get(owner), initial);
    assert.deepEqual((await exportData(owner)).push.devices, []);
    log('PASS real opt-out, repeat opt-out and clean post-removal export');
  } finally {
    await fixture.close();
  }
}

main().catch(failure => {
  error(failure.message);
  process.exitCode = 1;
});
