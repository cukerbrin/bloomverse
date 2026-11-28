import { Buffer } from 'node:buffer';
import { createECDH, ECDH, randomUUID } from 'node:crypto';
import { link, mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { clearInterval, setInterval } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { serviceHttp } from './registration.mjs';

const defaultPrivateDir = fileURLToPath(new URL('../../server-runtime/', import.meta.url));
const defaultSubject = 'https://exuberant-getting-tubeless.ngrok-free.dev';
const route = '/api/beta/push';
const preferenceKeys = ['care', 'photo', 'gifts', 'messages', 'comments'];
const defaultPreferences = { care: true, photo: false, gifts: false, messages: false, comments: false };
const notificationRoutes = { care: '/online/care', photo: '/online/photos', gift: '/online/mail', message: '/online/messages', comment: '/online/feed', test: '/online/settings#care-notifications' };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const errors = {
  invalid: { status: 400, body: { error: 'push-invalid-request' } },
  unauthorized: { status: 401, body: { error: 'sign-in-required' } },
  forbidden: { status: 403, body: { error: 'push-unavailable' } },
  missing: { status: 404, body: { error: 'push-device-unavailable' } },
  conflict: { status: 409, body: { error: 'push-device-conflict' } },
  limit: { status: 429, body: { error: 'push-limit' } },
  unavailable: { status: 503, body: { error: 'push-unavailable' } },
};
const ok = body => ({ status: 200, body });

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function validPreferences(value) {
  return exact(value, preferenceKeys) && preferenceKeys.every(key => typeof value[key] === 'boolean');
}

export function validPushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\/[!-~]+$/.test(value)) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.href !== value || url.username || url.password || url.port || url.hash || url.protocol !== 'https:') return false;
  const { hostname, pathname, search } = url;
  if (hostname === 'fcm.googleapis.com') return !search && /^\/fcm\/send\/[A-Za-z0-9_:-]{1,1024}$/.test(pathname);
  if (hostname === 'updates.push.services.mozilla.com') return !search && /^\/wpush\/v2\/[A-Za-z0-9_-]{1,1024}$/.test(pathname);
  if (hostname === 'web.push.apple.com') return !search && /^\/[A-Za-z0-9_-]{1,1024}$/.test(pathname);
  return /^wns[0-9]*-[a-z0-9]+\.notify\.windows\.com$/.test(hostname)
    && pathname === '/w/' && /^\?token=[A-Za-z0-9_%+=./-]{1,1900}$/.test(search);
}

function decodeKey(value, length) {
  if (typeof value !== 'string' || value.length !== Math.ceil(length * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64url');
  return bytes.length === length && bytes.toString('base64url') === value ? bytes : null;
}

function validClientPublicKey(key) {
  const bytes = decodeKey(key, 65);
  if (bytes?.[0] !== 4) return false;
  try { return ECDH.convertKey(bytes, 'prime256v1').equals(bytes); } catch { return false; }
}

function validVapidKeys(keys) {
  if (!exact(keys, ['publicKey', 'privateKey'])) return false;
  const privateBytes = decodeKey(keys.privateKey, 32);
  const publicBytes = decodeKey(keys.publicKey, 65);
  if (!privateBytes || !publicBytes) return false;
  try {
    const pair = createECDH('prime256v1');
    pair.setPrivateKey(privateBytes);
    return pair.getPublicKey().equals(publicBytes);
  } catch { return false; }
}

async function readVapidFile(path) {
  const file = await open(path, 'r');
  try {
    if ((await file.stat()).size > 1024) throw new Error('Invalid push keys');
    const keys = JSON.parse(await file.readFile('utf8'));
    if (!validVapidKeys(keys)) throw new Error('Invalid push keys');
    return keys;
  } finally { await file.close(); }
}

async function loadVapidKeys(privateDir) {
  const path = join(privateDir, 'web-push-vapid.json');
  try { return await readVapidFile(path); } catch (failure) {
    if (failure?.code !== 'ENOENT') throw failure;
  }
  await mkdir(privateDir, { recursive: true, mode: 0o700 });
  const keys = generateVAPIDKeys();
  const temporary = join(privateDir, '.web-push-' + randomUUID() + '.tmp');
  const file = await open(temporary, 'wx', 0o600);
  try {
    try {
      await file.writeFile(JSON.stringify(keys));
      await file.sync();
    } finally { await file.close(); }
    try { await link(temporary, path); } catch (failure) {
      if (failure?.code !== 'EEXIST') throw failure;
    }
    return await readVapidFile(path);
  } finally { await unlink(temporary).catch(() => {}); }
}

function validSubject(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' && !url.username && !url.password && !url.hash)
      || (url.protocol === 'mailto:' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(url.pathname) && !url.search && !url.hash);
  } catch { return false; }
}

function timezone(value) {
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(value)) return null;
  try { return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone; } catch { return null; }
}

function parseRequest(method, path, query, body) {
  if (path !== route || query) return null;
  if (method === 'GET' && body === undefined) return { action: 'list' };
  if (method !== 'POST') return null;
  if (exact(body, ['action', 'endpoint', 'preferences']) && body.action === 'preferences'
    && validPushEndpoint(body.endpoint) && validPreferences(body.preferences)) {
    return { action: 'preferences', endpoint: body.endpoint, preferences: body.preferences };
  }
  if (exact(body, ['action', 'endpoint']) && ['status', 'unsubscribe', 'test'].includes(body.action) && validPushEndpoint(body.endpoint)) {
    return { action: body.action, endpoint: body.endpoint };
  }
  if (!exact(body, ['action', 'subscription', 'timezone', 'language']) || body.action !== 'subscribe') return null;
  const { subscription, language } = body;
  const zone = timezone(body.timezone);
  if (!exact(subscription, ['endpoint', 'keys']) || !exact(subscription.keys, ['p256dh', 'auth']) || !zone
    || !['en', 'ru'].includes(language) || !validPushEndpoint(subscription.endpoint)
    || !validClientPublicKey(subscription.keys.p256dh) || !decodeKey(subscription.keys.auth, 16)) return null;
  return { action: 'subscribe', endpoint: subscription.endpoint, ...subscription.keys, timezone: zone, language };
}

async function verifySession({ authorization, publishableKey, upstreamPort, fetchImpl }) {
  if (typeof authorization !== 'string' || authorization.length > 6000 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return null;
  try {
    const response = await fetchImpl('http://127.0.0.1:' + upstreamPort + '/auth/v1/user', {
      headers: { apikey: publishableKey, authorization }, redirect: 'error', cache: 'no-store', signal: globalThis.AbortSignal.timeout(2500),
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) return undefined;
    const user = await response.json();
    return user?.role === 'authenticated' && !user.is_anonymous && uuid.test(user.id) ? user.id : null;
  } catch { return undefined; }
}

function rpcFailure(result) {
  switch (result?.data?.code) {
    case '42501': return errors.forbidden;
    case '22023': return errors.invalid;
    case '54000': return errors.limit;
    case 'BVP01': return errors.conflict;
    default: return errors.unavailable;
  }
}

function reminder(language, kind) {
  const text = {
    ru: {
      care: 'Пора проверить почву. Поливайте только при необходимости.',
      photo: 'Как подрос ваш зелёный друг? Добавьте новое фото в историю растения.',
      gift: 'В почте вашего растения ждёт подарок от друга!',
      message: 'Друг написал вашему растению. Загляните в сообщения.',
      comment: 'Друг оставил комментарий к публикации вашего растения.',
      test: 'Этот браузер получил тестовое уведомление BLOOMVERSE.',
    },
    en: {
      care: 'Time to check the soil. Water only if needed.',
      photo: 'How has your green friend grown? Add a new photo to its story.',
      gift: 'A gift from a friend is waiting in your plant’s mailbox!',
      message: 'A friend has written to your plant. Open your messages.',
      comment: 'A friend commented on your plant’s post.',
      test: 'This browser received a BLOOMVERSE test notification.',
    },
  };
  return { title: 'BLOOMVERSE', language, kind, body: text[language][kind], url: notificationRoutes[kind], tag: 'bloomverse-' + kind };
}

function validStoredDevice(device) {
  return !!device && uuid.test(device.id) && validPushEndpoint(device.endpoint)
    && validClientPublicKey(device.p256dh) && !!decodeKey(device.auth, 16) && ['en', 'ru'].includes(device.language)
    && typeof device.updatedAt === 'string' && Number.isFinite(Date.parse(device.updatedAt));
}

export async function createOnlinePush({
  serviceKey, publishableKey, upstreamPort = 8080, fetchImpl = globalThis.fetch, pushFetch = globalThis.fetch,
  privateDir = defaultPrivateDir, vapidSubject = defaultSubject, intervalMs = 60_000, now = Date.now,
} = {}) {
  if (!serviceKey || !publishableKey || !validSubject(vapidSubject)) {
    return { handle: async () => errors.unavailable, start() {}, stop() {}, runOnce: async () => {} };
  }
  let vapidKeys;
  try { vapidKeys = await loadVapidKeys(privateDir); } catch {
    return { handle: async () => errors.unavailable, start() {}, stop() {}, runOnce: async () => {} };
  }
  const request = serviceHttp({ serviceKey, upstreamPort, fetchImpl });
  const rpc = (name, args, timeout) => request('/rest/v1/rpc/' + name, 'POST', args, timeout);

  async function send(device, kind, ttl) {
    if (!validStoredDevice(device)) return 'invalid';
    let response;
    try {
      const subscription = { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } };
      const details = generateRequestDetails(subscription, JSON.stringify(reminder(device.language, kind)), {
        TTL: ttl, urgency: 'normal', topic: 'bloomverse-' + kind, vapidDetails: { ...vapidKeys, subject: vapidSubject },
      });
      if (details.endpoint !== device.endpoint || details.method !== 'POST') return 'invalid';
      response = await pushFetch(device.endpoint, {
        method: 'POST', headers: details.headers, body: details.body, redirect: 'manual', signal: globalThis.AbortSignal.timeout(4500),
      });
      void response.body?.cancel().catch(() => {});
    } catch { return 'failed'; }
    if (response.ok) return 'sent';
    if (response.status !== 404 && response.status !== 410) return 'failed';
    const removed = await rpc('bv_push_expired', { p_device_id: device.id, p_updated_at: device.updatedAt });
    return removed?.ok ? 'expired' : 'failed';
  }

  async function handle({ method, path, query, authorization, body }) {
    const input = parseRequest(method, path, query, body);
    if (!input) return errors.invalid;
    const user = await verifySession({ authorization, publishableKey, upstreamPort, fetchImpl });
    if (user === undefined) return errors.unavailable;
    if (!user) return errors.unauthorized;
    if (input.action === 'preferences') {
      const saved = await rpc('bv_push_preferences', { p_user_id: user, p_endpoint: input.endpoint, p_preferences: input.preferences });
      if (!saved?.ok) return rpcFailure(saved);
      if (saved.data === null) return errors.missing;
      return saved.data?.ok === true ? ok({ ok: true }) : errors.unavailable;
    }
    const result = await rpc('bv_push_device', {
      p_user_id: user, p_action: input.action, p_endpoint: input.endpoint ?? null, p_p256dh: input.p256dh ?? null,
      p_auth_key: input.auth ?? null, p_timezone: input.timezone ?? null, p_language: input.language ?? null,
    });
    if (!result?.ok) return rpcFailure(result);
    if (input.action === 'list') {
      const devices = result.data?.devices;
      return Number.isInteger(devices) && devices >= 0 && devices <= 5 ? ok({ publicKey: vapidKeys.publicKey, devices }) : errors.unavailable;
    }
    if (input.action === 'status') {
      const preferences = result.data?.preferences ?? defaultPreferences;
      return typeof result.data?.enabled === 'boolean' && validPreferences(preferences)
        ? ok({ enabled: result.data.enabled, preferences }) : errors.unavailable;
    }
    if (input.action === 'test') {
      if (result.data === null) return errors.missing;
      const status = await send(result.data, 'test', 60);
      return status === 'sent' ? ok({ ok: true }) : status === 'expired' ? errors.missing : errors.unavailable;
    }
    return result.data?.ok === true ? ok({ ok: true }) : errors.unavailable;
  }

  let timer;
  let generation = 0;
  let running = false;
  async function runOnce() {
    if (running) return;
    running = true;
    const active = generation;
    try {
      const batch = await rpc('bv_push_claim_due', { p_limit: 8 }, 5000);
      if (!batch?.ok || !Array.isArray(batch.data) || batch.data.length > 8) return;
      await Promise.all(batch.data.map(async job => {
        if (!job || !uuid.test(job.claimId) || !Array.isArray(job.deviceIds) || job.deviceIds.length > 5) return;
        const kind = job.kind ?? 'care';
        if (!Object.hasOwn(notificationRoutes, kind) || kind === 'test') return;
        for (const id of job.deviceIds) {
          if (generation !== active || !uuid.test(id)) return;
          const result = await rpc('bv_push_due_device', { p_device_id: id, p_claim_id: job.claimId });
          if (generation !== active || !result?.ok) return;
          if (result.data === null) continue;
          if ((result.data.kind ?? 'care') !== kind) return;
          const seconds = Math.min(900, Math.floor((Date.parse(result.data?.expiresAt) - now()) / 1000));
          if (!(seconds > 0)) return;
          const status = await send(result.data, kind, seconds);
          // Only a definitive expiry permits trying another device. A network timeout is ambiguous.
          if (status !== 'expired' && status !== 'invalid') return;
        }
      }));
    } finally { running = false; }
  }

  return {
    handle,
    runOnce,
    start() {
      if (timer) return;
      const tick = () => { void runOnce().catch(() => {}); };
      timer = setInterval(tick, intervalMs);
      timer.unref();
      tick();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
      generation++;
    },
  };
}
