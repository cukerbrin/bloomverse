import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { CompanionRig } from './CompanionRig';
import { MonsteraRig } from './MonsteraRig';
import { ORIGINAL_VISITOR_ANCHORS } from './originalRig';
import { useMonstera } from './useMonstera';
import { useVisitors } from './useVisitors';
import { VisitorArt } from './VisitorArt';
import { useRoomFeedback, type RoomReaction } from './roomFeedback';
import type { CharacterId, Locale } from './types';
import './visitors.css';
import './room-companion.css';

type Props = {
  plantId: string; character: CharacterId; name: string; locale: Locale; touchLabel: string;
  badge?: ReactNode; badgeClass?: string; pot?: string; suspended?: boolean; decorative?: boolean;
  reaction?: RoomReaction; onTouch?: () => void;
  children: (view: { art: ReactNode; speech: string | null; controls: ReactNode; speaking: boolean; confirmed: boolean; muted: boolean }) => ReactNode;
};

// The caller keys this by real plant identity, not only avatar: no state leaks between two ficuses.
export function RoomCompanion({ plantId, character, name, locale, touchLabel, badge, badgeClass = '', pot, suspended = false, decorative = false, reaction, onTouch, children }: Props) {
  const feedback = useRoomFeedback();
  const pet = useMonstera(locale, character, 'native', {
    ...feedback.preferences, suspended,
    onPausedChange: value => feedback.prefer('userPaused', value),
    onMutedChange: value => feedback.prefer('muted', value),
    onLessMotionChange: value => feedback.prefer('lessMotion', value),
  });
  const event = reaction ?? (decorative ? undefined : feedback.pending[plantId]);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!event || event.id === last.current || pet.motionPaused) return;
    last.current = event.id;
    if (reaction || Date.now() - event.at < 120_000) pet.react(event.interaction);
    if (!reaction) feedback.acknowledge(plantId, event.id);
  }, [event, pet, reaction, feedback, plantId]);
  const visitors = useVisitors({ paused: pet.motionPaused || decorative, reducedMotion: pet.reducedMotion,
    canLand: pet.canWelcomeVisitor && !decorative, onLand: kind => pet.react('visitor', undefined, kind) });
  const guest = visitors.visitor;
  const anchor = character === 'monti' ? { x: 435, y: 310 } : ORIGINAL_VISITOR_ANCHORS[character];
  const guestArt = guest && <g data-testid="greenhouse-visitor" data-kind={guest.kind} data-phase={guest.phase} data-paused={pet.motionPaused} data-reduced-motion={pet.reducedMotion || guest.still} aria-hidden="true">
    <VisitorArt kind={guest.kind} phase={guest.phase} paused={pet.motionPaused} reducedMotion={pet.reducedMotion || guest.still}/>
  </g>;
  const Rig = character === 'monti' ? MonsteraRig : CompanionRig;
  const art = <div className="room-companion-art" data-testid="room-companion" data-character={character} data-plant-id={plantId} data-pot={pot} data-emotion={pet.emotion} inert={decorative || undefined} aria-hidden={decorative || undefined}>
    <Rig character={character === 'monti' ? 'fred' : character} emotion={pet.emotion} talking={pet.talking} blinking={pet.blinking}
      gaze={pet.gaze} activeLeaf={pet.activeLeaf} responseKey={pet.responseKey} paused={pet.motionPaused} reducedMotion={pet.reducedMotion}
      accessory={false} locale={locale} touchLabel={touchLabel}
      onTouch={part => { pet.react('touch', part); onTouch?.(); }} onGaze={pet.setGaze}
      visitor={guest?.phase === 'landed' ? guestArt : undefined}
      flyingVisitor={guest && guest.phase !== 'landed' ? <g key={`${guest.id}-${guest.phase}`} className="greenhouse-visitor-flight" data-phase={guest.phase} data-kind={guest.kind}
        style={guest.kind !== 'firefly' ? { '--visitor-stop-x': `${anchor.x}px`, '--visitor-stop-y': `${anchor.y}px` } as CSSProperties : undefined}
        data-paused={pet.motionPaused} data-reduced-motion={pet.reducedMotion || guest.still}>{guestArt}</g> : undefined}/>
    {badge && <span className={`room-companion-decoration ${badgeClass}`} aria-hidden="true">{badge}</span>}
  </div>;
  const ru = locale === 'ru';
  const controls = <details className="room-companion-controls">
    <summary>{ru ? 'Настроение и анимация' : 'Mood & motion'}</summary>
    <div role="group" aria-label={ru ? `Анимация: ${name}` : `Animation: ${name}`}>
      <button type="button" onClick={pet.togglePause}>{pet.paused ? (ru ? 'Продолжить' : 'Resume') : (ru ? 'Пауза' : 'Pause')}</button>
      <button type="button" disabled={pet.paused} onClick={pet.toggleSleep}>{pet.emotion === 'sleeping' ? (ru ? 'Разбудить' : 'Wake up') : (ru ? 'Уложить спать' : 'Sleep')}</button>
      <button type="button" aria-pressed={!pet.muted} onClick={pet.toggleMuted}>{ru ? 'Реплики' : 'Dialogue'}</button>
      <button type="button" aria-pressed={pet.reducedMotion} disabled={pet.systemReducedMotion} onClick={pet.toggleReducedMotion}>{ru ? 'Меньше движения' : 'Less motion'}</button>
      <button type="button" disabled={pet.motionPaused || Boolean(guest)} onClick={() => visitors.invite()}>{ru ? 'Позвать гостя' : 'Invite a visitor'}</button>
    </div>
    <p>{ru ? 'Бабочки, божьи коровки, стрекозы и светлячки иногда заглядывают по одному.' : 'Butterflies, ladybugs, dragonflies and fireflies occasionally drop by, one at a time.'}</p>
  </details>;
  return children({ art, speech: pet.speech, speaking: pet.talking, confirmed: pet.confirmed, muted: pet.muted, controls });
}
