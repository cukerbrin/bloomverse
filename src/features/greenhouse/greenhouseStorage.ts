import { greenhouseDecor, greenhousePlants, species, type GreenhouseDecor, type GreenhousePlant } from './greenhousePlants';
import { photoCount, photoLimits, sameGreenhousePhoto, validPhotoCollection, validPhotoDraft, validPhotoMetadata, type GreenhousePhoto, type PhotoDraft, type PhotoEditResult, type PhotoMetadata, type PhotoRemovalResult, type PhotoSaveResult, type PhotoUndoToken } from './greenhousePhotos';
import { initialGreenhouseSocial, isGreenhousePeerBlocked, isGreenhousePeerId, socialLimits, socialThreadKey, updateGreenhousePeerSelection, validGreenhouseMessageId, validGreenhouseMessageText, validGreenhouseSocial, type GreenhousePeerId, type SocialActionResult, type SocialState } from './greenhouseSocial';

export const GREENHOUSE_STORAGE_KEY = 'bloomverse.greenhouse.v1';
export const GREENHOUSE_SNAPSHOT_VERSION = 4;
export const greenhouseLimits = { addedPlants: 24, notesPerPlant: 50, commentsPerPost: 50, plantNameLength: 28 } as const;
const maxStoredLength = 3_000_000;

export const growthKinds = ['note', 'leaf', 'bloom'] as const;
const legacyFeedPostIds = ['bella', 'monti'] as const;
export const feedPostIds = [...legacyFeedPostIds, 'spike'] as const;
export const contestTopics = ['shelf', 'jungle', 'studio'] as const;
const soilResults = ['damp', 'dry'] as const;
const sprites = greenhousePlants.map((plant) => plant.sprite);
const decorations = greenhouseDecor.map((item) => item.icon);
const fixtureIds = new Set<string>(greenhousePlants.map((plant) => plant.id));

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
  version: typeof GREENHOUSE_SNAPSHOT_VERSION;
  addedPlants: readonly AddedPlant[];
  starterNames: Partial<Record<string, string>>;
  favorites: readonly string[];
  growthNotes: Partial<Record<string, readonly GrowthNote[]>>;
  readMail: readonly number[];
  giftOpened: boolean;
  badges: Partial<Record<string, GreenhouseDecor | null>>;
  soil: Partial<Record<string, SoilResult>>;
  feed: FeedState;
  contest: ContestState;
  photos: Partial<Record<string, readonly GreenhousePhoto[]>>;
  social: SocialState;
};
export type SnapshotVersion = 1 | 2 | 3 | typeof GREENHOUSE_SNAPSHOT_VERSION;
type SnapshotV3 = Omit<GreenhouseSnapshot, 'version' | 'starterNames'> & { version: 3 };
type LegacySnapshot = Omit<SnapshotV3, 'version' | 'photos' | 'feed' | 'social'> & {
  version: 1 | 2;
  photos?: GreenhouseSnapshot['photos'];
  feed: Omit<FeedState, 'comments'> & { comments: Record<(typeof legacyFeedPostIds)[number], readonly FeedComment[]> };
};

export type StorageStatus = 'ready' | 'saved' | 'invalid' | 'unsupported' | 'unavailable';
type StorageView = { data: GreenhouseSnapshot; status: StorageStatus };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
type DecodedSnapshot = { status: 'ready' | 'saved'; data: GreenhouseSnapshot } | { status: 'invalid' | 'unsupported' };
export type RestoreCheckpoint = { readonly view: StorageView; readonly raw: string | null | undefined };
export type RestoreResult = 'restored' | 'conflict' | 'unavailable' | 'invalid';
export type RenamePlantResult = 'saved' | 'conflict' | 'unavailable' | 'invalid';
type PhotoAlbumTransaction = { data: GreenhouseSnapshot; plant: AddedPlant; album: readonly GreenhousePhoto[]; raw: string | null };

function initialSnapshot(): GreenhouseSnapshot {
  return {
    version: GREENHOUSE_SNAPSHOT_VERSION,
    addedPlants: [], starterNames: {}, favorites: [...fixtureIds], growthNotes: {}, readMail: [], giftOpened: false, badges: {}, soil: {},
    feed: { liked: [], favorites: [], comments: { bella: [], monti: [], spike: [] } },
    contest: { entry: null, vote: null }, photos: {}, social: initialGreenhouseSocial(),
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
  // Versions 1–3 use plant-5 as the first custom plant ID.
  return `plant-${index + 5}`;
}

export function hasGreenhousePlant(snapshot: GreenhouseSnapshot, id: string) {
  return fixtureIds.has(id) || snapshot.addedPlants.some((plant) => plant.id === id);
}

function withStarterName(snapshot: GreenhouseSnapshot, starter: GreenhousePlant): GreenhousePlant {
  const name = snapshot.starterNames[starter.id];
  return name === undefined ? starter : { ...starter, name };
}

export function greenhouseStarterPlants(snapshot: GreenhouseSnapshot) {
  return greenhousePlants.map((plant) => withStarterName(snapshot, plant));
}

function findGreenhousePlant(snapshot: GreenhouseSnapshot, id: string) {
  const starter = greenhousePlants.find((plant) => plant.id === id);
  return starter ? withStarterName(snapshot, starter) : snapshot.addedPlants.find((plant) => plant.id === id);
}

function randomEntryId(prefix: 'photo' | 'message') {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `${prefix}-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

function hasPhotoId(snapshot: GreenhouseSnapshot, photoId: string) {
  return Object.values(snapshot.photos).some((album) => album?.some((photo) => photo.id === photoId));
}

function findExpectedPhoto(album: readonly GreenhousePhoto[], expected: GreenhousePhoto): { index: number; photo: GreenhousePhoto } | { error: 'missing-photo' | 'conflict' } {
  const index = album.findIndex((photo) => photo.id === expected.id);
  if (index < 0) return { error: 'missing-photo' };
  const photo = album[index];
  return sameGreenhousePhoto(photo, expected) ? { index, photo } : { error: 'conflict' };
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
const fieldsWithSocial = [...fieldsWithPhotos, 'social'];
const snapshotFields = [...fieldsWithSocial, 'starterNames'];

export function isSnapshotVersion(value: unknown): value is SnapshotVersion {
  return value === 1 || value === 2 || value === 3 || value === GREENHOUSE_SNAPSHOT_VERSION;
}

function validSnapshotStructure(value: unknown, version: SnapshotVersion) {
  const fields = version === 1 ? legacyFields : version === 2 ? fieldsWithPhotos : version === 3 ? fieldsWithSocial : snapshotFields;
  if (!shaped(value, fields)
    || value.version !== version || !Array.isArray(value.addedPlants) || value.addedPlants.length > greenhouseLimits.addedPlants
    || !Array.from(value.addedPlants).every((plant, index) => shaped(plant, ['id', 'name', 'species', 'sprite'])
      && plant.id === addedPlantId(index) && textWithin(plant.name, greenhouseLimits.plantNameLength) && oneOf(plant.species, species) && oneOf(plant.sprite, sprites))) return false;

  const allIds = [...fixtureIds, ...value.addedPlants.map((plant) => plant.id as string)];
  const plantIds = new Set(allIds);
  if (!uniqueSelection(value.favorites, allIds) || !uniqueSelection(value.readMail, [0, 1]) || typeof value.giftOpened !== 'boolean'
    || !keyedByPlant(value.growthNotes, plantIds, validGrowthNotes)
    || !keyedByPlant(value.badges, plantIds, (badge) => badge === null || (oneOf(badge, decorations) && (badge !== 'moon' || value.giftOpened === true)))
    || !keyedByPlant(value.soil, plantIds, (result) => oneOf(result, soilResults))
    || (version >= 2 && !validPhotoCollection(value.photos, plantIds))
    || (version >= 3 && !validGreenhouseSocial(value.social, plantIds))
    || (version >= 4 && !keyedByPlant(value.starterNames, fixtureIds, (name) => textWithin(name, greenhouseLimits.plantNameLength)))) return false;

  const { feed, contest } = value;
  const postIds = version >= 3 ? feedPostIds : legacyFeedPostIds;
  return shaped(feed, ['liked', 'favorites', 'comments']) && uniqueSelection(feed.liked, postIds) && uniqueSelection(feed.favorites, postIds)
    && shaped(feed.comments, postIds) && postIds.every((id) => validFeedComments((feed.comments as Record<string, unknown>)[id]))
    && shaped(contest, ['entry', 'vote']) && (contest.vote === null || oneOf(contest.vote, contestTopics))
    && (contest.entry === null || (shaped(contest.entry, ['plantId', 'caption']) && typeof contest.entry.plantId === 'string'
      && plantIds.has(contest.entry.plantId) && textWithin(contest.entry.caption, 100)));
}

export function validGreenhouseSnapshot(value: unknown): value is GreenhouseSnapshot {
  return validSnapshotStructure(value, GREENHOUSE_SNAPSHOT_VERSION);
}

export function normalizeGreenhouseSnapshot(value: unknown, version: SnapshotVersion): GreenhouseSnapshot | null {
  if (version === GREENHOUSE_SNAPSHOT_VERSION) return validGreenhouseSnapshot(value) ? value : null;
  if (!validSnapshotStructure(value, version)) return null;
  if (version === 3) return { ...(value as SnapshotV3), version: GREENHOUSE_SNAPSHOT_VERSION, starterNames: {} };
  const legacy = value as LegacySnapshot;
  return {
    ...legacy, version: GREENHOUSE_SNAPSHOT_VERSION, starterNames: {}, photos: legacy.photos ?? {}, social: initialGreenhouseSocial(),
    feed: { ...legacy.feed, comments: { ...legacy.feed.comments, spike: [] } },
  };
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
    if (!isSnapshotVersion(version)) return { status: Number.isInteger(version) ? 'unsupported' : 'invalid' };
    const data = normalizeGreenhouseSnapshot(value, version);
    return data ? { data, status: 'saved' } : { status: 'invalid' };
  } catch {
    return { status: 'invalid' };
  }
}

export function createGreenhouseStore(getStorage: () => StorageAccess) {
  const listeners = new Set<() => void>();
  const pendingPhotoUndos = new WeakSet<PhotoUndoToken>();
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

  function beginPhotoChange(plantId: string): PhotoAlbumTransaction | { error: 'unavailable' | 'missing-plant' } {
    if (synchronize()) publish();
    if (!writable()) return { error: 'unavailable' };
    const { data } = view;
    const plant = findGreenhousePlant(data, plantId);
    if (!plant) return { error: 'missing-plant' };
    return { data, plant, album: data.photos[plantId] ?? [], raw: lastRaw };
  }

  function commitPhotoAlbum(transaction: PhotoAlbumTransaction, album: readonly GreenhousePhoto[]) {
    const { data, plant, raw } = transaction;
    const result = commitReplacement({ ...data, photos: { ...data.photos, [plant.id]: album } }, raw);
    return result === 'restored' ? 'saved' : result;
  }

  function commitActorChange(actorId: string, change: (data: GreenhouseSnapshot, actor: AddedPlant) => GreenhouseSnapshot | SocialActionResult, expectedActor?: AddedPlant): SocialActionResult {
    if (synchronize()) publish();
    if (!writable()) return 'unavailable';
    const { data } = view;
    const actor = findGreenhousePlant(data, actorId);
    if (expectedActor && (!actor || actor.id !== expectedActor.id || actor.name !== expectedActor.name
      || actor.species !== expectedActor.species || actor.sprite !== expectedActor.sprite)) return 'conflict';
    if (!actor) return 'invalid';
    const next = change(data, actor);
    if (typeof next === 'string') return next;
    if (next === data) return 'saved';
    const result = commitReplacement(next, lastRaw);
    if (result === 'restored') return 'saved';
    return result === 'invalid' ? 'limit' : result;
  }

  function commitSocialChange(actorId: string, peerId: GreenhousePeerId, change: (social: SocialState) => SocialState | SocialActionResult, expectedActor?: AddedPlant): SocialActionResult {
    if (!isGreenhousePeerId(peerId) || peerId === actorId) return 'invalid';
    return commitActorChange(actorId, (data) => {
      const social = change(data.social);
      if (typeof social === 'string') return social;
      return social === data.social ? data : { ...data, social };
    }, expectedActor);
  }

  synchronize();

  return {
    getSnapshot: () => view,
    renamePlant(expected: AddedPlant, draft: string): RenamePlantResult {
      const name = draft.trim();
      if (!textWithin(name, greenhouseLimits.plantNameLength)) return 'invalid';
      if (synchronize()) publish();
      if (!writable()) return 'unavailable';

      const { data } = view;
      const current = findGreenhousePlant(data, expected.id);
      if (!current || current.name !== expected.name || current.species !== expected.species || current.sprite !== expected.sprite)
        return 'conflict';
      if (current.name === name) return 'saved';

      const next = fixtureIds.has(current.id)
        ? { ...data, starterNames: { ...data.starterNames, [current.id]: name } }
        : { ...data, addedPlants: data.addedPlants.map((plant) => plant.id === current.id ? { ...plant, name } : plant) };
      const result = commitReplacement(next, lastRaw);
      return result === 'restored' ? 'saved' : result;
    },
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
      const transaction = beginPhotoChange(plantId);
      if ('error' in transaction) return transaction.error;
      if (photoCount(transaction.data.photos) >= photoLimits.total) return 'limit';
      const id = randomEntryId('photo');
      if (hasPhotoId(transaction.data, id)) return 'conflict';
      const saved = commitPhotoAlbum(transaction, [...transaction.album, { ...draft, id }]);
      return saved === 'invalid' ? 'limit' : saved;
    },
    updatePhotoMetadata(plantId: string, expected: GreenhousePhoto, metadata: PhotoMetadata): PhotoEditResult {
      if (!validPhotoMetadata(metadata)) return 'invalid';
      const transaction = beginPhotoChange(plantId);
      if ('error' in transaction) return transaction.error;
      const found = findExpectedPhoto(transaction.album, expected);
      if ('error' in found) return found.error;
      if (found.photo.date === metadata.date && found.photo.caption === metadata.caption) return 'saved';
      return commitPhotoAlbum(transaction, transaction.album.map((photo, index) => index === found.index ? { ...photo, ...metadata } : photo));
    },
    deletePhoto(plantId: string, expected: GreenhousePhoto): PhotoRemovalResult {
      const transaction = beginPhotoChange(plantId);
      if ('error' in transaction) return { status: transaction.error };
      const found = findExpectedPhoto(transaction.album, expected);
      if ('error' in found) return { status: found.error };
      const status = commitPhotoAlbum(transaction, transaction.album.filter((_, index) => index !== found.index));
      if (status !== 'saved') return { status };
      const { name, species, sprite } = transaction.plant;
      const undo: PhotoUndoToken = {
        plantId, plantIdentity: { name, species, sprite }, photo: found.photo, index: found.index,
        previousId: transaction.album[found.index - 1]?.id, nextId: transaction.album[found.index + 1]?.id,
      };
      pendingPhotoUndos.add(undo);
      return { status: 'deleted', undo };
    },
    undoPhotoDeletion(token: PhotoUndoToken): PhotoEditResult {
      if (!pendingPhotoUndos.has(token)) return 'conflict';
      const transaction = beginPhotoChange(token.plantId);
      if ('error' in transaction) return transaction.error;
      const { plant, album, data } = transaction;
      const identity = token.plantIdentity;
      if (plant.name !== identity.name || plant.species !== identity.species || plant.sprite !== identity.sprite || hasPhotoId(data, token.photo.id)) return 'conflict';
      if (photoCount(data.photos) >= photoLimits.total) return 'limit';
      const next = album.findIndex((photo) => photo.id === token.nextId);
      const previous = album.findIndex((photo) => photo.id === token.previousId);
      const index = next >= 0 ? next : previous >= 0 ? previous + 1 : Math.min(token.index, album.length);
      const status = commitPhotoAlbum(transaction, [...album.slice(0, index), token.photo, ...album.slice(index)]);
      if (status === 'saved') pendingPhotoUndos.delete(token);
      return status === 'invalid' ? 'limit' : status;
    },
    setFollowing(actorId: string, peerId: GreenhousePeerId, selected: boolean): SocialActionResult {
      if (typeof selected !== 'boolean') return 'invalid';
      return commitSocialChange(actorId, peerId, (social) => {
        if (selected && isGreenhousePeerBlocked(social, actorId, peerId)) return 'invalid';
        const following = updateGreenhousePeerSelection(social.following, actorId, peerId, selected);
        return following === social.following ? social : { ...social, following };
      });
    },
    setBlocked(actorId: string, peerId: GreenhousePeerId, selected: boolean): SocialActionResult {
      if (typeof selected !== 'boolean') return 'invalid';
      return commitSocialChange(actorId, peerId, (social) => {
        const blocked = updateGreenhousePeerSelection(social.blocked, actorId, peerId, selected);
        if (blocked === social.blocked) return social;
        const following = selected ? updateGreenhousePeerSelection(social.following, actorId, peerId, false) : social.following;
        return { ...social, following, blocked };
      });
    },
    sendMessage(actorId: string, peerId: GreenhousePeerId, message: string, expectedActor?: AddedPlant): SocialActionResult {
      const text = typeof message === 'string' ? message.trim() : '';
      if (!validGreenhouseMessageText(text)) return 'invalid';
      return commitSocialChange(actorId, peerId, (social) => {
        if (isGreenhousePeerBlocked(social, actorId, peerId)) return 'invalid';
        const key = socialThreadKey(actorId, peerId);
        const thread = social.threads[key] ?? [];
        if (thread.length >= socialLimits.messagesPerThread) return 'limit';
        const id = randomEntryId('message');
        if (thread.some((entry) => entry.id === id)) return 'conflict';
        return { ...social, threads: { ...social.threads, [key]: [...thread, { id, text, createdAt: Date.now() }] } };
      }, expectedActor);
    },
    deleteMessage(actorId: string, peerId: GreenhousePeerId, id: string): SocialActionResult {
      if (!validGreenhouseMessageId(id)) return 'invalid';
      return commitSocialChange(actorId, peerId, (social) => {
        const key = socialThreadKey(actorId, peerId);
        const thread = social.threads[key] ?? [];
        const next = thread.filter((entry) => entry.id !== id);
        return next.length === thread.length ? 'invalid' : { ...social, threads: { ...social.threads, [key]: next } };
      });
    },
    addFeedComment(actorId: string, postId: FeedPostId, comment: string, expectedActor?: AddedPlant): SocialActionResult {
      const text = typeof comment === 'string' ? comment.trim() : '';
      if (!oneOf(postId, feedPostIds) || !textWithin(text, 300)) return 'invalid';
      return commitActorChange(actorId, (data, actor) => {
        if (isGreenhousePeerBlocked(data.social, actorId, postId)) return 'invalid';
        const { feed } = data;
        const thread = feed.comments[postId];
        if (thread.length >= greenhouseLimits.commentsPerPost) return 'limit';
        return { ...data, feed: { ...feed, comments: { ...feed.comments, [postId]: [...thread, { author: actor.name, text }] } } };
      }, expectedActor);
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
