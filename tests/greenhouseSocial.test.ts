import { describe, expect, it, vi } from 'vitest';
import { GREENHOUSE_BACKUP_FORMAT, makeGreenhouseBackup, parseGreenhouseBackup, summarizeGreenhouseBackup } from '../src/features/greenhouse/greenhouseBackup';
import { createGreenhouseStore, addedPlantId, greenhouseLimits, GREENHOUSE_SNAPSHOT_VERSION } from '../src/features/greenhouse/greenhouseStorage';
import { socialLimits, socialThreadKey, type GreenhousePeerId } from '../src/features/greenhouse/greenhouseSocial';

function memoryStorage() {
  let raw: string | null = null;
  return { getItem: () => raw, setItem: vi.fn((_key: string, value: string) => { raw = value; }) };
}

describe('local greenhouse social actions', () => {
  it('keeps each plant’s subscriptions and authored messages separate across reloads', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const id = addedPlantId(0);
    store.update((data) => ({ ...data, addedPlants: [{ id, name: 'Мирт', species: 'Другое', sprite: 'monti' }] }));
    expect(store.setFollowing(id, 'bella', true)).toBe('saved');
    expect(store.setFollowing(id, 'bella', true)).toBe('saved');
    expect(store.setFollowing('fred', 'fred', true)).toBe('invalid');
    expect(store.setFollowing('missing', 'bella', true)).toBe('invalid');
    expect(store.setFollowing('fred', 'missing' as GreenhousePeerId, true)).toBe('invalid');
    expect(store.setFollowing('fred', 'monti', true)).toBe('saved');
    expect(store.sendMessage(id, 'bella', '  Какой красивый лист!  ')).toBe('saved');
    expect(store.sendMessage('fred', 'bella', 'Солнечного дня.')).toBe('saved');

    const reloaded = createGreenhouseStore(() => storage).getSnapshot().data;
    expect(reloaded.social.following).toEqual({ [id]: ['bella'], fred: ['monti'] });
    const customThread = reloaded.social.threads[socialThreadKey(id, 'bella')];
    expect(customThread).toEqual([{ id: expect.stringMatching(/^message-[0-9a-f]{32}$/), text: 'Какой красивый лист!', createdAt: expect.any(Number) }]);
    expect(reloaded.social.threads['fred:bella']).toEqual([{ id: expect.any(String), text: 'Солнечного дня.', createdAt: expect.any(Number) }]);
    expect(Object.keys(reloaded.social.threads)).toEqual([`${id}:bella`, 'fred:bella']);
    expect(store.deleteMessage('fred', 'bella', customThread![0].id)).toBe('invalid');
    expect(store.deleteMessage(id, 'monti', customThread![0].id)).toBe('invalid');
    expect(store.deleteMessage(id, 'bella', customThread![0].id)).toBe('saved');
    expect(store.getSnapshot().data.social.threads['fred:bella']).toEqual(reloaded.social.threads['fred:bella']);
  });

  it('persists conversations with new fixtures using an existing custom plant ID', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    expect(addedPlantId(0)).toBe('plant-5');
    store.update((data) => ({ ...data, addedPlants: [{ id: 'plant-5', name: 'Мирт', species: 'Другое', sprite: 'monti' }] }));

    expect(store.setFollowing('plant-5', 'lily', true)).toBe('saved');
    expect(store.sendMessage('plant-5', 'lily', 'Добро пожаловать в сад!')).toBe('saved');
    expect(store.setBlocked('lily', 'curly', true)).toBe('saved');

    const reloaded = createGreenhouseStore(() => storage).getSnapshot().data;
    expect(reloaded.social.following['plant-5']).toEqual(['lily']);
    expect(reloaded.social.threads['plant-5:lily']).toEqual([expect.objectContaining({ text: 'Добро пожаловать в сад!' })]);
    expect(reloaded.social.blocked.lily).toEqual(['curly']);
  });

  it('removes a subscription on block and prevents stale-tab messages and comments', () => {
    const storage = memoryStorage();
    const first = createGreenhouseStore(() => storage);
    const second = createGreenhouseStore(() => storage);
    expect(first.setFollowing('fred', 'bella', true)).toBe('saved');
    expect(first.sendMessage('fred', 'bella', 'До блокировки.')).toBe('saved');
    expect(first.setBlocked('fred', 'fred', true)).toBe('invalid');
    expect(first.setBlocked('fred', 'bella', true)).toBe('saved');
    expect(second.sendMessage('fred', 'bella', 'После блокировки.')).toBe('invalid');
    expect(second.addFeedComment('fred', 'bella', 'После блокировки.')).toBe('invalid');
    expect(second.setFollowing('fred', 'bella', true)).toBe('invalid');
    expect(second.sendMessage('monti', 'bella', 'Привет из сада!')).toBe('saved');
    expect(second.getSnapshot().data.social).toMatchObject({ following: { fred: [] }, blocked: { fred: ['bella'] }, threads: { 'fred:bella': [{ text: 'До блокировки.' }] } });

    expect(second.setBlocked('fred', 'bella', false)).toBe('saved');
    expect(second.getSnapshot().data.social.following.fred).toEqual([]);
    expect(second.addFeedComment('fred', 'bella', '  Добрый день.  ')).toBe('saved');
    expect(second.getSnapshot().data.feed.comments.bella).toEqual([{ author: 'Фред', text: 'Добрый день.' }]);
  });

  it('caps drafts per thread and comments per publication while preserving other threads', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    expect(store.sendMessage('fred', 'bella', '  ')).toBe('invalid');
    expect(store.sendMessage('fred', 'bella', 'я'.repeat(socialLimits.messageLength + 1))).toBe('invalid');
    for (let index = 0; index < socialLimits.messagesPerThread; index++) expect(store.sendMessage('fred', 'bella', 'я'.repeat(socialLimits.messageLength))).toBe('saved');
    expect(store.sendMessage('fred', 'bella', 'Сверх лимита.')).toBe('limit');
    expect(store.sendMessage('fred', 'spike', 'Отдельный диалог.')).toBe('saved');
    expect(store.addFeedComment('fred', 'spike', 'я'.repeat(301))).toBe('invalid');
    for (let index = 0; index < greenhouseLimits.commentsPerPost; index++) expect(store.addFeedComment('fred', 'spike', 'Пример.')).toBe('saved');
    expect(store.addFeedComment('monti', 'spike', 'Сверх лимита.')).toBe('limit');
    expect(store.getSnapshot().data.social.threads['fred:bella']).toHaveLength(socialLimits.messagesPerThread);
    expect(store.getSnapshot().data.feed.comments.spike).toHaveLength(greenhouseLimits.commentsPerPost);
  });

  it('leaves previously confirmed data intact when a social write fails', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    expect(store.setFollowing('fred', 'bella', true)).toBe('saved');
    const previousView = store.getSnapshot();
    const previousRaw = storage.getItem();
    const failNextWrite = () => storage.setItem.mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError'); });
    failNextWrite();
    expect(store.sendMessage('fred', 'bella', 'Не сохранится.')).toBe('unavailable');
    failNextWrite();
    expect(store.addFeedComment('fred', 'spike', 'Не сохранится.')).toBe('unavailable');
    failNextWrite();
    expect(store.setBlocked('fred', 'bella', true)).toBe('unavailable');
    expect(store.getSnapshot()).toBe(previousView);
    expect(storage.getItem()).toBe(previousRaw);
  });

  it('rejects stale drafts if another tab restores a different actor at the same plant ID', () => {
    const storage = memoryStorage();
    const first = createGreenhouseStore(() => storage);
    const oldActor = { id: addedPlantId(0), name: 'Мирт', species: 'Другое', sprite: 'monti' } as const;
    first.update((data) => ({ ...data, addedPlants: [oldActor] }));
    const second = createGreenhouseStore(() => storage);
    const replacement = { ...oldActor, name: 'Мята', sprite: 'fred' } as const;
    expect(second.restore({ ...second.getSnapshot().data, addedPlants: [replacement] }, second.captureRestoreCheckpoint())).toBe('restored');
    const restoredRaw = storage.getItem();

    expect(first.sendMessage(oldActor.id, 'bella', 'Черновик Мирта.', oldActor)).toBe('conflict');
    expect(first.addFeedComment(oldActor.id, 'bella', 'Черновик Мирта.', oldActor)).toBe('conflict');
    expect(storage.getItem()).toBe(restoredRaw);
    expect(first.getSnapshot().data.social.threads).toEqual({});
    expect(first.getSnapshot().data.feed.comments.bella).toEqual([]);
    expect(first.addFeedComment(replacement.id, 'bella', 'Привет от Мяты.', replacement)).toBe('saved');
    expect(first.getSnapshot().data.feed.comments.bella).toEqual([{ author: 'Мята', text: 'Привет от Мяты.' }]);
  });

  it('includes social data in backups and rejects malformed actor or peer state', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    expect(store.setFollowing('fred', 'bella', true)).toBe('saved');
    expect(store.setBlocked('fred', 'monti', true)).toBe('saved');
    expect(store.sendMessage('fred', 'spike', 'Моя запись.')).toBe('saved');
    expect(store.addFeedComment('fred', 'spike', 'Вот новый лист.')).toBe('saved');
    const snapshot = store.getSnapshot().data;
    const file = makeGreenhouseBackup(snapshot);
    if (!file.ok) throw new Error(file.error);
    const parsed = parseGreenhouseBackup(file.text);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.backup.snapshot).toEqual(snapshot);
    expect(summarizeGreenhouseBackup(parsed.backup.snapshot)).toMatchObject({ subscriptions: 1, messages: 1, comments: 1 });

    const target = createGreenhouseStore(() => memoryStorage());
    expect(target.restore(parsed.backup.snapshot, target.captureRestoreCheckpoint())).toBe('restored');
    expect(target.getSnapshot().data.social).toEqual(snapshot.social);

    const header = { format: GREENHOUSE_BACKUP_FORMAT, version: GREENHOUSE_SNAPSHOT_VERSION, exportedAt: '2026-11-28T16:04:58.107Z' };
    for (const social of [
      { ...snapshot.social, following: { fred: ['fred'] } },
      { ...snapshot.social, following: { fred: ['monti'] } },
      { ...snapshot.social, blocked: { unknown: ['bella'] } },
      { ...snapshot.social, threads: { 'fred:spike:extra': snapshot.social.threads['fred:spike'] } },
      { ...snapshot.social, threads: { 'fred:spike': [{ ...snapshot.social.threads['fred:spike']?.[0], delivered: true }] } },
    ]) expect(parseGreenhouseBackup(JSON.stringify({ ...header, snapshot: { ...snapshot, social } }))).toEqual({ ok: false, error: 'invalid-snapshot' });
  });
});
