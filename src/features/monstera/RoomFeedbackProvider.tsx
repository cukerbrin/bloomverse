import { useCallback, useRef, useState, type ReactNode } from 'react';
import { RoomFeedbackContext, roomPreferences, type RoomPreferences, type RoomReaction } from './roomFeedback';
import type { Interaction } from './types';

export function RoomFeedbackProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Record<string, RoomReaction>>({});
  const [preferences, setPreferences] = useState(roomPreferences);
  const receipts = useRef<string[]>([]);
  const publish = useCallback((plantId: string, interaction: Interaction, resultId?: string) => {
    if (resultId) {
      const key = JSON.stringify([plantId, interaction, resultId]);
      if (receipts.current.includes(key)) return;
      receipts.current = [...receipts.current.slice(-63), key];
    }
    const at = Date.now();
    const event = { id: crypto.randomUUID(), interaction, at };
    setPending(current => ({ ...Object.fromEntries(Object.entries(current).filter(([key, value]) => key !== plantId && at - value.at < 120_000).slice(-19)), [plantId]: event }));
  }, []);
  const acknowledge = useCallback((plantId: string, eventId: string) => setPending(current => {
    if (current[plantId]?.id !== eventId) return current;
    const next = { ...current };
    delete next[plantId];
    return next;
  }), []);
  const prefer = useCallback((key: keyof RoomPreferences, value: boolean) => setPreferences(current => ({ ...current, [key]: value })), []);
  return <RoomFeedbackContext.Provider value={{ pending, publish, acknowledge, preferences, prefer }}>{children}</RoomFeedbackContext.Provider>;
}
