import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createServer, request } from 'node:http';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import process from 'node:process';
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
  await writeFile(configPath, JSON.stringify(config));

  const hits = [];
  const upstream = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    hits.push({ path: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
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
