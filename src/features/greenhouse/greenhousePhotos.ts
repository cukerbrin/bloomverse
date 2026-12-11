import { photoLimits } from './greenhousePhotoLimits';
import { processGreenhousePhoto } from './greenhousePhotoProcessing';
import type { GreenhousePlant } from './greenhousePlants';

export { photoLimits } from './greenhousePhotoLimits';

export type GreenhousePhoto = { id: string; date: string; caption: string; jpeg: string; width: number; height: number };
export type PhotoMetadata = Pick<GreenhousePhoto, 'date' | 'caption'>;
export type PhotoDraft = Omit<GreenhousePhoto, 'id'>;
export type PhotoSaveResult = 'saved' | 'limit' | 'invalid' | 'unavailable' | 'conflict' | 'missing-plant';
export type PhotoEditResult = PhotoSaveResult | 'missing-photo';
export type PhotoUndoToken = {
  readonly plantId: string;
  readonly plantIdentity: Pick<GreenhousePlant, 'name' | 'species' | 'sprite'>;
  readonly photo: GreenhousePhoto;
  readonly index: number;
  readonly previousId: string | undefined;
  readonly nextId: string | undefined;
};
export type PhotoRemovalResult = { status: 'deleted'; undo: PhotoUndoToken } | { status: Exclude<PhotoEditResult, 'saved'> };

const jpegPrefix = 'data:image/jpeg;base64,';

function photoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function jpegFrame(dataUrl: unknown) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(jpegPrefix) || dataUrl.length > jpegPrefix.length + 4 * Math.ceil(photoLimits.jpegBytes / 3)) return null;
  const encoded = dataUrl.slice(jpegPrefix.length);
  if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null;

  let data: string;
  try { data = atob(encoded); } catch { return null; }
  const byte = (offset: number) => data.charCodeAt(offset);
  const readWord = (offset: number) => byte(offset) * 256 + byte(offset + 1);
  if (data.length < 20 || data.length > photoLimits.jpegBytes || readWord(0) !== 0xffd8 || readWord(data.length - 2) !== 0xffd9) return null;

  let offset = 2;
  let frame: { height: number; width: number } | null = null;
  while (offset < data.length - 2) {
    if (byte(offset++) !== 0xff) return null;
    while (byte(offset) === 0xff) offset++;
    const marker = byte(offset++);
    const length = readWord(offset);
    const end = offset + length;
    if (!marker || !Number.isInteger(length) || length < 2 || end > data.length - 2) return null;
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (frame || length < 11 || byte(offset + 2) !== 8) return null;
      frame = { height: readWord(offset + 3), width: readWord(offset + 5) };
    }
    if (marker === 0xda) return length >= 8 && end < data.length - 2 ? frame : null;
    offset = end;
  }
  return null;
}

function photoFields(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === fields.length
    && fields.every((field) => Object.hasOwn(value, field));
}

function validPhotoCaption(value: unknown): value is string {
  return typeof value === 'string' && value.length <= photoLimits.captionLength && value.trim() === value;
}

export function validPhotoMetadata(value: unknown): value is PhotoMetadata {
  return photoFields(value, ['date', 'caption']) && photoDate(value.date) && validPhotoCaption(value.caption);
}

function validPhotoData(value: Record<string, unknown>) {
  if (!photoDate(value.date) || !validPhotoCaption(value.caption)
    || typeof value.width !== 'number' || !Number.isInteger(value.width) || value.width < 1 || value.width > photoLimits.maxDimension
    || typeof value.height !== 'number' || !Number.isInteger(value.height) || value.height < 1 || value.height > photoLimits.maxDimension) return false;
  const dimensions = jpegFrame(value.jpeg);
  return dimensions !== null && dimensions.width === value.width && dimensions.height === value.height;
}

const draftFields = ['date', 'caption', 'jpeg', 'width', 'height'] as const;
const photoFieldsWithId = [...draftFields, 'id'];

export function validPhotoDraft(value: unknown): value is PhotoDraft {
  return photoFields(value, draftFields) && validPhotoData(value);
}

function validPhotoId(value: unknown): value is string {
  return typeof value === 'string' && /^photo-(?:[1-9]|1[0-2]|[0-9a-f]{32})$/.test(value);
}

export function sameGreenhousePhoto(photo: GreenhousePhoto, expected: GreenhousePhoto) {
  return photo.id === expected.id && photo.date === expected.date && photo.caption === expected.caption
    && photo.jpeg === expected.jpeg && photo.width === expected.width && photo.height === expected.height;
}

export function photoCount(photos: Partial<Record<string, readonly GreenhousePhoto[]>>) {
  return Object.values(photos).reduce((total, entries) => total + (entries?.length ?? 0), 0);
}

export function validPhotoCollection(value: unknown, plantIds: ReadonlySet<string>) {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || Object.keys(value).length > plantIds.size) return false;
  const ids = new Set<string>();
  return Object.entries(value).every(([id, entries]) => plantIds.has(id) && Array.isArray(entries) && entries.length <= photoLimits.total
    && Array.from(entries).every((photo) => {
      if (!photoFields(photo, photoFieldsWithId) || !validPhotoId(photo.id)
        || ids.has(photo.id) || ids.size >= photoLimits.total || !validPhotoData(photo)) return false;
      ids.add(photo.id);
      return true;
    }));
}

export async function prepareGreenhousePhoto(file: File, date: string, caption: string) {
  if (!photoDate(date)) return { ok: false, error: 'invalid-date' } as const;
  const label = caption.trim();
  if (label.length > photoLimits.captionLength) return { ok: false, error: 'invalid-caption' } as const;
  const prepared = await processGreenhousePhoto(file);
  if (!prepared.ok) return prepared;
  const photo: PhotoDraft = { date, caption: label, ...prepared.image };
  return validPhotoDraft(photo) ? { ok: true, photo } as const : { ok: false, error: 'compression-failed' } as const;
}
