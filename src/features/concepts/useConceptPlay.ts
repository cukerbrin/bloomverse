import { useState } from 'react';
import { characters, messages, type ConceptId, type PanelId } from './conceptFixtures';

export function useConceptPlay(variant: ConceptId) {
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [greetings, setGreetings] = useState(0);
  const [liked, setLiked] = useState(false);
  const [friendReaction, setFriendReaction] = useState(false);
  const [readMail, setReadMail] = useState<number[]>([]);
  const [giftOpened, setGiftOpened] = useState(false);
  const [checked, setChecked] = useState(false);
  const [equipped, setEquipped] = useState(0);

  function markRead(index: number) {
    setReadMail((read) => read.includes(index) ? read : [...read, index]);
  }

  function cycleDecor() {
    setEquipped((previous) => (previous + 1) % (giftOpened ? 3 : 2));
  }

  return {
    character: characters[variant], panel, open: setPanel, close: () => setPanel(null), greetings,
    greet: () => setGreetings((count) => count + 1),
    liked, like: () => setLiked((value) => !value), friendReaction, reactToFriend: () => setFriendReaction((value) => !value),
    readMail, unread: messages.length - readMail.length, markRead, giftOpened,
    openGift: () => setGiftOpened(true), checked, markChecked: () => setChecked(true),
    equipped, equip: setEquipped, cycleDecor,
  };
}

export type ConceptPlay = ReturnType<typeof useConceptPlay>;
