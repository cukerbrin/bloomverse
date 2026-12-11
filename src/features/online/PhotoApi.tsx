import type { SupabaseClient } from '@supabase/supabase-js';

export type OnlinePhoto = {
  id: string;
  plantId: string;
  date: string;
  caption: string;
  width: number;
  height: number;
  createdAt: string;
  shareRequested: boolean;
  publicReady: boolean;
  canShare: boolean;
};

export type OnlineAlbum = {
  format: 'bloomverse.online.album';
  version: 1;
  exportedAt: string;
  photos: { date: string; caption: string; inputBase64: string }[];
  notes: { kind: 'note' | 'leaf' | 'bloom'; text: string; createdAt: number }[];
};

export const onlineAlbumLimit = 8 * 1024 * 1024;

export class OnlinePhotoError extends Error {
  constructor(readonly status: number) {
    super('Photo request failed');
  }
}

async function authenticatedRequest(client: SupabaseClient, path: string, init: RequestInit) {
  const { data, error } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new OnlinePhotoError(401);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, { ...init, headers, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new OnlinePhotoError(response.status);
  return response;
}

async function jsonRequest<T>(client: SupabaseClient, path: string, init: RequestInit): Promise<T> {
  return await (await authenticatedRequest(client, path, init)).json() as T;
}

export function listOnlinePhotos(client: SupabaseClient, plantId: string, signal?: AbortSignal) {
  return jsonRequest<OnlinePhoto[]>(client, `/api/beta/photos?plantId=${encodeURIComponent(plantId)}`, { signal });
}

let blobReads = 0;
const photoQueue: (() => void)[] = [];

export function getOnlinePhotoBlob(client: SupabaseClient, id: string, signal?: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const read = () => {
      blobReads++;
      void authenticatedRequest(client, `/api/beta/photos/${encodeURIComponent(id)}`, { signal })
        .then(response => response.blob()).then(resolve, reject).finally(() => {
          blobReads--;
          photoQueue.shift()?.();
        });
    };
    if (blobReads < 2) read();
    else photoQueue.push(read);
  });
}

export function addOnlinePhoto(client: SupabaseClient, body: { plantId: string; date: string; caption: string; inputBase64: string }) {
  return jsonRequest<OnlinePhoto>(client, '/api/beta/photos', { method: 'POST', body: JSON.stringify(body) });
}

export function editOnlinePhoto(client: SupabaseClient, id: string, body: { date: string; caption: string } | { requestPublication: boolean }) {
  return jsonRequest<OnlinePhoto>(client, `/api/beta/photos/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
}

export function deleteOnlinePhoto(client: SupabaseClient, id: string) {
  return jsonRequest<{ ok: true }>(client, `/api/beta/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function exportOnlineAlbum(client: SupabaseClient, plantId: string) {
  return jsonRequest<OnlineAlbum>(client, `/api/beta/backup?plantId=${encodeURIComponent(plantId)}`, {});
}

export function restoreOnlineAlbum(client: SupabaseClient, plantId: string, album: OnlineAlbum) {
  const body = JSON.stringify({ plantId, album });
  if (new TextEncoder().encode(body).length > onlineAlbumLimit) throw new OnlinePhotoError(413);
  return jsonRequest<{ photosAdded: number; notesAdded: number }>(client, '/api/beta/backup', { method: 'POST', body });
}
