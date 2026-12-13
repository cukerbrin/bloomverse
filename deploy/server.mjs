import { createServer, request as sendHttpRequest } from 'node:http';
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath, pathToFileURL, URL, URLSearchParams } from 'node:url';
import { createBetaRegistration, DEFAULT_PRIVATE_ENV, readServiceRoleKey } from './registration.mjs';
import { createPrivacy, privacyRoute } from './privacy.mjs';
import { createReplica } from './privacy-backup.mjs';
import { provisionJournal } from './privacy-journal.mjs';
import { createWidgetApi } from './widgets.mjs';
import { createOnlinePhotos } from './photos.mjs';
import { createOnlinePush } from './push.mjs';

const DEFAULT_DIST = fileURLToPath(new URL('../dist', import.meta.url));
const DEFAULT_CONFIG = fileURLToPath(new URL('../../server-runtime/online-config.json', import.meta.url));
const MAX_BODY = 16 * 1024;
const API_TIMEOUT_MS = 12_000;

const authRoutes = new Map([
  ['/auth/v1/token', ['POST']], ['/auth/v1/logout', ['POST']],
  ['/auth/v1/user', ['GET', 'PUT']], ['/auth/v1/settings', ['GET']],
]);
const readTables = new Set(['bv_plants', 'bv_posts', 'bv_follows', 'bv_comments', 'bv_messages', 'bv_reports']);
const publicFunctions = new Set([
  'bv_my_beta_status', 'bv_accept_rules', 'bv_my_plants', 'bv_create_plant', 'bv_rename_plant', 'bv_set_plant_public',
  'bv_publish_post', 'bv_follow_plant', 'bv_add_comment', 'bv_send_message', 'bv_my_blocks',
  'bv_block_plant', 'bv_report_content', 'bv_delete_my_post', 'bv_delete_my_comment',
  'bv_delete_my_message', 'bv_export_my_data', 'bv_delete_my_data',
  'bv_game_snapshot', 'bv_game_public_profile', 'bv_game_action', 'bv_game_leaderboard', 'bv_game_contests',
  'bv_widget_issue', 'bv_widget_list', 'bv_widget_revoke',
  'bv_create_poll', 'bv_poll_for_post', 'bv_vote_poll', 'bv_poll_export',
]);
const responseCodes = new Set([
  '42501', '22023', '54000', 'PGRST116', 'invalid_credentials', 'invalid_grant',
  'bad_jwt', 'email_not_confirmed', 'user_banned', 'session_not_found', 'session_expired',
  'refresh_token_not_found', 'refresh_token_already_used', 'weak_password', 'over_request_rate_limit',
  'BVG01', 'BVG02', 'BVG03', 'BVG04', 'BVG05', 'BVG06', 'BVG07',
]);
const mediaTypes = new Map([
  ['.js', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'], ['.png', 'image/png'],
  ['.webp', 'image/webp'], ['.svg', 'image/svg+xml'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.ico', 'image/x-icon'], ['.woff2', 'font/woff2'], ['.woff', 'font/woff'], ['.txt', 'text/plain; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json'],
]);

function jwtRole(value) {
  if (typeof value !== 'string' || value.length > 6000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value)) return undefined;
  const [encodedHeader, encodedPayload] = value.split('.');
  try {
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!['HS256', 'ES256', 'RS256', 'EdDSA'].includes(header?.alg)) return undefined;
    return payload?.role;
  } catch {
    return undefined;
  }
}

function readPublicConfig(configPath) {
  try {
    if (statSync(configPath).size > MAX_BODY) return undefined;
    const source = JSON.parse(readFileSync(configPath, 'utf8'));
    const key = source?.publishableKey;
    if (typeof key !== 'string' || (!/^sb_publishable_[A-Za-z0-9_-]{1,200}$/.test(key) && jwtRole(key) !== 'anon')) return undefined;
    return { supabaseUrl: '/api', publishableKey: key };
  } catch {
    return undefined;
  }
}

function guardHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
}

function json(res, status, data, head = false) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(head ? undefined : body);
}

function reject(res, status, head, code = 'request_failed') {
  if (res.headersSent) { res.destroy(); return; }
  res.setHeader('Connection', 'close');
  json(res, status, { code, error_code: code, message: 'Request failed' }, head);
}

function parsedTarget(target) {
  if (typeof target !== 'string' || target.length > 8192 || !target.startsWith('/') || target.includes('#')) return undefined;
  const question = target.indexOf('?');
  const rawPath = question === -1 ? target : target.slice(0, question);
  try {
    const path = decodeURIComponent(rawPath);
    if (path.includes('//') || path.split('/').slice(1).some((segment) => segment !== '' && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(segment))) return undefined;
    return { path, query: question === -1 ? '' : target.slice(question) };
  } catch {
    return undefined;
  }
}

function allowedOrigin(origin, host) {
  if (!host || !/^([A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\])(?::\d{1,5})?$/.test(host)) return false;
  if (origin === undefined) return true;
  if (typeof origin !== 'string') return false;
  try {
    const caller = new URL(origin);
    if (!['https:', 'http:'].includes(caller.protocol) || caller.origin !== origin) return false;
    const destination = new URL(`${caller.protocol}//${host}`);
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname);
    return caller.host === destination.host && (caller.protocol === 'https:' || local);
  } catch {
    return false;
  }
}

function methodsFor(path) {
  if (authRoutes.has(path)) return authRoutes.get(path);
  const rest = path.match(/^\/rest\/v1\/(bv_[a-z_]+)$/);
  if (rest && readTables.has(rest[1])) return ['GET'];
  const rpc = path.match(/^\/rest\/v1\/rpc\/(bv_[a-z_]+)$/);
  return rpc && publicFunctions.has(rpc[1]) ? ['POST'] : undefined;
}

function makeCounter(limit, now) {
  let windowStarted = now();
  let count = 0;
  return () => {
    const time = now();
    if (time - windowStarted >= 60_000 || time < windowStarted) {
      windowStarted = time;
      count = 0;
    }
    if (count >= limit) return false;
    count += 1;
    return true;
  };
}

class RequestFailure extends Error {
  constructor(status) { super('Request failed'); this.status = status; }
}

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => finish(new RequestFailure(408)), 6000);

    function finish(error) {
      clearTimeout(timer);
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('close', onClose);
      if (error) { req.pause(); rejectBody(error); }
      else resolveBody(Buffer.concat(chunks, size));
    }

    function onData(chunk) {
      size += chunk.length;
      if (size > limit) finish(new RequestFailure(413));
      else chunks.push(chunk);
    }
    const onEnd = () => finish();
    const onClose = () => finish(new RequestFailure(400));
    req.on('data', onData);
    req.once('end', onEnd);
    req.once('close', onClose);
  });
}

function browserBearer(value, publicKey) {
  if (value === undefined) return true;
  if (typeof value !== 'string' || !value.startsWith('Bearer ')) return false;
  const token = value.slice('Bearer '.length);
  return token === publicKey || jwtRole(token) === 'authenticated';
}

function forwardApi(req, res, port, upstreamPath, config, body) {
  const headers = { apikey: config.publishableKey, accept: 'application/json' };
  for (const header of ['authorization', 'content-type']) {
    const value = req.headers[header];
    if (typeof value === 'string') headers[header] = value;
  }
  if (req.method !== 'GET') headers['content-length'] = body.length;

  const upstream = sendHttpRequest({ hostname: '127.0.0.1', port, method: req.method, path: upstreamPath, headers, agent: false }, (incoming) => {
    const status = incoming.statusCode ?? 502;
    if (status >= 300 && status < 400) {
      incoming.destroy();
      reject(res, 502, false);
      return;
    }

    if (status >= 400) {
      const chunks = [];
      let size = 0;
      incoming.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) { incoming.destroy(); reject(res, status, false); }
        else chunks.push(chunk);
      });
      incoming.on('end', () => {
        let code;
        try {
          const original = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          code = [original?.error_code, original?.code, original?.error].find((entry) => responseCodes.has(entry));
        } catch { /* Do not return unstructured upstream errors. */ }
        reject(res, status, false, code);
      });
      incoming.on('error', () => { if (!res.writableEnded) reject(res, 502, false); });
      return;
    }

    const contentType = incoming.headers['content-type'];
    if (status !== 204 && (typeof contentType !== 'string' || !/^application\/[a-z0-9.+-]*json(?:\s*;|$)/i.test(contentType))) {
      incoming.destroy();
      reject(res, 502, false);
      return;
    }
    if (typeof contentType === 'string') res.setHeader('Content-Type', contentType);
    if (typeof incoming.headers['content-range'] === 'string') res.setHeader('Content-Range', incoming.headers['content-range']);
    res.writeHead(status);
    incoming.on('error', () => res.destroy());
    incoming.pipe(res);
  });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    upstream.destroy();
    if (!res.writableEnded) reject(res, 504, false);
  }, API_TIMEOUT_MS);
  res.once('close', () => { clearTimeout(timeout); upstream.destroy(); });
  upstream.on('error', () => { if (!res.writableEnded) reject(res, timedOut ? 504 : 502, false); });
  upstream.end(body);
}

function insideDist(root, path) {
  const local = relative(root, path);
  return local !== '' && !isAbsolute(local) && !local.split(sep).some((segment) => segment.startsWith('.'));
}

async function serveStatic(res, root, filename, contentType, head, html) {
  if (!root) { reject(res, 503, head); return; }
  let safePath;
  let size;
  try {
    safePath = await realpath(resolve(root, filename));
    if (!insideDist(root, safePath) || extname(safePath) !== extname(filename)) throw new Error('Not a public file');
    const info = await stat(safePath);
    if (!info.isFile()) throw new Error('Not a public file');
    size = info.size;
  } catch {
    reject(res, 404, head);
    return;
  }

  if (!html) res.setHeader('Cache-Control', 'public, max-age=3600');
  res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': size });
  if (head) { res.end(); return; }
  const stream = createReadStream(safePath);
  stream.on('error', () => res.destroy());
  res.once('close', () => stream.destroy());
  stream.pipe(res);
}

export function createBloomverseServer({
  distDir = DEFAULT_DIST, configPath = DEFAULT_CONFIG, upstreamPort = 8080,
  authLimit = 30, generalLimit = 2000, now = Date.now, privateEnvPath = DEFAULT_PRIVATE_ENV, betaRegistration, onlinePhotos, onlinePush, widgetApi, privacy,
} = {}) {
  const config = readPublicConfig(configPath);
  const register = betaRegistration ?? createBetaRegistration({ serviceKey: readServiceRoleKey(privateEnvPath), upstreamPort });
  const photos = onlinePhotos ?? createOnlinePhotos({ serviceKey: readServiceRoleKey(privateEnvPath), publishableKey: config?.publishableKey, upstreamPort });
  const widget = widgetApi ?? createWidgetApi({serviceKey:readServiceRoleKey(privateEnvPath),upstreamPort});
  const countWidget = makeCounter(180, now);
  let widgetRequests = 0;
  let photoRequests = 0;
  let heavyPhotoRequests = 0;
  let pushRequests = 0;
  const dist = realpath(distDir).catch(() => undefined);
  const countGeneral = makeCounter(generalLimit, now);
  const countAuth = makeCounter(authLimit, now);
  const countClose = makeCounter(10, now);

  async function onRequest(req, res) {
    guardHeaders(res);
    const head = req.method === 'HEAD';
    if (!countGeneral()) { res.setHeader('Retry-After', '60'); reject(res, 429, head); return; }
    if (!allowedOrigin(req.headers.origin, req.headers.host)) { reject(res, 403, head); return; }

    const target = parsedTarget(req.url);
    if (!target) { reject(res, 400, head); return; }
    const { path, query } = target;
    const photoRoute = path === '/api/beta/photos' || /^\/api\/beta\/photos\/[a-f0-9-]{36}$/i.test(path);
    const backupRoute = path === '/api/beta/backup';
    const largeBodyLimit = backupRoute ? 8 * 1024 * 1024 : photoRoute && req.method === 'POST' ? 704 * 1024 : MAX_BODY;
    const contentLength = req.headers['content-length'];
    const bodyExpected = (contentLength !== undefined && Number(contentLength) !== 0) || req.headers['transfer-encoding'] !== undefined;
    if (contentLength !== undefined && Number(contentLength) > largeBodyLimit) { reject(res, 413, head); return; }
    if (bodyExpected && ['GET', 'HEAD'].includes(req.method)) { reject(res, 400, head); return; }

    if (privacy && !privacy.ready && path.startsWith('/api/')) { reject(res,503,head); return; }
    const route=privacyRoute(path,req.method);
    if (route) {
      const [kind]=route;
      const photo=kind==='photo';
      if (!photo && req.method!=='POST') { reject(res,405,head); return; }
      if (query || (photo && bodyExpected) || (!photo && !bodyExpected)) { reject(res,400,head); return; }
      if (!photo && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { reject(res,415,head); return; }
      if (!config || !privacy) { reject(res,503,head); return; }
      if (!req.headers.authorization || jwtRole(req.headers.authorization.replace(/^Bearer /,''))!=='authenticated'
        || (req.headers.apikey!==undefined && req.headers.apikey!==config.publishableKey)) { reject(res,401,head); return; }
      if (kind==='close' && (!countAuth() || !countClose())) { res.setHeader('Retry-After','60'); reject(res,429,head); return; }
      let body={};
      if (!photo) {
        const bytes=await readBody(req,1024);
        try { body=JSON.parse(bytes.toString('utf8')); } catch { reject(res,400,head); return; }
      }
      const result=await privacy.handle({route,authorization:req.headers.authorization,body});
      json(res,result.status,result.body);
      return;
    }

    if (path === '/api/beta/widget') {
      if (req.method !== 'POST') { res.setHeader('Allow','POST'); reject(res,405,head); return; }
      if (query || !bodyExpected) { reject(res,400,head); return; }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { reject(res,415,head); return; }
      if (!config) { reject(res,503,head); return; }
      if (widgetRequests >= 8 || !countWidget()) { res.setHeader('Retry-After','60'); reject(res,429,head); return; }
      widgetRequests++;
      try {
        const bytes = await readBody(req, 512);
        let body;
        try { body = JSON.parse(bytes.toString('utf8')); } catch { reject(res,400,head); return; }
        const result = await widget({body, authorization:req.headers.authorization});
        json(res,result.status,result.body);
      } finally { widgetRequests--; }
      return;
    }

    if (path === '/api/beta/push') {
      if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); reject(res, 405, head); return; }
      if (query) { reject(res, 400, head); return; }
      if (!config || !onlinePush) { reject(res, 503, head); return; }
      if (!req.headers.authorization || !browserBearer(req.headers.authorization, config.publishableKey)) { reject(res, 401, head); return; }
      if (req.method === 'POST' && (!bodyExpected || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? ''))) { reject(res, 415, head); return; }
      if (pushRequests >= 8) { res.setHeader('Retry-After', '5'); reject(res, 429, head); return; }
      pushRequests += 1;
      try {
        let body;
        if (bodyExpected) {
          const buffer = await readBody(req);
          try { body = JSON.parse(buffer.toString('utf8')); } catch { reject(res, 400, head); return; }
        }
        const result = await onlinePush.handle({ method: req.method, path, query, authorization: req.headers.authorization, body });
        json(res, result.status, result.body);
      } finally { pushRequests -= 1; }
      return;
    }

    if (photoRoute || backupRoute) {
      res.setTimeout(35_000);
      const methods = backupRoute || path === '/api/beta/photos' ? ['GET', 'POST'] : ['GET', 'PATCH', 'DELETE'];
      if (!methods.includes(req.method)) { res.setHeader('Allow', methods.join(', ')); reject(res, 405, head); return; }
      if (!config) { reject(res, 503, head); return; }
      if (!req.headers.authorization || !browserBearer(req.headers.authorization, config.publishableKey)) { reject(res, 401, head); return; }
      if (bodyExpected && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { reject(res, 415, head); return; }
      const heavy = backupRoute || req.method === 'POST';
      if (photoRequests >= 24 || (heavy && heavyPhotoRequests >= 3)) { res.setHeader('Retry-After', '5'); reject(res, 429, head); return; }
      photoRequests += 1;
      if (heavy) heavyPhotoRequests += 1;
      try {
        let body;
        if (bodyExpected) {
          const buffer = await readBody(req, largeBodyLimit);
          try { body = JSON.parse(buffer.toString('utf8')); } catch { reject(res, 400, head); return; }
        }
        const result = await photos({ method: req.method, path, query, authorization: req.headers.authorization, body });
        if (result.bytes) {
          res.writeHead(result.status, { 'Content-Type': 'image/jpeg', 'Content-Length': result.bytes.length });
          res.end(result.bytes);
        } else json(res, result.status, result.body);
      } finally {
        photoRequests -= 1;
        if (heavy) heavyPhotoRequests -= 1;
      }
      return;
    }

    if (path === '/api/beta/register') {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); reject(res, 405, head); return; }
      if (!countAuth()) { res.setHeader('Retry-After', '60'); reject(res, 429, head); return; }
      if (query || !bodyExpected) { reject(res, 400, head); return; }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { reject(res, 415, head); return; }
      if (!config) { reject(res, 503, head); return; }
      const body = await readBody(req);
      let payload;
      try { payload = JSON.parse(body.toString('utf8')); } catch { reject(res, 400, head); return; }
      const result = await register(payload);
      json(res, result.status, result.body);
      return;
    }

    if (path.startsWith('/api/')) {
      const upstreamPath = path.slice('/api'.length);
      const methods = methodsFor(upstreamPath);
      if (!methods) { reject(res, 404, head); return; }
      if (!methods.includes(req.method)) { res.setHeader('Allow', methods.join(', ')); reject(res, 405, head); return; }
      if (authRoutes.has(upstreamPath) && !countAuth()) { res.setHeader('Retry-After', '60'); reject(res, 429, head); return; }
      if (!config) { reject(res, 503, head); return; }
      if (upstreamPath === '/auth/v1/token') {
        const grants = new URLSearchParams(query).getAll('grant_type');
        if (grants.length !== 1 || !['password', 'refresh_token'].includes(grants[0])) { reject(res, 400, head); return; }
      }
      if ((req.headers.apikey !== undefined && req.headers.apikey !== config.publishableKey) || !browserBearer(req.headers.authorization, config.publishableKey)) {
        reject(res, 403, head);
        return;
      }
      if (bodyExpected && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { reject(res, 415, head); return; }
      const body = bodyExpected ? await readBody(req) : undefined;
      // Keep upstream HTTP framing separate from the browser's headers.
      forwardApi(req, res, upstreamPort, upstreamPath + query, config, body ?? Buffer.alloc(0));
      return;
    }

    if (!['GET', 'HEAD'].includes(req.method)) { res.setHeader('Allow', 'GET, HEAD'); reject(res, 405, head); return; }
    if (path === '/') { res.writeHead(302, { Location: '/online' }); res.end(); return; }
    if (path === '/online-config.json') {
      if (!config) { reject(res, 503, head); return; }
      json(res, 200, config, head);
      return;
    }
    if (path === '/online' || path.startsWith('/online/') || path === '/index.html') {
      await serveStatic(res, await dist, 'index.html', 'text/html; charset=utf-8', head, true);
      return;
    }

    const contentType = mediaTypes.get(extname(path));
    if (!contentType || path === '/sw.js') { reject(res, 404, head); return; }
    // Push worker has no cache handler; always revalidate its code on registration.
    const pushWorker = path === '/online-push-sw.js';
    await serveStatic(res, await dist, path.slice(1), contentType, head, pushWorker);
  }

  const server = createServer({ headersTimeout: 5000, requestTimeout: 10_000, keepAliveTimeout: 3000, maxHeaderSize: 8192 }, (req, res) => {
    void onRequest(req, res).catch((failure) => reject(res, failure instanceof RequestFailure ? failure.status : 500, req.method === 'HEAD'));
  });
  server.maxConnections = 128;
  server.setTimeout(15_000);
  server.on('clientError', (_error, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const config = readPublicConfig(DEFAULT_CONFIG);
  const directory=fileURLToPath(new URL('../../server-runtime/',import.meta.url));
  const serviceKey=readServiceRoleKey(DEFAULT_PRIVATE_ENV);
  const publishableKey=config?.publishableKey;
  const [command,tip,...extra]=process.argv.slice(2);
  if (!serviceKey || !publishableKey || extra.length ||
      ![undefined,'--init-privacy','--privacy-tip','--recover-privacy'].includes(command) ||
      (command==='--recover-privacy' ? !/^[0-9a-f]{64}$/.test(tip??'') : tip!==undefined)) {
    throw new Error('Invalid server configuration or recovery arguments');
  }
  const archive=process.env.BLOOM_PRIVACY_ARCHIVE;
  const witness=process.env.BLOOM_PRIVACY_WITNESS;
  if (!archive || !witness) throw new Error('Private backup and witness mounts required');
  const publicKey=command==='--init-privacy'?readFileSync(process.env.BLOOM_PRIVACY_PUBLIC_KEY):undefined;
  if (command==='--init-privacy') provisionJournal(directory);
  const replica=createReplica({directory,archive,witness,publicKey});
  let onlinePush;
  const privacy=createPrivacy({directory,replica,serviceKey,publishableKey,
    onPause:()=>onlinePush?.stop(),onResume:()=>onlinePush?.start()});
  // Do not open a listener or run the push scheduler before deletion replay.
  if (command!=='--privacy-tip') await privacy.initialize({
    bind:command==='--init-privacy', recoveryTip:command==='--recover-privacy'?tip:undefined,
  });
  if (command) {
    console.log('Verified privacy journal tip',privacy.tip);
    await privacy.close();
  } else {
    onlinePush = await createOnlinePush({ serviceKey, publishableKey, upstreamPort: 8080 });
    const server = createBloomverseServer({ onlinePush, privacy });
    server.on('close', () => { onlinePush.stop(); void privacy.close(); });
    server.on('error', () => { console.error('Bloomverse online server could not start.'); process.exitCode = 1; });
    server.listen(8787, '127.0.0.1', () => {
      onlinePush.start();
      console.log('Bloomverse online server is listening on http://127.0.0.1:8787.');
    });
  }
}
