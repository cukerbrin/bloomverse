import { Buffer } from 'node:buffer';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import process from 'node:process';
import { fileURLToPath, URL, URLSearchParams } from 'node:url';
import { serviceHttp } from './registration.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const photoPath = /^\/api\/beta\/photos\/([0-9a-f-]{36})$/i;
const maxInput = 512 * 1024;
const maxPhotos = 30;
const albumFormat = 'bloomverse.online.album';
const workerPath = fileURLToPath(new URL('./photo-worker.mjs', import.meta.url));
const errors = {
  invalid: { status: 400, body: { error: 'invalid-request' } },
  photo: { status: 422, body: { error: 'invalid-photo' } },
  unauthorized: { status: 401, body: { error: 'sign-in-required' } },
  missing: { status: 404, body: { error: 'album-unavailable' } },
  limit: { status: 429, body: { error: 'photo-limit' } },
  unavailable: { status: 503, body: { error: 'unavailable' } },
};

function exact(value, fields) {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length
    && fields.every(field => Object.hasOwn(value, field));
}

function validDate(value) {
  return typeof value === 'string' && value >= '1900-01-01' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function validCaption(value) {
  return typeof value === 'string' && value.length <= 200 && [...value].length <= 100 && value.isWellFormed() && !value.includes('\0');
}

function decodeJpeg(value, limit = maxInput) {
  if (typeof value !== 'string' || value.length > 4 * Math.ceil(limit / 3) || value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64');
  return bytes.length >= 20 && bytes.length <= limit && bytes.readUInt16BE(0) === 0xffd8 && bytes.toString('base64') === value ? bytes : null;
}

function normalizePhoto(value) {
  if (!validDate(value.date) || !validCaption(value.caption)) return null;
  const input = decodeJpeg(value.inputBase64);
  if (!input) return null;
  return { date: value.date, caption: value.caption.trim(), input, sourceHash: createHash('sha256').update(input).digest('hex') };
}

function validRestoreAlbum(album) {
  return exact(album, ['format', 'version', 'exportedAt', 'photos', 'notes']) && album.format === albumFormat && album.version === 1
    && typeof album.exportedAt === 'string' && album.exportedAt.length <= 35 && Number.isFinite(Date.parse(album.exportedAt))
    && Array.isArray(album.photos) && album.photos.length <= maxPhotos
    && album.photos.every(photo => exact(photo, ['date', 'caption', 'inputBase64']))
    && Array.isArray(album.notes) && album.notes.length <= 1000
    && album.notes.every(note => exact(note, ['kind', 'text', 'createdAt']) && ['note', 'leaf', 'bloom'].includes(note.kind)
      && typeof note.text === 'string' && note.text.length <= 480 && [...note.text].length <= 240 && note.text.trim().length > 0
      && note.text.isWellFormed() && !note.text.includes('\0') && Number.isSafeInteger(note.createdAt)
      && note.createdAt >= 0 && note.createdAt <= 9_999_999_999_999);
}

async function verifySession({ authorization, publishableKey, upstreamPort, fetchImpl }) {
  if (typeof authorization !== 'string' || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization) || authorization.length > 6000) return null;
  try {
    const response = await fetchImpl(`http://127.0.0.1:${upstreamPort}/auth/v1/user`, {
      headers: { apikey: publishableKey, authorization }, redirect: 'error', cache: 'no-store', signal: globalThis.AbortSignal.timeout(2500),
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) return undefined;
    const user = await response.json();
    return user?.role === 'authenticated' && !user.is_anonymous && uuid.test(user.id) ? user.id : null;
  } catch {
    return undefined;
  }
}

let runningWorkers = 0;
function cleanPhotoBatch(inputs) {
  if (!inputs.length) return Promise.resolve([]);
  if (runningWorkers >= 2) return Promise.reject(errors.limit);
  runningWorkers++;
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = fork(workerPath, [], {
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced', windowsHide: true,
        execArgv: ['--max-old-space-size=96'], env: { SystemRoot: process.env.SystemRoot ?? process.env.SYSTEMROOT ?? '' },
      });
    } catch {
      runningWorkers--;
      reject(errors.unavailable);
      return;
    }
    let photos;
    const timer = globalThis.setTimeout(() => { child.kill(); }, 10_000);
    child.once('message', value => { photos = value; });
    child.once('close', code => {
      globalThis.clearTimeout(timer);
      runningWorkers--;
      if (code !== 0 || !Array.isArray(photos)) reject(errors.unavailable);
      else if (photos.length !== inputs.length) reject(errors.photo);
      else resolve(photos);
    });
    child.once('error', () => { child.kill(); });
    child.send(inputs, error => { if (error) child.kill(); });
  });
}

function rpcFailure(result) {
  if (result?.data?.code === '42501') return errors.missing;
  if (result?.data?.code === '54000') return errors.limit;
  if (['22023', '22001', '22007', '23514'].includes(result?.data?.code)) return errors.invalid;
  return errors.unavailable;
}

function parseRoute(method, path, query, body) {
  const photoId = path.match(photoPath)?.[1];
  if (photoId && uuid.test(photoId) && !query) {
    if (method === 'GET') return { action: 'read', photoId };
    if (method === 'DELETE') return body === undefined ? { action: 'remove', photoId } : null;
    if (method === 'PATCH' && exact(body, ['requestPublication']) && typeof body.requestPublication === 'boolean') {
      return { action: 'edit', photoId, date: null, caption: null, share: body.requestPublication };
    }
    const validEdit = exact(body, ['date', 'caption']) || (exact(body, ['date', 'caption', 'requestPublication']) && typeof body.requestPublication === 'boolean');
    if (method === 'PATCH' && validEdit && validDate(body.date) && validCaption(body.caption)) {
      return { action: 'edit', photoId, date: body.date, caption: body.caption.trim(), share: body.requestPublication ?? null };
    }
  }

  const isBackup = path === '/api/beta/backup';
  if (!isBackup && path !== '/api/beta/photos') return null;
  if (method === 'GET') {
    const params = new URLSearchParams(query);
    const plantId = params.get('plantId');
    return params.size === 1 && uuid.test(plantId) ? { action: isBackup ? 'export' : 'list', plantId } : null;
  }
  if (method !== 'POST' || query || !uuid.test(body?.plantId)) return null;
  if (isBackup) return exact(body, ['plantId', 'album']) && validRestoreAlbum(body.album) ? { action: 'restore', plantId: body.plantId, album: body.album } : null;
  return exact(body, ['plantId', 'date', 'caption', 'inputBase64']) ? { action: 'add', plantId: body.plantId, photo: body } : null;
}

export function createOnlinePhotos({ serviceKey, publishableKey, upstreamPort = 8080, fetchImpl = globalThis.fetch } = {}) {
  const request = serviceHttp({ serviceKey, upstreamPort, fetchImpl });
  async function rpc(name, args, timeout) {
    const result = await request(`/rest/v1/rpc/${name}`, 'POST', args, timeout);
    if (!result?.ok) throw rpcFailure(result);
    return result.data;
  }

  return async ({ method, path, query, authorization, body }) => {
    if (!serviceKey || !publishableKey) return errors.unavailable;
    const route = parseRoute(method, path, query, body);
    if (!route) return errors.invalid;
    const user = await verifySession({ authorization, publishableKey, upstreamPort, fetchImpl });
    if (user === undefined) return errors.unavailable;
    if (!user) return errors.unauthorized;
    const photoArgs = { p_user_id: user, p_photo_id: route.photoId };
    const plantArgs = { p_user_id: user, p_plant_id: route.plantId };

    try {
      if (route.action === 'read') {
        const value = await rpc('bv_photo_read', photoArgs);
        if (value === null) return errors.missing;
        const bytes = decodeJpeg(value, 120_000);
        return bytes ? { status: 200, bytes, contentType: 'image/jpeg' } : errors.unavailable;
      }
      if (route.action === 'remove') return await rpc('bv_photo_remove', photoArgs) ? { status: 200, body: { ok: true } } : errors.missing;
      if (route.action === 'edit') {
        const result = await rpc('bv_photo_edit', { ...photoArgs, p_date: route.date, p_caption: route.caption, p_share: route.share });
        return result ? { status: 200, body: result } : errors.missing;
      }
      if (route.action === 'list') return { status: 200, body: await rpc('bv_photo_list', plantArgs) };
      if (route.action === 'export') {
        const result = await rpc('bv_album_export', plantArgs, 5000);
        return result ? { status: 200, body: { format: albumFormat, version: 1, exportedAt: new Date().toISOString(), photos: result.photos, notes: result.notes } } : errors.unavailable;
      }

      const restoring = route.action === 'restore';
      if (await rpc('bv_photo_preflight', { ...plantArgs, p_restore: restoring }) !== true) return errors.missing;
      const inputs = (restoring ? route.album.photos : [route.photo]).map(normalizePhoto);
      if (inputs.some(input => !input)) return errors.photo;
      const outputs = await cleanPhotoBatch(inputs.map(input => input.input));
      if (!restoring) {
        const [photo] = inputs;
        const [clean] = outputs;
        const result = await rpc('bv_photo_add', { ...plantArgs, p_date: photo.date, p_caption: photo.caption, p_jpeg: clean.jpeg,
          p_width: clean.width, p_height: clean.height, p_source_hash: photo.sourceHash });
        return { status: 201, body: result };
      }

      const photos = inputs.map(({ date, caption, sourceHash }, index) => ({ date, caption, sourceHash, ...outputs[index] }));
      const notes = route.album.notes.map(note => ({ ...note, text: note.text.trim() }));
      const result = await rpc('bv_album_restore', { ...plantArgs, p_photos: photos, p_notes: notes }, 8000);
      return { status: 200, body: result };
    } catch (failure) {
      return Object.values(errors).includes(failure) ? failure : errors.unavailable;
    }
  };
}
