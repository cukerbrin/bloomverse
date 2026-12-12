import { pilotEvent } from './pilot';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useRef, useState } from 'react';
import { readResult, type Avatar, type Species } from './api';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { confirmedRoomInteraction, useRoomFeedback } from '../monstera/roomFeedback';

export type GamePlant = {
  id: string;
  name: string;
  species: Species;
  avatar: Avatar;
  bio: string;
  isPublic: boolean;
  createdAt: string;
  activatedAt: string | null;
  personality: Personality;
};

export type Progress = {
  xp: number;
  level: number;
  levelXp: number;
  happiness: number | null;
  happinessEligible: boolean;
  photoFresh: boolean;
  heartCount: number;
  mood: 'resting' | 'curious' | 'happy' | 'calm';
};

export type CareWindow = { id: string; startsAt: string; dueAt: string; endsAt: string; nextDueAt: string | null; status: 'pending' | 'completed' | 'expired' | 'vacation' };
export type CareStreakState = { current: number; best: number; paused: boolean; nextMilestone: number | null; earnedMilestones: number[] };
export type CareOptions = { careDays: number; vacationUntil: string | null; window: CareWindow | null; streak?: CareStreakState | null };
export type JournalEntry = { id: string; kind: string; body: string; outcome: string | null; createdAt: string; xp: number };
export type CosmeticSlot = 'pot' | 'room' | 'postcard' | 'badge';
export type Cosmetic = { id: string; slot: CosmeticSlot; title: string; price: number; packageOnly: boolean; giftable: boolean };
export type Wallet = { coins: number; owned: string[]; equipped: Partial<Record<CosmeticSlot, string>>; catalog: Cosmetic[]; packageOpened: boolean; heartsRemaining: number; allowPostcards: boolean; allowGifts: boolean };
export type Achievement = { id: string; title: string; description: string; earnedAt: string | null };
export type CardTemplate = 'thanks' | 'leaf' | 'bloom' | 'sunshine' | 'birthday';
export type Postcard = { id: string; template: CardTemplate; caption: string | null; fromPlantId: string; fromName: string; readAt: string | null; createdAt: string };
export type FriendGift = { id: string; itemId: string; caption: string | null; fromPlantId: string; fromName: string; openedAt: string | null; createdAt: string };
export type GardenNotification = { id: string; kind: 'follow' | 'comment' | 'message'; fromPlantId: string; fromName: string; createdAt: string; isRead: boolean };

export type GameSnapshot = {
  plant: GamePlant;
  progress: Progress;
  care: CareOptions;
  journal: JournalEntry[];
  wallet: Wallet;
  achievements: Achievement[];
  mail: Postcard[];
  gifts: FriendGift[];
  notifications: GardenNotification[];
};

export type PublicGameProfile = Pick<GameSnapshot, 'plant' | 'progress' | 'achievements'> & {
  equipped: Wallet['equipped'];
  network: { followers: number; following: number; mutualFriends: number; mutualPlantIds?: string[] };
};

export type RankingEntry = { plantId: string; name: string; species: Species; avatar: Avatar; score: number; rank: number; level: number };
export type Leaderboard = { seasonStart: string; seasonEnd: string; happiness: RankingEntry[]; popularity: RankingEntry[] };
export type ContestEntry = { id: string; plantId: string; name: string; avatar: Avatar; species: Species; photoId: string; caption: string; votes: number | null; rank: number | null };
export type Contest = { id: string; title: string; rules: string; species: Species | null; submissionStartsAt: string; submissionEndsAt: string; voteEndsAt: string; phase: 'upcoming' | 'submissions' | 'voting' | 'finished'; myEntryId: string | null; myEntryState: 'pending' | 'approved' | 'rejected' | 'hidden' | null; hasVoted: boolean; entries: ContestEntry[]; finalizedAt: string | null };

type GameAction = {
  options: { personality: Personality; careDays: number; bio: string };
  care: { outcome: 'no_action' | 'watered' | 'checked'; note?: string };
  journal: { kind: JournalKind; body: string };
  vacation: { days: number };
  heart: { targetId: string };
  package: Record<string, never>;
  buy: { itemId: string };
  equip: { itemId: string | null; slot?: CosmeticSlot };
  postcard: { targetId: string; template: CardTemplate; caption?: string };
  mail_read: { mailId: string };
  mail_preferences: { allowPostcards: boolean };
  gift_send: { targetId: string; itemId: string; caption?: string };
  gift_open: { giftId: string };
  gift_preferences: { allowGifts: boolean };
  notifications_read: Record<string, never>;
  contest_enter: { contestId: string; photoId: string; caption?: string };
  contest_vote: { contestId: string; entryId: string };
};

export const journalKinds = ['note', 'leaf', 'bloom', 'light', 'leaves', 'repot', 'fertilize', 'watering'] as const;
export type JournalKind = (typeof journalKinds)[number];
export const personalities = ['philosopher', 'restless', 'sleepy', 'grumpy', 'artist'] as const;
export type Personality = (typeof personalities)[number];
export const cardTemplates: readonly CardTemplate[] = ['sunshine', 'thanks', 'leaf', 'bloom', 'birthday'];

type GameResult = { ok: true; xp?: number; coins?: number; id?: string };

export function useGameSnapshot(client: SupabaseClient, plantId?: string) {
  const load = useCallback(() => plantId
    ? readResult<GameSnapshot>(client.rpc('bv_game_snapshot', { p_plant_id: plantId }))
    : Promise.resolve(null), [client, plantId]);
  return useOnlineQuery(plantId ?? '', load);
}

export function useGameAction(client: SupabaseClient, plantId?: string) {
  const feedback = useRoomFeedback();
  const action = useOnlineAction();
  const request = useRef<{ key: string; id: string } | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  async function submit<K extends keyof GameAction>(name: K, payload: GameAction[K]): Promise<GameResult | undefined> {
    if (!plantId) return;
    let result: GameResult | undefined;
    await action.run(async () => {
      setErrorCode(null);
      const key = JSON.stringify([plantId, name, payload]);
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      const response = await client.rpc('bv_game_action', {
        p_action: name, p_plant_id: plantId, p_request_id: request.current.id, p_payload: payload,
      });
      if (response.error) setErrorCode(response.error.code || null);
      result = await readResult<GameResult>(Promise.resolve(response));
      request.current = null;
      const interaction = confirmedRoomInteraction(name, payload);
      if (result.ok && name === 'care') pilotEvent('first_care_confirmed');
      if (result.ok && interaction) feedback.publish(plantId, interaction);
    });
    return result;
  }

  return { ...action, errorCode, submit };
}
