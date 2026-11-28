import { greenhouseDecor, greenhousePlants, species, type GreenhouseDecor, type GreenhousePlant } from './greenhousePlants';
import { photoCount, photoLimits, validPhotoCollection, validPhotoDraft, type GreenhousePhoto, type PhotoDraft, type PhotoSaveResult } from './greenhousePhotos';

export const GREENHOUSE_STORAGE_KEY = 'bloomverse.greenhouse.v1';
export const greenhouseLimits = { addedPlants: 24, notesPerPlant: 50, commentsPerPost: 50 } as const;
const maxStoredLength = 3_000_000;

export const growthKinds = ['note', 'leaf', 'bloom'] as const;
export const feedPostIds = ['bella', 'monti'] as const;
export const contestTopics = ['shelf', 'jungle', 'studio'] as const;
const soilResults = ['damp', 'dry'] as const;
const sprites = greenhousePlants.map((plant) => plant.sprite);
const decorations = greenhouseDecor.map((item) => item.icon);
const fixtureIds = greenhousePlants.map((plant) => plant.id);

export type GrowthNote = { id: number; kind: (typeof growthKinds)[number]; text: string; createdAt: number };
export type GrowthNoteDraft = Pick<GrowthNote, 'kind' | 'text'>;
export type FeedPostId = (typeof feedPostIds)[number];
export type FeedComment = { author: string; text: string };
export type FeedState = { liked: readonly FeedPostId[]; favorites: readonly FeedPostId[]; comments: Record<FeedPostId, readonly FeedComment[]> };
export type ContestTopic = (typeof contestTopics)[number];
export type ContestState = { entry: { plantId: string; caption: string } | null; vote: ContestTopic | null };
export type SoilResult = (typeof soilResults)[number];
export type AddedPlant = Pick<GreenhousePlant, 'id' | 'name' | 'species' | 'sprite'>;

export type GreenhouseSnapshot = {
  version: 2;
  addedPlants: readonly AddedPlant[];
  favorites: readonly string[];
  growthNotes: Partial<Record<string, readonly GrowthNote[]>>;
  readMail: readonly number[];
  giftOpened: boolean;
  badges: Partial<Record<string, GreenhouseDecor | null>>;
  soil: Partial<Record<string, SoilResult>>;
  feed: FeedState;
  contest: ContestState;
  photos: Partial<Record<string, readonly GreenhousePhoto[]>>;
};
type LegacySnapshot = Omit<GreenhouseSnapshot, 'version' | 'photos'> & { version: 1 };

export type StorageStatus = 'ready' | 'saved' | 'invalid' | 'unsupported' | 'unavailable';
type StorageView = { data: GreenhouseSnapshot; status: StorageStatus };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
type DecodedSnapshot = { status: 'ready' | 'saved'; data: GreenhouseSnapshot } | { status: 'invalid' | 'unsupported' };
export type RestoreCheckpoint = { readonly view: StorageView; readonly raw: string | null | undefined };
export type RestoreResult = 'restored' | 'conflict' | 'unavailable' | 'invalid';

function initialSnapshot(): GreenhouseSnapshot {
  return {
    version: 2,
    addedPlants: [], favorites: [...fixtureIds], growthNotes: {}, readMail: [], giftOpened: false, badges: {}, soil: {},
    feed: { liked: [], favorites: [], comments: { bella: [], monti: [] } },
    contest: { entry: null, vote: null }, photos: {},
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function shaped(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  return isObject(value) && Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field));
}

function textWithin(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum && value === value.trim();
}

function oneOf<T>(value: unknown, options: readonly T[]): value is T {
  return options.some((item) => item === value);
}

function uniqueSelection(value: unknown, allowed: readonly (number | string)[]) {
  return Array.isArray(value) && value.length <= allowed.length && new Set(value).size === value.length && Array.from(value).every((item) => oneOf(item, allowed));
}

function keyedByPlant(value: unknown, ids: ReadonlySet<string>, validValue: (item: unknown) => boolean) {
  return isObject(value) && Object.keys(value).length <= ids.size && Object.entries(value).every(([id, item]) => ids.has(id) && validValue(item));
}

export function addedPlantId(index: number) {
  return `plant-${greenhousePlants.length + index + 1}`;
}

export function hasGreenhousePlant(snapshot: GreenhouseSnapshot, id: string) {
  return fixtureIds.includes(id) || snapshot.addedPlants.some((plant) => plant.id === id);
}

function validGrowthNotes(value: unknown) {
  return Array.isArray(value) && value.length <= greenhouseLimits.notesPerPlant && Array.from(value).every((note, index) =>
    shaped(note, ['id', 'kind', 'text', 'createdAt']) && note.id === index + 1 && oneOf(note.kind, growthKinds)
    && textWithin(note.text, 240) && typeof note.createdAt === 'number' && Number.isSafeInteger(note.createdAt)
    && note.createdAt >= 0 && note.createdAt <= 8.64e15);
}

function validFeedComments(value: unknown) {
  return Array.isArray(value) && value.length <= greenhouseLimits.commentsPerPost && Array.from(value).every((comment) =>
    shaped(comment, ['author', 'text']) && textWithin(comment.author, 28) && textWithin(comment.text, 300));
}

const legacyFields = ['version', 'addedPlants', 'favorites', 'growthNotes', 'readMail', 'giftOpened', 'badges', 'soil', 'feed', 'contest'];
const fieldsWithPhotos = [...legacyFields, 'photos'];

function validSnapshotStructure(value: unknown, version: 1 | 2) {
  if (!shaped(value, version === 1 ? legacyFields : fieldsWithPhotos)
    || value.version !== version || !Array.isArray(value.addedPlants) || value.addedPlants.length > greenhouseLimits.addedPlants
    || !Array.from(value.addedPlants).every((plant, index) => shaped(plant, ['id', 'name', 'species', 'sprite'])
      && plant.id === addedPlantId(index) && textWithin(plant.name, 28) && oneOf(plant.species, species) && oneOf(plant.sprite, sprites))) return false;

  const allIds = [...fixtureIds, ...value.addedPlants.map((plant) => plant.id as string)];
  const plantIds = new Set(allIds);
  if (!uniqueSelection(value.favorites, allIds) || !uniqueSelection(value.readMail, [0, 1]) || typeof value.giftOpened !== 'boolean'
    || !keyedByPlant(value.growthNotes, plantIds, validGrowthNotes)
    || !keyedByPlant(value.badges, plantIds, (badge) => badge === null || (oneOf(badge, decorations) && (badge !== 'moon' || value.giftOpened === true)))
    || !keyedByPlant(value.soil, plantIds, (result) => oneOf(result, soilResults))
    || (version === 2 && !validPhotoCollection(value.photos, plantIds))) return false;

  const { feed, contest } = value;
  return shaped(feed, ['liked', 'favorites', 'comments']) && uniqueSelection(feed.liked, feedPostIds) && uniqueSelection(feed.favorites, feedPostIds)
    && shaped(feed.comments, feedPostIds) && feedPostIds.every((id) => validFeedComments((feed.comments as Record<string, unknown>)[id]))
    && shaped(contest, ['entry', 'vote']) && (contest.vote === null || oneOf(contest.vote, contestTopics))
    && (contest.entry === null || (shaped(contest.entry, ['plantId', 'caption']) && typeof contest.entry.plantId === 'string'
      && plantIds.has(contest.entry.plantId) && textWithin(contest.entry.caption, 100)));
}

export function validGreenhouseSnapshot(value: unknown): value is GreenhouseSnapshot {
  return validSnapshotStructure(value, 2);
}

export function normalizeGreenhouseSnapshot(value: unknown, version: 1 | 2): GreenhouseSnapshot | null {
  if (version === 2) return validGreenhouseSnapshot(value) ? value : null;
  if (!validSnapshotStructure(value, 1)) return null;
  return { ...(value as LegacySnapshot), version: 2, photos: {} };
}

export function serializeGreenhouseSnapshot(value: unknown): string | null {
  try {
    if (!validGreenhouseSnapshot(value)) return null;
    const raw = JSON.stringify(value);
    return raw.length <= maxStoredLength ? raw : null;
  } catch {
    return null;
  }
}

function decodeSnapshot(raw: string | null): DecodedSnapshot {
  if (raw === null) return { data: initialSnapshot(), status: 'ready' };
  if (raw.length > maxStoredLength) return { status: 'invalid' };
  try {
    const value: unknown = JSON.parse(raw);
    if (!isObject(value)) return { status: 'invalid' };
    const { version } = value;
    if (version !== 1 && version !== 2) return { status: Number.isInteger(version) ? 'unsupported' : 'invalid' };
    const data = normalizeGreenhouseSnapshot(value, version);
    return data ? { data, status: 'saved' } : { status: 'invalid' };
  } catch {
    return { status: 'invalid' };
  }
}

export function createGreenhouseStore(getStorage: () => StorageAccess) {
  const listeners = new Set<() => void>();
  let view: StorageView = { data: initialSnapshot(), status: 'ready' };
  let lastRaw: string | null = null;

  function writable() {
    return view.status === 'ready' || view.status === 'saved';
  }

  function observeRaw(raw: string | null) {
    if (raw === lastRaw) return false;
    const decoded = decodeSnapshot(raw);
    view = 'data' in decoded ? decoded : { ...view, status: decoded.status };
    lastRaw = raw;
    return true;
  }

  function synchronize() {
    if (!writable()) return false;
    try {
      return observeRaw(getStorage().getItem(GREENHOUSE_STORAGE_KEY));
    } catch {
      view = { ...view, status: 'unavailable' };
      return true;
    }
  }

  function publish() {
    listeners.forEach((listener) => listener());
  }

  function commitReplacement(data: GreenhouseSnapshot, expectedRaw: string | null | undefined): RestoreResult {
    const saved = serializeGreenhouseSnapshot(data);
    if (saved === null) return 'invalid';
    try {
      const storage = getStorage();
      if (storage.getItem(GREENHOUSE_STORAGE_KEY) !== expectedRaw) return 'conflict';
      storage.setItem(GREENHOUSE_STORAGE_KEY, saved);
    } catch {
      return 'unavailable';
    }
    lastRaw = saved;
    view = { data, status: 'saved' };
    publish();
    return 'restored';
  }

  synchronize();

  return {
    getSnapshot: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh() {
      if (synchronize()) publish();
    },
    captureRestoreCheckpoint(): RestoreCheckpoint {
      let raw: string | null | undefined;
      try {
        raw = getStorage().getItem(GREENHOUSE_STORAGE_KEY);
      } catch {
        return { view, raw: undefined };
      }
      if (writable() && observeRaw(raw)) publish();
      return { view, raw };
    },
    restore(data: GreenhouseSnapshot, checkpoint: RestoreCheckpoint): RestoreResult {
      if (checkpoint.view !== view) return 'conflict';
      return commitReplacement(data, checkpoint.raw);
    },
    savePhoto(plantId: string, draft: PhotoDraft): PhotoSaveResult {
      if (!validPhotoDraft(draft)) return 'invalid';
      if (synchronize()) publish();
      const { data } = view;
      if (!writable()) return 'unavailable';
      if (!hasGreenhousePlant(data, plantId)) return 'missing-plant';
      const count = photoCount(data.photos);
      if (count >= photoLimits.total) return 'limit';
      const photo: GreenhousePhoto = { ...draft, id: `photo-${count + 1}` };
      const saved = commitReplacement({ ...data, photos: { ...data.photos, [plantId]: [...(data.photos[plantId] ?? []), photo] } }, lastRaw);
      if (saved === 'restored') return 'saved';
      return saved === 'invalid' ? 'limit' : saved;
    },
    update(change: (current: GreenhouseSnapshot) => GreenhouseSnapshot) {
      const refreshed = synchronize();
      const data = change(view.data);
      if (data === view.data) {
        if (refreshed) publish();
        return;
      }

      let status = view.status;
      if (writable()) {
        try {
          const saved = serializeGreenhouseSnapshot(data);
          if (saved === null) throw new Error('Invalid greenhouse snapshot');
          getStorage().setItem(GREENHOUSE_STORAGE_KEY, saved);
          lastRaw = saved;
          status = 'saved';
        } catch {
          status = 'unavailable';
        }
      }
      view = { data, status };
      publish();
    },
  };
}
