import type { Session, SupabaseClient } from '@supabase/supabase-js';

const scope = '/online/';
const script = '/online-push-sw.js';
const ownerKey = 'bloomverse-care-push-owner';
const deviceLock = 'bloomverse-care-push-device';

export type CarePushSupport = 'supported' | 'install' | 'unsupported';
const legacyPreferences = { care: true, photo: false, gifts: false, messages: false, comments: false };
export type CarePushPreferences = typeof legacyPreferences;
export type CarePushState = {
  ownerId: string;
  registration?: ServiceWorkerRegistration;
  publicKey?: Uint8Array<ArrayBuffer>;
  hasSubscription: boolean;
  enabled: boolean;
  available: boolean;
  preferences: CarePushPreferences;
};

export class CarePushError extends Error {
  constructor(readonly code: string) { super('Care push request failed'); }
}

export function getCarePushSupport(): CarePushSupport {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return 'unsupported';
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia('(display-mode: standalone)').matches;
  if (ios && !standalone) return 'install';
  return 'Notification' in window && 'PushManager' in window ? 'supported' : 'unsupported';
}

function readOwner() {
  try { return localStorage.getItem(ownerKey); }
  catch { return null; }
}

function clearOwner(expected: string | null) {
  try { if (localStorage.getItem(ownerKey) === expected) localStorage.removeItem(ownerKey); }
  catch { /* The browser may restrict storage. */ }
}

let pendingDeviceTask: Promise<unknown> = Promise.resolve();
async function withDeviceLock<T>(work: () => Promise<T>): Promise<T> {
  if (navigator.locks) return await navigator.locks.request(deviceLock, work);
  const next = pendingDeviceTask.then(work, work);
  pendingDeviceTask = next.catch(() => undefined);
  return next;
}

const absolute = (path: string) => new URL(path, window.location.origin).href;

async function findWorker() {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration(absolute(scope));
  return registration?.scope === absolute(scope) && [registration.active, registration.waiting, registration.installing]
    .some(worker => worker?.scriptURL === absolute(script)) ? registration : undefined;
}

function waitUntilActive(registration: ServiceWorkerRegistration) {
  const desired = absolute(script);
  function isCurrent() {
    const active = registration.active;
    return active?.scriptURL === desired && active.state === 'activated'
      && ![registration.installing, registration.waiting].some(worker => worker && worker !== active && worker.state !== 'redundant');
  }
  if (isCurrent()) return Promise.resolve(registration);
  return new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    const watched = new Set<ServiceWorker>();
    let update = registration.installing ?? registration.waiting;
    const timer = window.setTimeout(() => { dispose(); reject(new CarePushError('worker-unavailable')); }, 8000);
    function dispose() {
      window.clearTimeout(timer);
      registration.removeEventListener('updatefound', check);
      watched.forEach(worker => worker.removeEventListener('statechange', check));
    }
    function check() {
      update ??= registration.installing ?? registration.waiting;
      if (update?.state === 'redundant' && update !== registration.active) {
        dispose();
        reject(new CarePushError('worker-unavailable'));
        return;
      }
      if (isCurrent()) {
        dispose();
        resolve(registration);
        return;
      }
      for (const worker of [registration.installing, registration.waiting, registration.active]) {
        if (worker && !watched.has(worker)) {
          watched.add(worker);
          worker.addEventListener('statechange', check);
        }
      }
    }
    registration.addEventListener('updatefound', check);
    check();
  });
}

async function ensureWorker() {
  const existing = await findWorker();
  const registration = existing ? await existing.update() : await navigator.serviceWorker.register(script, { scope, updateViaCache: 'none' });
  return waitUntilActive(registration);
}

async function requestPush(accessToken: string, body?: object) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), body && 'action' in body && body.action === 'test' ? 9000 : 3500);
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}` };
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/beta/push', {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal,
    });
    const result = await response.json().catch(() => undefined);
    if (!response.ok) {
      const code = response.status === 409 ? 'push-device-conflict' : response.status === 404 ? 'push-device-unavailable'
        : response.status === 429 ? 'push-limit' : 'push-unavailable';
      throw new CarePushError(code);
    }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new CarePushError('push-unavailable');
    return result as Record<string, unknown>;
  } finally { window.clearTimeout(timer); }
}

async function submitPush(accessToken: string, body: object) {
  if ((await requestPush(accessToken, body)).ok !== true) throw new CarePushError('push-unavailable');
}

async function currentSession(client: SupabaseClient) {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) throw new CarePushError('sign-in-required');
  return data.session;
}

async function detach(registration: ServiceWorkerRegistration, expectedOwner: string | null, token?: string) {
  const subscription = await registration.pushManager.getSubscription();
  let remoteRemoved = false;
  if (subscription) {
    if (token) {
      try { await submitPush(token, { action: 'unsubscribe', endpoint: subscription.endpoint }); remoteRemoved = true; }
      catch { /* Continue with local removal even while the server is offline. */ }
    }
    if (!await subscription.unsubscribe() && (await registration.pushManager.getSubscription())?.endpoint === subscription.endpoint) {
      throw new CarePushError('browser-unsubscribe');
    }
  } else remoteRemoved = true;
  clearOwner(expectedOwner);
  if (typeof registration.getNotifications === 'function') {
    try { (await registration.getNotifications()).forEach(notification => notification.close()); }
    catch { /* The browser already removed its live subscription. */ }
  }
  return remoteRemoved;
}

async function reconcileOwner(activeOwner: string | null, previous: Session | null) {
  const bound = readOwner();
  if (bound && bound === activeOwner) return;
  const registration = await findWorker();
  if (!registration) { clearOwner(bound); return; }
  if (readOwner() !== bound) return;
  await detach(registration, bound, bound && previous?.user.id === bound ? previous.access_token : undefined);
}

export function observeCarePushAccount(client: SupabaseClient): () => void {
  let previous: Session | null = null;
  let generation = 0;
  const { data } = client.auth.onAuthStateChange((event, session) => {
    const leaving = previous;
    previous = session;
    if (event === 'TOKEN_REFRESHED' || (session && leaving?.user.id === session.user.id)) return;
    const request = ++generation;
    // Work after this Auth callback and use its captured token for best-effort remote removal.
    void Promise.resolve().then(() => withDeviceLock(async () => {
      if (request === generation) await reconcileOwner(session?.user.id ?? null, leaving);
    })).catch(() => undefined);
  });
  return () => { generation++; data.subscription.unsubscribe(); };
}

export async function disconnectCarePush(client: SupabaseClient): Promise<void> {
  try {
    const session = await currentSession(client).catch(() => null);
    await withDeviceLock(async () => {
      const bound = readOwner();
      const registration = await findWorker();
      if (registration) await detach(registration, bound, bound && session?.user.id === bound ? session.access_token : undefined);
      else clearOwner(bound);
    });
  } catch { /* Sign-out still completes if the browser cannot access its subscription. */ }
}

function decodePublicKey(value: unknown) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(value)) return;
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '=');
  const decoded = Uint8Array.from(raw, character => character.charCodeAt(0));
  return decoded.length === 65 && decoded[0] === 4 ? decoded : undefined;
}

function sameKey(subscription: PushSubscription, key: Uint8Array<ArrayBuffer>) {
  const previous = subscription.options.applicationServerKey;
  if (!previous) return true;
  const actual = new Uint8Array(previous);
  return actual.length === key.length && actual.every((byte, index) => byte === key[index]);
}

function parsePreferences(value: unknown): CarePushPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...legacyPreferences };
  const current = value as Partial<Record<keyof CarePushPreferences, unknown>>;
  return {
    care: typeof current.care === 'boolean' ? current.care : legacyPreferences.care,
    photo: current.photo === true,
    gifts: current.gifts === true,
    messages: current.messages === true,
    comments: current.comments === true,
  };
}

export async function loadCarePush(client: SupabaseClient): Promise<CarePushState> {
  const session = await currentSession(client);
  const ownerId = session.user.id;
  return withDeviceLock(async () => {
    await reconcileOwner(ownerId, null);
    let registration = await findWorker();
    let subscription = await registration?.pushManager.getSubscription();
    try {
      const config = await requestPush(session.access_token);
      const publicKey = decodePublicKey(config.publicKey);
      if (!publicKey) throw new CarePushError('push-unavailable');
      registration = await ensureWorker();
      subscription = await registration.pushManager.getSubscription();
      if (subscription && !sameKey(subscription, publicKey)) {
        await detach(registration, ownerId, session.access_token);
        subscription = null;
      }
      const status = subscription ? await requestPush(session.access_token, { action: 'status', endpoint: subscription.endpoint }) : undefined;
      return {
        ownerId, registration, publicKey, hasSubscription: !!subscription, enabled: status?.enabled === true,
        available: true, preferences: parsePreferences(status?.preferences),
      };
    } catch {
      return { ownerId, registration, hasSubscription: !!subscription, enabled: false, available: false, preferences: { ...legacyPreferences } };
    }
  });
}

export function enableCarePush(client: SupabaseClient, state: CarePushState, language: 'en' | 'ru') {
  return withDeviceLock(async () => {
    const session = await currentSession(client);
    const { ownerId, registration, publicKey } = state;
    if (!registration || !publicKey || session.user.id !== ownerId) throw new CarePushError('sign-in-required');
    await reconcileOwner(ownerId, null);
    let subscription = await registration.pushManager.getSubscription();
    try {
      localStorage.setItem(ownerKey, ownerId);
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      const { endpoint, keys } = subscription.toJSON();
      if (!endpoint || !keys?.p256dh || !keys.auth) throw new CarePushError('push-unavailable');

      const latest = await currentSession(client);
      if (latest.user.id !== ownerId) throw new CarePushError('sign-in-required');
      await submitPush(latest.access_token, {
        action: 'subscribe', subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
        language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      });
      if ((await currentSession(client)).user.id !== ownerId) throw new CarePushError('sign-in-required');
    } catch (failure) {
      if (subscription) await detach(registration, ownerId, session.access_token).catch(() => undefined);
      else clearOwner(ownerId);
      throw failure;
    }
  });
}

export function disableCarePush(client: SupabaseClient, state: CarePushState) {
  return withDeviceLock(async () => {
    const session = await currentSession(client);
    if (session.user.id !== state.ownerId || readOwner() !== state.ownerId) throw new CarePushError('sign-in-required');
    if (!state.registration) return true;
    return detach(state.registration, state.ownerId, session.access_token);
  });
}

export function testCarePush(client: SupabaseClient, state: CarePushState) {
  return withDeviceLock(async () => {
    const session = await currentSession(client);
    if (session.user.id !== state.ownerId || readOwner() !== state.ownerId) throw new CarePushError('sign-in-required');
    const subscription = await state.registration?.pushManager.getSubscription();
    if (!subscription) throw new CarePushError('push-device-unavailable');
    await submitPush(session.access_token, { action: 'test', endpoint: subscription.endpoint });
  });
}

export function updateCarePushPreferences(client: SupabaseClient, state: CarePushState, preferences: CarePushPreferences) {
  return withDeviceLock(async () => {
    const session = await currentSession(client);
    if (session.user.id !== state.ownerId || readOwner() !== state.ownerId) throw new CarePushError('sign-in-required');
    if (!state.enabled) throw new CarePushError('push-device-unavailable');
    const registration = await ensureWorker();
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) throw new CarePushError('push-device-unavailable');
    const latest = await currentSession(client);
    if (latest.user.id !== state.ownerId || readOwner() !== state.ownerId) throw new CarePushError('sign-in-required');
    await submitPush(latest.access_token, { action: 'preferences', endpoint: subscription.endpoint, preferences });
    if ((await currentSession(client)).user.id !== state.ownerId) throw new CarePushError('sign-in-required');
  });
}
