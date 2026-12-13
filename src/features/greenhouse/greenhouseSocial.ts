import { characterIds, type CharacterId } from '../roster';

export const socialPeerIds = characterIds;
export const socialLimits = { messagesPerThread: 50, messageLength: 500 } as const;

export type GreenhousePeerId = CharacterId;
export type GreenhouseMessage = { id: string; text: string; createdAt: number };
export type SocialSelections = Partial<Record<string, readonly GreenhousePeerId[]>>;
export type SocialState = {
  following: SocialSelections;
  blocked: SocialSelections;
  threads: Partial<Record<string, readonly GreenhouseMessage[]>>;
};
export type SocialActionResult = 'saved' | 'invalid' | 'unavailable' | 'conflict' | 'limit';

export function initialGreenhouseSocial(): SocialState {
  return { following: {}, blocked: {}, threads: {} };
}

export function socialThreadKey(actorId: string, peerId: GreenhousePeerId) {
  return `${actorId}:${peerId}`;
}

export function isGreenhousePeerId(value: unknown): value is GreenhousePeerId {
  return socialPeerIds.some((id) => id === value);
}

export function isGreenhousePeerBlocked(social: SocialState, actorId: string, peerId: GreenhousePeerId) {
  return social.blocked[actorId]?.includes(peerId) ?? false;
}

export function validGreenhouseMessageText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= socialLimits.messageLength && value === value.trim();
}

export function validGreenhouseMessageId(value: unknown): value is string {
  return typeof value === 'string' && /^message-[0-9a-f]{32}$/.test(value);
}

export function updateGreenhousePeerSelection(selections: SocialSelections, actorId: string, peerId: GreenhousePeerId, selected: boolean): SocialSelections {
  const current = selections[actorId] ?? [];
  if (current.includes(peerId) === selected) return selections;
  const next = selected ? [...current, peerId] : current.filter((id) => id !== peerId);
  return { ...selections, [actorId]: next };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validSelections(value: unknown, actorIds: ReadonlySet<string>): value is SocialSelections {
  return isRecord(value) && Object.keys(value).length <= actorIds.size && Object.entries(value).every(([actorId, peers]) =>
    actorIds.has(actorId) && Array.isArray(peers) && peers.length <= socialPeerIds.length && new Set(peers).size === peers.length
    && Array.from(peers).every((peerId) => isGreenhousePeerId(peerId) && peerId !== actorId));
}

function validThread(value: unknown) {
  if (!Array.isArray(value) || value.length > socialLimits.messagesPerThread) return false;
  const ids = new Set<string>();
  return Array.from(value).every((message) => {
    if (!isRecord(message) || Object.keys(message).length !== 3 || !Object.hasOwn(message, 'id') || !Object.hasOwn(message, 'text') || !Object.hasOwn(message, 'createdAt')
      || !validGreenhouseMessageId(message.id) || ids.has(message.id) || !validGreenhouseMessageText(message.text) || typeof message.createdAt !== 'number'
      || !Number.isSafeInteger(message.createdAt) || message.createdAt < 0 || message.createdAt > 8.64e15) return false;
    ids.add(message.id);
    return true;
  });
}

export function validGreenhouseSocial(value: unknown, actorIds: ReadonlySet<string>): value is SocialState {
  if (!isRecord(value) || Object.keys(value).length !== 3 || !Object.hasOwn(value, 'following') || !Object.hasOwn(value, 'blocked') || !Object.hasOwn(value, 'threads')) return false;
  const { following, blocked, threads } = value;
  if (!validSelections(following, actorIds) || !validSelections(blocked, actorIds)
    || Object.entries(following).some(([actorId, peers]) => peers?.some((peerId) => blocked[actorId]?.includes(peerId)))) return false;
  return isRecord(threads) && Object.keys(threads).length <= actorIds.size * socialPeerIds.length && Object.entries(threads).every(([key, messages]) => {
    const [actor, peer, extra] = key.split(':');
    return extra === undefined && actorIds.has(actor) && isGreenhousePeerId(peer) && actor !== peer && validThread(messages);
  });
}
