import { useSyncExternalStore } from 'react';
import { makeGreenhouseBackup, parseGreenhouseBackup, type BackupError, type GreenhouseBackup } from './greenhouseBackup';
import { createGreenhouseStore, GREENHOUSE_STORAGE_KEY, type RestoreCheckpoint } from './greenhouseStorage';

const store = createGreenhouseStore(() => window.localStorage);

window.addEventListener('storage', (event) => {
  if (event.key === GREENHOUSE_STORAGE_KEY || event.key === null) store.refresh();
});

export const updateGreenhouseStorage = store.update;
export const renameGreenhousePlant = store.renamePlant;
export const saveGreenhousePhoto = store.savePhoto;
export const updateGreenhousePhotoMetadata = store.updatePhotoMetadata;
export const deleteGreenhousePhoto = store.deletePhoto;
export const undoGreenhousePhotoDeletion = store.undoPhotoDeletion;
export const setGreenhouseFollowing = store.setFollowing;
export const setGreenhouseBlocked = store.setBlocked;
export const sendGreenhouseMessage = store.sendMessage;
export const deleteGreenhouseMessage = store.deleteMessage;
export const addGreenhouseFeedComment = store.addFeedComment;

export type GreenhouseRestorePreview = { readonly backup: GreenhouseBackup; readonly checkpoint: RestoreCheckpoint };

export function exportGreenhouseBackup() {
  store.refresh();
  return makeGreenhouseBackup(store.getSnapshot().data);
}

export function prepareGreenhouseRestore(text: string): { ok: true; preview: GreenhouseRestorePreview } | { ok: false; error: BackupError } {
  const parsed = parseGreenhouseBackup(text);
  if (!parsed.ok) return parsed;
  return { ok: true, preview: { backup: parsed.backup, checkpoint: store.captureRestoreCheckpoint() } };
}

export function restoreGreenhouseBackup(preview: GreenhouseRestorePreview) {
  return store.restore(preview.backup.snapshot, preview.checkpoint);
}

export function useGreenhouseStorage() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
