import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createServer, request } from 'node:http';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { setImmediate } from 'node:timers/promises';
import { URL } from 'node:url';
import { createWidgetApi } from '../deploy/widgets.mjs';
import { createHash } from 'node:crypto';
import { createBloomverseServer } from '../deploy/server.mjs';

function fakeJwt(role) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({ role })).toString('base64url');
  return `${header}.${claims}.synthetic`;
}

function listen(server) {
  return new Promise((ready, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => ready(server.address().port));
  });
}

function close(server) {
  server.closeAllConnections();
  return new Promise((closed) => server.close(closed));
}

const anonKey = fakeJwt('anon');
const secretFixture = fakeJwt('service_role');

function send(port, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((done, fail) => {
    const outgoing = request({ hostname: '127.0.0.1', port, path, method, headers, agent: false }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
      response.on('error', fail);
    });
    outgoing.on('error', fail);
    if (Array.isArray(body)) {
      for (const chunk of body) outgoing.write(chunk);
      outgoing.end();
    } else outgoing.end(body);
  });
}

async function fixture(t, options = {}, config = { publishableKey: anonKey, supabaseUrl: 'http://internal/', serviceRoleKey: secretFixture }) {
  const temp = resolve(tmpdir());
  const root = await mkdtemp(join(temp, 'bloomverse-proxy-'));
  const distDir = join(root, 'dist');
  const configPath = join(root, 'online-config.json');
  await mkdir(join(distDir, 'assets'), { recursive: true });
  await mkdir(join(distDir, 'greenhouse'));
  await writeFile(join(distDir, 'index.html'), '<!doctype html><title>Online Garden</title>');
  await writeFile(join(distDir, 'assets', 'online.js'), 'export const publicApp = true;');
  await writeFile(join(distDir, 'assets', '.env'), 'DO_NOT_SERVE=internal');
  await writeFile(join(distDir, 'assets', 'online.js.map'), 'PRIVATE_SOURCE');
  await writeFile(join(distDir, 'greenhouse', 'fred.png'), 'public-art');
  await writeFile(join(distDir, 'sw.js'), 'caches.open("old-shell");');
  await writeFile(join(distDir, 'online-push-sw.js'), 'self.addEventListener("push", () => {});');
  await writeFile(configPath, JSON.stringify(config));

  const hits = [];
  const upstream = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    hits.push({ path: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
    if (req.url.includes('gift-error')) {
      const code = new URL(req.url, 'http://localhost').searchParams.get('gift-error');
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code, details: 'private-gift-details', message: secretFixture }));
      return;
    }
    if (req.url.includes('test-error')) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: '42501', details: 'private-sql-details', message: secretFixture }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'upstream-session=private', 'Cache-Control': 'public' });
    res.end('{"upstream":true}');
  });
  const upstreamPort = await listen(upstream);
  const proxy = createBloomverseServer({ distDir, configPath, upstreamPort, ...options });
  const port = await listen(proxy);
  t.after(async () => {
    await Promise.all([close(proxy), close(upstream)]);
    assert.equal(dirname(root), temp);
    assert.ok(basename(root).startsWith('bloomverse-proxy-'));
    await rm(root, { recursive: true, force: true });
  });
  return { port, root, distDir, hits };
}

test('push API requires browser session, same origin and bounded JSON; dedicated worker is not cached', async (t) => {
  const calls = [];
  const { port } = await fixture(t, { onlinePush: { handle: async (input) => { calls.push(input); return { status: 200, body: { ok: true } }; } } });
  const headers = { authorization: `Bearer ${fakeJwt('authenticated')}`, 'content-type': 'application/json' };
  assert.equal((await send(port, '/api/beta/push')).status, 401);
  assert.equal((await send(port, '/api/beta/push', { headers: { ...headers, authorization: `Bearer ${secretFixture}` } })).status, 401);
  assert.equal((await send(port, '/api/beta/push', { method: 'POST', headers: { ...headers, origin: 'https://untrusted.example' }, body: '{}' })).status, 403);
  assert.equal((await send(port, '/api/beta/push?leak=x', { headers })).status, 400);
  assert.equal((await send(port, '/api/beta/push', { method: 'POST', headers, body: 'bad-json' })).status, 400);
  assert.equal((await send(port, '/api/beta/push', { method: 'POST', headers, body: 'x'.repeat(17000) })).status, 413);
  const accepted = await send(port, '/api/beta/push', { method: 'POST', headers, body: '{"action":"test"}' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.headers['cache-control'], 'no-store');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { action: 'test' });
  const worker = await send(port, '/online-push-sw.js');
  assert.equal(worker.status, 200);
  assert.equal(worker.headers['cache-control'], 'no-store');
  assert.match(worker.headers['content-type'], /javascript/);
  assert.equal((await send(port, '/sw.js')).status, 404);
});

test('forwards approved gift error codes without leaking upstream details', async (t) => {
  const { port } = await fixture(t);
  for (const code of ['BVG01', 'BVG02', 'BVG03', 'BVG04', 'BVG05', 'BVG06', 'BVG07']) {
    const result = await send(port, '/api/rest/v1/rpc/bv_game_action?gift-error=' + code, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
    assert.equal(result.status, 400);
    assert.deepEqual(JSON.parse(result.body), { code, error_code: code, message: 'Request failed' });
  }
  const unknown = await send(port, '/api/rest/v1/rpc/bv_game_action?gift-error=BVG99', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
  assert.doesNotMatch(unknown.body, /BVG99|private-gift-details|synthetic/);
});

test('serves the online shell, public artwork, and only sanitized browser config', async (t) => {
  const { port, hits } = await fixture(t);
  const redirect = await send(port, '/');
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.location, '/online');
  const index = await send(port, '/online/account');
  assert.equal(index.status, 200);
  assert.match(index.body, /<title>Online Garden<\/title>/);
  assert.equal(index.headers['cache-control'], 'no-store');
  assert.equal(index.headers['x-content-type-options'], 'nosniff');
  assert.match(index.headers['content-security-policy'], /frame-ancestors 'none'/);
  const head = await send(port, '/index.html', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');

  const asset = await send(port, '/assets/online.js');
  assert.equal(asset.status, 200);
  assert.match(asset.body, /publicApp/);
  assert.equal((await send(port, '/greenhouse/fred.png')).status, 200);
  const config = await send(port, '/online-config.json');
  assert.equal(config.status, 200);
  assert.deepEqual(JSON.parse(config.body), { supabaseUrl: '/api', publishableKey: anonKey });
  assert.equal(config.headers['cache-control'], 'no-store');
  assert.deepEqual(hits, []);
});

test('rejects unsafe, hidden, source and shell-service-worker files', async (t) => {
  const { port, root, distDir, hits } = await fixture(t);
  await mkdir(join(root, 'outside'));
  await writeFile(join(root, 'outside', 'private.js'), 'DO_NOT_SERVE');
  await symlink(join(root, 'outside'), join(distDir, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  for (const path of ['/assets/../online-config.json', '/assets/%2e%2e/online-config.json', '/assets/%252e%252e/private.js', '/assets/%5c../online-config.json', '/assets/.env', '/assets/online.js.map', '/src/main.tsx', '/sw.js', '/alias/private.js']) {
    const response = await send(port, path);
    assert.ok([400, 404].includes(response.status), path);
    assert.doesNotMatch(response.body, /DO_NOT_SERVE|PRIVATE_SOURCE|internal/);
  }
  assert.deepEqual(hits, []);
});

test('allows only approved public API routes and forwards a minimal header set', async (t) => {
  const { port, hits } = await fixture(t);
  const blocked = [
    ['/api/auth/v1/admin/users', 'GET', 404], ['/api/auth/v1/signup', 'POST', 404],
    ['/api/storage/v1/object', 'POST', 404], ['/api/studio', 'GET', 404],
    ['/api/rest/v1/bv_beta_members', 'GET', 404], ['/api/rest/v1/bv_blocks', 'GET', 404],
    ['/api/rest/v1/rpc/bv_is_accepted', 'POST', 404], ['/api/rest/v1/bv_plants', 'POST', 405],
    ['/api/rest/v1/rpc/bv_my_plants', 'GET', 405], ['/api/auth/v1/token?grant_type=authorization_code', 'POST', 400],
    ['/api/rest/v1/rpc/bv_game_create_contest', 'POST', 404], ['/api/rest/v1/rpc/bv_game_finalize_contest', 'POST', 404],
    ['/api/rest/v1/rpc/bv_game_moderate_entry', 'POST', 404], ['/api/rest/v1/rpc/bv_album_restore', 'POST', 404],
  ];
  for (const [path, method, expected] of blocked) assert.equal((await send(port, path, { method })).status, expected, path);
  assert.equal(hits.length, 0);

  const body = '{"p_name":"Демо"}';
  const auth = `Bearer ${fakeJwt('authenticated')}`;
  const response = await send(port, '/api/rest/v1/rpc/bv_create_plant?select=id', {
    method: 'POST', body, headers: { authorization: auth, apikey: anonKey, 'content-type': 'application/json', cookie: 'secret-cookie', 'x-forwarded-for': 'untrusted', 'accept-profile': 'bloomverse_private', 'x-http-method-override': 'DELETE' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(hits[0].path, '/rest/v1/rpc/bv_create_plant?select=id');
  assert.equal(hits[0].body, body);
  assert.equal(hits[0].headers.authorization, auth);
  assert.equal(hits[0].headers.apikey, anonKey);
  for (const header of ['cookie', 'x-forwarded-for', 'accept-profile', 'x-http-method-override']) assert.equal(hits[0].headers[header], undefined);
  assert.equal((await send(port, '/api/auth/v1/token?grant_type=password', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status, 200);
  assert.equal((await send(port, '/api/rest/v1/bv_posts?limit=5')).status, 200);
});

test('compares the Origin with the forwarder Host and rejects service credentials', async (t) => {
  const { port, hits } = await fixture(t);
  const path = '/api/rest/v1/bv_posts';
  const host = 'demo.ngrok-free.app';
  assert.equal((await send(port, path, { headers: { Host: host, Origin: 'https://unrelated.example' } })).status, 403);
  assert.equal((await send(port, path, { headers: { Host: host, Origin: 'null' } })).status, 403);
  assert.equal((await send(port, path, { headers: { Host: host, Origin: `http://${host}` } })).status, 403);
  assert.equal((await send(port, path, { headers: { apikey: secretFixture } })).status, 403);
  assert.equal((await send(port, path, { headers: { authorization: `Bearer ${secretFixture}` } })).status, 403);
  assert.equal(hits.length, 0);
  assert.equal((await send(port, path, { headers: { Host: host, Origin: `https://${host}` } })).status, 200);
  assert.equal(hits.length, 1);
});

test('enforces fixed and streamed body limits before contacting Supabase', async (t) => {
  const { port, hits } = await fixture(t);
  const path = '/api/rest/v1/rpc/bv_send_message';
  const headers = { 'content-type': 'application/json' };
  const body = 'x'.repeat(16 * 1024 + 1);
  assert.equal((await send(port, path, { method: 'POST', body, headers: { ...headers, 'content-length': Buffer.byteLength(body) } })).status, 413);
  assert.equal((await send(port, path, { method: 'POST', body: [Buffer.alloc(9000), Buffer.alloc(9000)], headers })).status, 413);
  assert.equal((await send(port, path, { method: 'POST', body: 'plain-text', headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal(hits.length, 0);
});

test('photo gateway keeps authorization, origin and route-specific size limits', async (t) => {
  const calls = [];
  const { port } = await fixture(t, { onlinePhotos: async (value) => {
    calls.push(value);
    return value.method === 'GET' ? { status: 200, bytes: Buffer.from([255, 216, 255, 217]) } : { status: 200, body: { saved: true } };
  } });
  const authorization = `Bearer ${fakeJwt('authenticated')}`;
  const headers = { authorization, 'content-type': 'application/json' };
  assert.equal((await send(port, '/api/beta/photos')).status, 401);
  assert.equal((await send(port, '/api/beta/photos', { headers: { authorization: `Bearer ${secretFixture}` } })).status, 401);
  assert.equal((await send(port, '/api/beta/photos', { headers: { ...headers, Origin: 'https://foreign.example' } })).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await send(port, '/api/beta/photos', { method: 'POST', headers, body: JSON.stringify({ inputBase64: 'a'.repeat(40_000) }) })).status, 200);
  assert.equal((await send(port, '/api/beta/photos', { method: 'POST', headers, body: 'a'.repeat(704 * 1024 + 1) })).status, 413);
  assert.equal((await send(port, '/api/beta/photos', { method: 'POST', headers, body: ['a'.repeat(500_000), 'a'.repeat(500_000)] })).status, 413);
  assert.equal((await send(port, '/api/beta/backup', { method: 'POST', headers, body: JSON.stringify({ album: 'a'.repeat(800_000) }) })).status, 200);
  assert.equal((await send(port, '/api/beta/photos', { method: 'PUT', headers, body: '{}' })).status, 405);
  assert.equal((await send(port, '/api/rest/v1/rpc/bv_photo_store', { method: 'POST', headers, body: '{}' })).status, 404);
  const photo = await send(port, '/api/beta/photos/11111111-1111-4111-8111-111111111111', { headers });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers['cache-control'], 'no-store');
  assert.equal(photo.headers['content-type'], 'image/jpeg');
});

test('photo reads do not consume upload slots or prevent editing while heavy work stays bounded', async (t) => {
  const pending = [];
  const { port } = await fixture(t, { onlinePhotos: async ({ method }) => {
    if (method !== 'PATCH') await new Promise(resolve => pending.push(resolve));
    return { status: 200, body: { ok: true } };
  } });
  const headers = { authorization: `Bearer ${fakeJwt('authenticated')}`, 'content-type': 'application/json' };
  const reads = Array.from({ length: 3 }, () => send(port, '/api/beta/photos', { headers }));
  const waitFor = async count => { for (let tries = 0; pending.length < count && tries < 1000; tries++) await setImmediate(); assert.equal(pending.length, count); };
  await waitFor(3);
  const edit = await send(port, '/api/beta/photos/11111111-1111-4111-8111-111111111111', { method: 'PATCH', headers, body: '{}' });
  assert.equal(edit.status, 200, 'An album view must not block another member’s edit');
  const uploads = Array.from({ length: 3 }, () => send(port, '/api/beta/photos', { method: 'POST', headers, body: '{}' }));
  await waitFor(6);
  const fourth = await send(port, '/api/beta/photos', { method: 'POST', headers, body: '{}' });
  assert.equal(fourth.status, 429);
  assert.equal((await send(port, '/api/beta/backup?plantId=synthetic', { headers })).status, 429, 'Large exports share the heavy work cap');
  for (const finish of pending) finish();
  for (const result of await Promise.all([...reads, ...uploads])) assert.equal(result.status, 200);
});

test('fails closed with a privileged config and strips upstream error details', async (t) => {
  const broken = await fixture(t, {}, { publishableKey: secretFixture });
  const failed = await send(broken.port, '/online-config.json');
  assert.equal(failed.status, 503);
  assert.ok(!failed.body.includes(secretFixture));
  assert.equal((await send(broken.port, '/api/rest/v1/bv_posts')).status, 503);
  assert.equal(broken.hits.length, 0);

  const active = await fixture(t);
  const error = await send(active.port, '/api/rest/v1/bv_posts?id=eq.test-error');
  assert.equal(error.status, 403);
  assert.deepEqual(JSON.parse(error.body), { code: '42501', error_code: '42501', message: 'Request failed' });
  assert.equal(error.headers['cache-control'], 'no-store');
});

test('bounds global and auth requests with a reset after one minute', async (t) => {
  let now = 0;
  const { port, hits } = await fixture(t, { authLimit: 1, generalLimit: 3, now: () => now });
  assert.equal((await send(port, '/api/auth/v1/settings')).status, 200);
  const authLimited = await send(port, '/api/auth/v1/settings');
  assert.equal(authLimited.status, 429);
  assert.equal(authLimited.headers['retry-after'], '60');
  assert.equal((await send(port, '/online')).status, 200);
  assert.equal((await send(port, '/online')).status, 429);
  assert.equal(hits.length, 1);
  now = 60_000;
  assert.equal((await send(port, '/api/auth/v1/settings')).status, 200);
  assert.equal(hits.length, 2);
});

test('widget API keeps codes in bodies, digests upstream and returns only the device projection', async t => {
  const path = '/api/beta/widget';
  const code = 'a'.repeat(64);
  const projection = { version:1, plantId:'10000000-0000-4000-8000-000000000001', avatar:'monti', personality:'artist' };
  const calls = [];
  const widgetApi = createWidgetApi({ serviceKey:secretFixture, fetchImpl: async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8080/rest/v1/rpc/bv_widget_device');
    calls.push(JSON.parse(options.body));
    return { ok:true, json: async () => ({ ...projection, privateField:'hidden', accessToken:'untrusted' }) };
  } });
  const { port, hits } = await fixture(t, { widgetApi });
  const post = (data, extra={}, suffix='') => send(port, path+suffix, { method:'POST',
    headers:{'content-type':'application/json',...extra}, body:JSON.stringify(data) });
  const claim = { action:'claim', code };
  assert.equal((await send(port,path)).status,405);
  assert.equal((await post(claim,{},'?code=blocked')).status,400);
  assert.equal((await post(claim,{ origin:'https://other.example' })).status,403);
  assert.equal((await post(claim,{ 'content-type':'text/plain' })).status,415);
  assert.equal((await post({ ...claim, code:code.repeat(10) })).status,413);
  assert.equal((await post({ action:'refresh' })).status,401);
  assert.equal((await post({ action:'refresh', code },{ authorization:'Bearer '+code })).status,400);
  assert.equal((await post({ ...claim, plantId:projection.plantId })).status,400);
  assert.equal((await post({ ...claim, code:code.toUpperCase() })).status,400);
  assert.equal((await post(claim,{ authorization:'Bearer '+fakeJwt('authenticated') })).status,400);
  assert.equal(calls.length,0);
  const response = await post(claim);
  assert.equal(response.status,200);
  assert.match(response.headers['cache-control'],/no-store/);
  const {accessToken,...body} = JSON.parse(response.body);
  assert.deepEqual(body,projection);
  assert.match(accessToken,/^[a-f0-9]{64}$/);
  const sha = value => createHash('sha256').update(value).digest('hex');
  assert.deepEqual(calls[0],{ p_action:'claim', p_digest:sha(code), p_new_digest:sha(accessToken) });
  assert.deepEqual(JSON.parse((await post({action:'refresh'},{authorization:'Bearer '+accessToken})).body),projection);
  assert.deepEqual(calls[1],{ p_action:'refresh', p_digest:sha(accessToken), p_new_digest:null });
  assert.equal(hits.length,0);
});

test('account closure is a bounded authenticated POST, never a forwarded service RPC', async t => {
  const calls=[];
  const privacy={ready:true,handle:async ({route})=>{
    calls.push(route);
    return {status:200,body:{status:'closed'}};
  }};
  const {port,hits}=await fixture(t,{privacy});
  const path='/api/beta/account/close';
  const post=(headers={},body='{}',url=path)=>send(port,url,{method:'POST',headers:{
    'content-type':'application/json',authorization:'Bearer '+fakeJwt('authenticated'),...headers,
  },body});
  assert.equal((await send(port,path)).status,405);
  assert.equal((await post({origin:'https://other.example'})).status,403);
  assert.equal((await post({authorization:'Bearer '+anonKey})).status,401);
  assert.equal((await post({authorization:'Bearer '+secretFixture})).status,401);
  assert.equal((await post({'content-type':'text/plain'})).status,415);
  assert.equal((await post({},'x'.repeat(1025))).status,413);
  assert.equal((await post({},'{}',path+'?arg=x')).status,400);
  assert.equal((await post({},'{}','/api/rest/v1/rpc/bv_privacy_apply')).status,404);
  assert.equal(calls.length,0);
  const result=await post();
  assert.equal(result.status,200);
  assert.match(result.headers['cache-control'],/no-store/);
  assert.deepEqual(calls,[['close']]);
  privacy.ready=false;
  assert.equal((await post({},'{}','/api/rest/v1/rpc/bv_my_plants')).status,503);
  assert.equal(hits.length,0);
});
