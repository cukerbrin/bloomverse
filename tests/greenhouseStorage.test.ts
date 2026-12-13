import { describe, expect, it } from 'vitest';
import { addedPlantId, createGreenhouseStore, GREENHOUSE_STORAGE_KEY, greenhouseLimits, greenhouseStarterPlants } from '../src/features/greenhouse/greenhouseStorage';

function memoryStorage(initial: string | null = null) {
  let raw = initial;
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => { raw = value; },
  };
}

describe('greenhouse local storage', () => {
  it('round-trips an added plant and every persisted game area', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const id = addedPlantId(0);
    expect(store.getSnapshot().status).toBe('ready');

    store.update((current) => ({
      ...current,
      addedPlants: [{ id, name: 'Мирт', species: 'Другое', sprite: 'monti' }],
      favorites: ['fred', id],
      growthNotes: { [id]: [{ id: 1, kind: 'leaf', text: 'Появился новый лист.', createdAt: 1_800_000_000_000 }] },
      readMail: [0], giftOpened: true, badges: { [id]: 'moon' }, soil: { [id]: 'damp' },
      feed: { liked: ['bella'], favorites: ['monti'], comments: { bella: [{ author: 'Мирт', text: 'Как уютно!' }], monti: [], spike: [] } },
      contest: { entry: { plantId: id, caption: 'Мой подоконник' }, vote: 'jungle' },
    }));

    expect(store.getSnapshot().status).toBe('saved');
    expect(createGreenhouseStore(() => storage).getSnapshot()).toEqual(store.getSnapshot());
  });

  it.each([
    ['{truncated', 'invalid'],
    ['{"version":1,"readMail":[0]}', 'invalid'],
    ['{"version":99,"futureData":{"preserve":true}}', 'unsupported'],
  ])('leaves unreadable existing data intact (%s)', (raw, status) => {
    const storage = memoryStorage(raw);
    const store = createGreenhouseStore(() => storage);
    store.update((current) => ({ ...current, readMail: [0] }));

    expect(store.getSnapshot()).toMatchObject({ status, data: { readMail: [0] } });
    expect(storage.getItem()).toBe(raw);
  });

  it('renames a starter and an added plant without changing links, progress, or other names', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const custom = { id: 'plant-5', name: 'Герань на окне', species: 'Герань', sprite: 'gera' } as const;
    store.update((snapshot) => ({
      ...snapshot,
      addedPlants: [custom],
      favorites: ['fred', 'plant-5'],
      badges: { fred: 'star' },
      soil: { fred: 'dry', 'plant-5': 'damp' },
      growthNotes: { fred: [{ id: 1, kind: 'leaf', text: 'Первый лист', createdAt: 1_800_000_000_000 }] },
    }));
    expect(store.setFollowing('fred', 'gera', true)).toBe('saved');
    const initial = store.getSnapshot().data;
    const starter = greenhouseStarterPlants(initial)[0];

    expect(store.renamePlant(starter, '   Федя   ')).toBe('saved');
    expect(store.renamePlant(custom, 'Листик')).toBe('saved');
    expect(store.renamePlant(starter, 'Опоздал')).toBe('conflict');
    expect(store.renamePlant(custom, '   ')).toBe('invalid');

    const restored = createGreenhouseStore(() => storage).getSnapshot().data;
    expect(restored).toEqual({ ...initial, starterNames: { fred: 'Федя' }, addedPlants: [{ ...custom, name: 'Листик' }] });
    expect(greenhouseStarterPlants(restored)).toHaveLength(11);
    expect(greenhouseStarterPlants(restored)[0]).toEqual({ ...starter, name: 'Федя' });
    expect(greenhouseStarterPlants(restored).find(({ id }) => id === 'gera')?.name).toBe('Гера');
  });

  it('keeps the last saved version when writing fails and preserves the new session state', () => {
    const storage = memoryStorage();
    const original = createGreenhouseStore(() => storage);
    original.update((current) => ({ ...current, readMail: [0] }));
    const written = storage.getItem();
    const failing = createGreenhouseStore(() => ({ ...storage, setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); } }));

    failing.update((current) => ({ ...current, giftOpened: true }));

    expect(failing.getSnapshot()).toMatchObject({ status: 'unavailable', data: { readMail: [0], giftOpened: true } });
    expect(storage.getItem()).toBe(written);
  });

  it('supports session data when browser storage is denied', () => {
    const store = createGreenhouseStore(() => { throw new DOMException('Blocked', 'SecurityError'); });
    store.update((current) => ({ ...current, soil: { fred: 'dry' } }));

    expect(store.getSnapshot()).toMatchObject({ status: 'unavailable', data: { soil: { fred: 'dry' } } });
  });

  it('rejects an outbound snapshot over the collection limit before it touches storage', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    store.update((current) => ({ ...current, readMail: [0] }));
    const previous = storage.getItem();

    store.update((current) => ({ ...current, addedPlants: Array.from({ length: greenhouseLimits.addedPlants + 1 }, (_, index) => ({
      id: addedPlantId(index), name: 'Росток', species: 'Фикус', sprite: 'fred',
    })) }));

    expect(store.getSnapshot().status).toBe('unavailable');
    expect(store.getSnapshot().data.addedPlants).toHaveLength(greenhouseLimits.addedPlants + 1);
    expect(storage.getItem()).toBe(previous);
  });

  it('refreshes from another tab and bases a change on the latest valid data', () => {
    const storage = memoryStorage();
    const left = createGreenhouseStore(() => storage);
    const right = createGreenhouseStore(() => storage);
    left.update((current) => ({ ...current, readMail: [0, 1] }));
    right.update((current) => ({ ...current, giftOpened: true }));
    left.refresh();

    expect(left.getSnapshot()).toEqual(right.getSnapshot());
    expect(left.getSnapshot().data).toMatchObject({ readMail: [0, 1], giftOpened: true });
  });

  it('preserves an unrecognized replacement from another tab', () => {
    const storage = memoryStorage();
    const store = createGreenhouseStore(() => storage);
    const future = '{"version":7,"keep":true}';
    storage.setItem(GREENHOUSE_STORAGE_KEY, future);

    store.update((current) => ({ ...current, giftOpened: true }));

    expect(store.getSnapshot()).toMatchObject({ status: 'unsupported', data: { giftOpened: true } });
    expect(storage.getItem()).toBe(future);
  });
});
