import { describe, expect, it, vi } from 'vitest';
import { GREENHOUSE_BACKUP_FORMAT, makeGreenhouseBackup, MAX_GREENHOUSE_BACKUP_BYTES, parseGreenhouseBackup, summarizeGreenhouseBackup } from '../src/features/greenhouse/greenhouseBackup';
import { addedPlantId, createGreenhouseStore, GREENHOUSE_STORAGE_KEY, type GreenhouseSnapshot } from '../src/features/greenhouse/greenhouseStorage';

function memoryStorage(initial: string | null = null) {
  let raw = initial;
  return {
    getItem: () => raw,
    setItem: vi.fn((_key: string, value: string) => { raw = value; }),
  };
}

const exportedAt = '2026-11-28T16:04:58.107Z';

function exampleSnapshot(): GreenhouseSnapshot {
  const initial = createGreenhouseStore(() => memoryStorage()).getSnapshot().data;
  const id = addedPlantId(0);
  return {
    ...initial,
    addedPlants: [{ id, name: 'Рябинка 🌿', species: 'Другое', sprite: 'monti' }],
    favorites: [id, 'bella'],
    growthNotes: { [id]: [{ id: 1, kind: 'leaf', text: 'Развернулся первый лист.', createdAt: Date.parse(exportedAt) }] },
    readMail: [1], giftOpened: true, badges: { monti: 'star', [id]: 'moon' }, soil: { [id]: 'damp' },
    feed: { liked: ['bella'], favorites: ['monti'], comments: { bella: [], monti: [{ author: 'Рябинка 🌿', text: 'Заглянула в гости.' }], spike: [] } },
    contest: { entry: { plantId: id, caption: 'Мой уголок' }, vote: 'jungle' },
  };
}

describe('greenhouse backup files', () => {
  it('round-trips every persistent field and preserves the ID of an added plant', () => {
    const source = exampleSnapshot();
    const file = makeGreenhouseBackup(source, exportedAt);
    if (!file.ok) throw new Error(file.error);
    const parsed = parseGreenhouseBackup(file.text);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.backup).toEqual({ format: GREENHOUSE_BACKUP_FORMAT, version: 3, exportedAt, snapshot: source });
    expect(summarizeGreenhouseBackup(parsed.backup.snapshot)).toEqual({ plants: 5, addedPlants: 1, notes: 1, comments: 1, photos: 0, subscriptions: 0, messages: 0 });

    const storage = memoryStorage();
    const destination = createGreenhouseStore(() => storage);
    const checkpoint = destination.captureRestoreCheckpoint();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(destination.restore(parsed.backup.snapshot, checkpoint)).toBe('restored');
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(createGreenhouseStore(() => storage).getSnapshot()).toEqual({ data: source, status: 'saved' });
  });

  it('rejects wrong formats, versions, metadata and invalid snapshot references', () => {
    const header = { format: GREENHOUSE_BACKUP_FORMAT, version: 3, exportedAt };
    const snapshot = exampleSnapshot();
    const parse = (fields: Record<string, unknown>) => parseGreenhouseBackup(JSON.stringify({ ...header, snapshot, ...fields }));

    expect(parseGreenhouseBackup('{unfinished')).toEqual({ ok: false, error: 'malformed' });
    expect(parseGreenhouseBackup(JSON.stringify(snapshot))).toEqual({ ok: false, error: 'wrong-format' });
    expect(parse({ format: 'foreign' })).toEqual({ ok: false, error: 'wrong-format' });
    expect(parse({ version: 4 })).toEqual({ ok: false, error: 'unsupported' });
    expect(parse({ exportedAt: '2026-02-30T16:04:58.107Z' })).toEqual({ ok: false, error: 'malformed' });
    expect(parse({ unexpected: 'extra metadata' })).toEqual({ ok: false, error: 'malformed' });
    expect(parse({ snapshot: { ...snapshot, favorites: ['unknown'] } })).toEqual({ ok: false, error: 'invalid-snapshot' });
    expect(parse({ snapshot: { ...snapshot, version: 1 } })).toEqual({ ok: false, error: 'invalid-snapshot' });
  });

  it.each([1, 2])('loads and restores v%s without dropping old garden fields', (version) => {
    const source = exampleSnapshot();
    const { bella, monti } = source.feed.comments;
    const raw = JSON.stringify({ ...source, version, photos: version === 1 ? undefined : source.photos, social: undefined, feed: { ...source.feed, comments: { bella, monti } } });
    const legacy = memoryStorage(raw);
    const migrated = createGreenhouseStore(() => legacy);
    expect(migrated.getSnapshot()).toEqual({ status: 'saved', data: source });
    expect(legacy.getItem()).toBe(raw);
    expect(legacy.setItem).not.toHaveBeenCalled();

    const parsed = parseGreenhouseBackup(JSON.stringify({ format: GREENHOUSE_BACKUP_FORMAT, version, exportedAt, snapshot: JSON.parse(raw) }));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.backup.version).toBe(version);
    const target = createGreenhouseStore(() => legacy);
    expect(target.restore(parsed.backup.snapshot, target.captureRestoreCheckpoint())).toBe('restored');
    expect(target.getSnapshot().data).toEqual(source);
    expect(JSON.parse(legacy.getItem()!).version).toBe(3);
  });

  it('checks the UTF-8 byte limit rather than counting Unicode as single bytes', () => {
    const oversized = 'Я'.repeat(Math.floor(MAX_GREENHOUSE_BACKUP_BYTES / 2) + 1);
    expect(parseGreenhouseBackup(oversized)).toEqual({ ok: false, error: 'too-large' });
  });

  it('replaces a local draft and corrupted bytes only after a successful restore', () => {
    const corrupt = '{unfinished';
    const storage = memoryStorage(corrupt);
    const store = createGreenhouseStore(() => storage);
    store.update((current) => ({ ...current, soil: { fred: 'dry' } }));
    expect(store.getSnapshot().status).toBe('invalid');
    const snapshot = exampleSnapshot();
    const checkpoint = store.captureRestoreCheckpoint();
    expect(storage.getItem()).toBe(corrupt);
    expect(store.restore(snapshot, checkpoint)).toBe('restored');
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toEqual({ data: snapshot, status: 'saved' });
  });

  it('keeps prior saved and in-memory data if the browser rejects the replacement', () => {
    const storage = memoryStorage(JSON.stringify(exampleSnapshot()));
    const store = createGreenhouseStore(() => storage);
    const previous = store.getSnapshot();
    const raw = storage.getItem();
    const listener = vi.fn();
    store.subscribe(listener);
    const checkpoint = store.captureRestoreCheckpoint();
    storage.setItem.mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError'); });

    expect(store.restore({ ...previous.data, readMail: [0] }, checkpoint)).toBe('unavailable');
    expect(store.getSnapshot()).toBe(previous);
    expect(storage.getItem()).toBe(raw);
    expect(listener).not.toHaveBeenCalled();
  });

  it('revalidates on confirmation and rejects an invalid snapshot without a write', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const previous = store.getSnapshot();
    const checkpoint = store.captureRestoreCheckpoint();

    expect(store.restore({ ...previous.data, badges: { fred: 'moon' } }, checkpoint)).toBe('invalid');
    expect(store.getSnapshot()).toBe(previous);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('rejects a preview prepared before a current-tab edit', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const checkpoint = store.captureRestoreCheckpoint();
    store.update((current) => ({ ...current, readMail: [0] }));
    const current = store.getSnapshot();

    expect(store.restore(exampleSnapshot(), checkpoint)).toBe('conflict');
    expect(store.getSnapshot()).toBe(current);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });

  it('rejects a stale preview when another tab has changed storage but the event is pending', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const checkpoint = store.captureRestoreCheckpoint();
    const external = JSON.stringify({ ...store.getSnapshot().data, readMail: [0] });
    storage.setItem(GREENHOUSE_STORAGE_KEY, external);

    expect(store.restore(exampleSnapshot(), checkpoint)).toBe('conflict');
    expect(storage.getItem()).toBe(external);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });
});
