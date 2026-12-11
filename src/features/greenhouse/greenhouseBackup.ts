import { greenhousePlants } from './greenhousePlants';
import { GREENHOUSE_SNAPSHOT_VERSION, isSnapshotVersion, normalizeGreenhouseSnapshot, serializeGreenhouseSnapshot, type GreenhouseSnapshot, type SnapshotVersion } from './greenhouseStorage';
import { photoCount } from './greenhousePhotos';

export const GREENHOUSE_BACKUP_FORMAT = 'bloomverse.greenhouse.backup';
export const MAX_GREENHOUSE_BACKUP_BYTES = 9_100_000;

export type BackupError = 'too-large' | 'malformed' | 'wrong-format' | 'unsupported' | 'invalid-snapshot';
export type GreenhouseBackup = {
  format: typeof GREENHOUSE_BACKUP_FORMAT;
  version: SnapshotVersion;
  exportedAt: string;
  snapshot: GreenhouseSnapshot;
};

type BackupFailure = { ok: false; error: BackupError };

function backupFits(text: string) {
  return text.length <= MAX_GREENHOUSE_BACKUP_BYTES && new TextEncoder().encode(text).byteLength <= MAX_GREENHOUSE_BACKUP_BYTES;
}

function isoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

export function makeGreenhouseBackup(snapshot: GreenhouseSnapshot, exportedAt = new Date().toISOString()): { ok: true; text: string } | BackupFailure {
  if (serializeGreenhouseSnapshot(snapshot) === null) return { ok: false, error: 'invalid-snapshot' };
  if (!isoDate(exportedAt)) return { ok: false, error: 'malformed' };
  const backup: GreenhouseBackup = { format: GREENHOUSE_BACKUP_FORMAT, version: GREENHOUSE_SNAPSHOT_VERSION, exportedAt, snapshot };
  const text = JSON.stringify(backup);
  return backupFits(text) ? { ok: true, text } : { ok: false, error: 'too-large' };
}

export function parseGreenhouseBackup(text: string): { ok: true; backup: GreenhouseBackup } | BackupFailure {
  if (!backupFits(text)) return { ok: false, error: 'too-large' };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'malformed' };
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'wrong-format' };
  const { format, version, exportedAt, snapshot } = value as Record<string, unknown>;
  if (format !== GREENHOUSE_BACKUP_FORMAT) return { ok: false, error: 'wrong-format' };
  if (!isSnapshotVersion(version)) return { ok: false, error: Number.isInteger(version) ? 'unsupported' : 'malformed' };
  if (Object.keys(value).length !== 4 || !isoDate(exportedAt)) return { ok: false, error: 'malformed' };
  const data = normalizeGreenhouseSnapshot(snapshot, version);
  if (!data || serializeGreenhouseSnapshot(data) === null) return { ok: false, error: 'invalid-snapshot' };
  return { ok: true, backup: { format, version, exportedAt, snapshot: data } };
}

export function summarizeGreenhouseBackup(snapshot: GreenhouseSnapshot) {
  return {
    plants: greenhousePlants.length + snapshot.addedPlants.length,
    addedPlants: snapshot.addedPlants.length,
    notes: Object.values(snapshot.growthNotes).reduce((count, notes) => count + (notes?.length ?? 0), 0),
    comments: Object.values(snapshot.feed.comments).reduce((count, comments) => count + comments.length, 0),
    photos: photoCount(snapshot.photos),
    subscriptions: Object.values(snapshot.social.following).reduce((count, peers) => count + (peers?.length ?? 0), 0),
    messages: Object.values(snapshot.social.threads).reduce((count, thread) => count + (thread?.length ?? 0), 0),
  };
}
