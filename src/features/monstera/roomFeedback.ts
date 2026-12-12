import { createContext, useContext } from 'react';
import type { Interaction } from './types';

export type RoomReaction = { id: string; interaction: Interaction; at: number };
export type RoomPreferences = { muted: boolean; lessMotion: boolean; userPaused: boolean };
export const roomPreferences: RoomPreferences = { muted: false, lessMotion: false, userPaused: false };
export const RoomFeedbackContext = createContext<{
  pending: Record<string, RoomReaction>;
  publish: (plantId: string, interaction: Interaction, resultId?: string) => void;
  acknowledge: (plantId: string, eventId: string) => void;
  preferences: RoomPreferences;
  prefer: (key: keyof RoomPreferences, value: boolean) => void;
}>({ pending: {}, publish: () => {}, acknowledge: () => {}, preferences: roomPreferences, prefer: () => {} });

export const useRoomFeedback = () => useContext(RoomFeedbackContext);

// Only confirmed actions enter this cosmetic queue. No scores, notes, credentials or photos.
export function confirmedRoomInteraction(action: string, payload: Record<string, unknown>): Interaction | undefined {
  if (action === 'care') return 'care';
  if (action === 'equip' && typeof payload.itemId === 'string') return 'accessory';
  if (action === 'package' || action === 'gift_open') return 'accessory';
  if (action === 'journal' && payload.kind === 'leaf') return 'new-leaf';
  if (action === 'journal' && payload.kind === 'bloom') return 'bloom';
  return undefined;
}
