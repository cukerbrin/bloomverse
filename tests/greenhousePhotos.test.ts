import { describe, expect, it, vi } from 'vitest';
import { makeGreenhouseBackup, parseGreenhouseBackup, summarizeGreenhouseBackup } from '../src/features/greenhouse/greenhouseBackup';
import { photoLimits, validPhotoDraft, type PhotoDraft } from '../src/features/greenhouse/greenhousePhotos';
import { createGreenhouseStore } from '../src/features/greenhouse/greenhouseStorage';

// Two-by-two JPEG generated for validation tests, with no original photo or EXIF data.
const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8rZ55LmaSaaRpZZGLvI5JZmJySSepNFFFZ0/gXoZUv4cfRH//2Q==';
const draft: PhotoDraft = { date: '2028-02-29', caption: 'У окна', jpeg, width: 2, height: 2 };

function memoryStorage() {
  let raw: string | null = null;
  return { getItem: () => raw, setItem: vi.fn((_key: string, value: string) => { raw = value; }) };
}

describe('greenhouse photo history', () => {
  it('validates calendar dates, JPEG bytes and source dimensions', () => {
    expect(validPhotoDraft(draft)).toBe(true);
    expect(validPhotoDraft({ ...draft, date: '2026-02-29' })).toBe(false);
    expect(validPhotoDraft({ ...draft, width: 3 })).toBe(false);
    expect(validPhotoDraft({ ...draft, caption: 'я'.repeat(photoLimits.captionLength + 1) })).toBe(false);
    expect(validPhotoDraft({ ...draft, jpeg: jpeg.replace('image/jpeg', 'image/svg+xml') })).toBe(false);
    expect(validPhotoDraft({ ...draft, jpeg: jpeg.slice(0, -4) })).toBe(false);
    expect(validPhotoDraft({ ...draft, jpeg: `data:image/jpeg;base64,${'A'.repeat(photoLimits.jpegBytes * 2)}` })).toBe(false);

    const [prefix, data] = jpeg.split(',');
    const bytes = atob(data);
    const withExifHeader = `${prefix},${btoa(`${bytes.slice(0, 2)}\xff\xe1\x00\x04xx${bytes.slice(2)}`)}`;
    expect(validPhotoDraft({ ...draft, jpeg: withExifHeader })).toBe(false);
  });

  it('persists dated photos per plant and round-trips their data through a backup', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    expect(store.savePhoto('fred', draft)).toBe('saved');
    expect(store.savePhoto('bella', { ...draft, date: '2028-03-01', caption: '' })).toBe('saved');
    const reloaded = createGreenhouseStore(() => storage).getSnapshot().data;
    expect(reloaded.photos).toEqual(store.getSnapshot().data.photos);
    expect(reloaded.photos).toEqual({ fred: [{ ...draft, id: expect.stringMatching(/^photo-[0-9a-f]{32}$/) }], bella: [{ ...draft, date: '2028-03-01', caption: '', id: expect.stringMatching(/^photo-[0-9a-f]{32}$/) }] });
    const file = makeGreenhouseBackup(reloaded);
    if (!file.ok) throw new Error(file.error);
    const parsed = parseGreenhouseBackup(file.text);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.backup.snapshot).toEqual(reloaded);
    expect(summarizeGreenhouseBackup(parsed.backup.snapshot).photos).toBe(2);

    const tampered = JSON.parse(file.text);
    tampered.snapshot.photos.bella[0].width = 15;
    expect(parseGreenhouseBackup(JSON.stringify(tampered))).toEqual({ ok: false, error: 'invalid-snapshot' });
  });

  it('does not write or claim a photo if storage fails', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    store.update((current) => ({ ...current, readMail: [0] }));
    const oldRaw = storage.getItem();
    const oldView = store.getSnapshot();
    storage.setItem.mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError'); });

    expect(store.savePhoto('fred', draft)).toBe('unavailable');
    expect(store.getSnapshot()).toBe(oldView);
    expect(storage.getItem()).toBe(oldRaw);
  });

  it('preserves all 12 photos and rejects invalid destinations and further uploads', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    expect(store.savePhoto('missing', draft)).toBe('missing-plant');
    expect(store.savePhoto('fred', { ...draft, date: '2028-19-09' })).toBe('invalid');
    expect(storage.setItem).not.toHaveBeenCalled();
    for (let i = 0; i < photoLimits.total; i++) expect(store.savePhoto('fred', draft)).toBe('saved');
    expect(store.savePhoto('bella', draft)).toBe('limit');
    expect(store.getSnapshot().data.photos.fred).toHaveLength(photoLimits.total);
    expect(storage.setItem).toHaveBeenCalledTimes(photoLimits.total);
  });

  it('edits only the caption and date, validates them and keeps legacy photo IDs', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const older = { ...draft, id: 'photo-7' };
    const other = { ...draft, id: 'photo-12' };
    const initial = { ...store.getSnapshot().data, readMail: [0], photos: { fred: [older], bella: [other] } };
    expect(store.restore(initial, store.captureRestoreCheckpoint())).toBe('restored');

    expect(store.updatePhotoMetadata('fred', older, { date: '2028-02-30', caption: 'Новая подпись' })).toBe('invalid');
    expect(store.updatePhotoMetadata('fred', older, { date: '2028-03-01', caption: 'я'.repeat(photoLimits.captionLength + 1) })).toBe('invalid');
    expect(store.updatePhotoMetadata('fred', older, { date: older.date, caption: older.caption })).toBe('saved');
    expect(storage.setItem).toHaveBeenCalledTimes(1);

    const revised = { date: '2028-03-01', caption: '' };
    expect(store.updatePhotoMetadata('fred', older, revised)).toBe('saved');
    expect(createGreenhouseStore(() => storage).getSnapshot().data).toEqual({ ...initial, photos: { fred: [{ ...older, ...revised }], bella: [other] } });
  });

  it('preserves another tab’s edit if an outdated photo is saved or deleted', () => {
    const storage = memoryStorage();
    const first = createGreenhouseStore(() => storage);
    expect(first.savePhoto('fred', draft)).toBe('saved');
    const before = first.getSnapshot().data.photos.fred![0];
    const second = createGreenhouseStore(() => storage);

    expect(second.updatePhotoMetadata('fred', before, { date: before.date, caption: 'Правка в другой вкладке' })).toBe('saved');
    expect(first.updatePhotoMetadata('fred', before, { date: before.date, caption: 'Устаревшая правка' })).toBe('conflict');
    expect(first.deletePhoto('fred', before)).toEqual({ status: 'conflict' });
    expect(first.getSnapshot().data.photos.fred?.[0]?.caption).toBe('Правка в другой вкладке');
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it('undo reinserts just the deleted photo without reverting later edits or attachments', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    store.savePhoto('fred', { ...draft, caption: 'Первый' });
    store.savePhoto('fred', { ...draft, caption: 'Второй' });
    store.savePhoto('fred', { ...draft, caption: 'Третий' });
    const [first, second, third] = store.getSnapshot().data.photos.fred!;
    const deleted = store.deletePhoto('fred', second);
    if (deleted.status !== 'deleted') throw new Error(deleted.status);
    const parallel = createGreenhouseStore(() => storage);
    expect(parallel.getSnapshot().data.photos.fred).toEqual([first, third]);
    expect(parallel.undoPhotoDeletion(deleted.undo)).toBe('conflict');
    expect(parallel.updatePhotoMetadata('fred', third, { date: third.date, caption: 'Новая подпись третьего' })).toBe('saved');
    expect(parallel.savePhoto('fred', { ...draft, caption: 'Четвёртый' })).toBe('saved');
    parallel.update((current) => ({ ...current, giftOpened: true }));
    const fourth = parallel.getSnapshot().data.photos.fred![2];
    expect(fourth.id).not.toBe(second.id);

    expect(store.undoPhotoDeletion(deleted.undo)).toBe('saved');
    expect(store.undoPhotoDeletion(deleted.undo)).toBe('conflict');
    expect(createGreenhouseStore(() => storage).getSnapshot().data).toMatchObject({ giftOpened: true, photos: { fred: [first, second, { ...third, caption: 'Новая подпись третьего' }, fourth] } });
  });

  it('leaves photo edits, deletions and undo retryable after write failure', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    store.savePhoto('fred', draft);
    const photo = store.getSnapshot().data.photos.fred![0];
    const saved = store.getSnapshot();
    const savedRaw = storage.getItem();
    const failWrite = () => storage.setItem.mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError'); });
    failWrite();
    expect(store.updatePhotoMetadata('fred', photo, { date: draft.date, caption: 'Новое описание' })).toBe('unavailable');
    failWrite();
    expect(store.deletePhoto('fred', photo)).toEqual({ status: 'unavailable' });
    expect(store.getSnapshot()).toBe(saved);
    expect(storage.getItem()).toBe(savedRaw);

    const deleted = store.deletePhoto('fred', photo);
    if (deleted.status !== 'deleted') throw new Error(deleted.status);
    const removed = store.getSnapshot();
    failWrite();
    expect(store.undoPhotoDeletion(deleted.undo)).toBe('unavailable');
    expect(store.getSnapshot()).toBe(removed);
    expect(store.undoPhotoDeletion(deleted.undo)).toBe('saved');
    expect(store.getSnapshot().data.photos.fred).toEqual([photo]);
  });

  it('undo respects the shared photo cap and never replaces a newer photo', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    for (let index = 0; index < photoLimits.total; index++) expect(store.savePhoto('fred', draft)).toBe('saved');
    const photo = store.getSnapshot().data.photos.fred![0];
    const deleted = store.deletePhoto('fred', photo);
    if (deleted.status !== 'deleted') throw new Error(deleted.status);
    expect(store.savePhoto('bella', draft)).toBe('saved');
    const full = store.getSnapshot();
    expect(store.undoPhotoDeletion(deleted.undo)).toBe('limit');
    expect(store.getSnapshot()).toBe(full);

    const replacement = full.data.photos.bella![0];
    expect(store.deletePhoto('bella', replacement).status).toBe('deleted');
    expect(store.undoPhotoDeletion(deleted.undo)).toBe('saved');
    expect(store.getSnapshot().data.photos.fred?.[0]).toEqual(photo);
  });
});
