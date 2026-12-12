import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import {
  createMonsteraState, monsteraReducer, playbackTime, scheduledTime, setPlaybackRunning, stoppedClock,
} from './state';
import type { CharacterId, Emotion, Gaze, Interaction, Locale, PersonalityId } from './types';
import type { VisitorKind } from './visitors';

const mediaQuery = '(prefers-reduced-motion: reduce)';
const returnThreshold = 30_000;
const centeredGaze: Gaze = { x: 0, y: 0 };

function reducedMotionQuery() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(mediaQuery) : null;
}

function systemMotionPreference() {
  return reducedMotionQuery()?.matches ?? false;
}

function subscribeMotionPreference(notify: () => void) {
  const query = reducedMotionQuery();
  query?.addEventListener('change', notify);
  return () => query?.removeEventListener('change', notify);
}

function tabHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

type Runtime = {
  clock: typeof stoppedClock;
  hidden: boolean;
  hiddenSince: number | null;
  userPaused: boolean;
  muted: boolean;
  lessMotion: boolean;
  lastGazeAt: number;
  suspended: boolean;
};

export interface MonsteraControls {
  suspended?: boolean;
  muted?: boolean;
  lessMotion?: boolean;
  userPaused?: boolean;
  onMutedChange?(value: boolean): void;
  onLessMotionChange?(value: boolean): void;
  onPausedChange?(value: boolean): void;
}

function isPaused(runtime: Runtime) {
  return runtime.hidden || runtime.userPaused || runtime.suspended;
}

function elapsed(runtime: Runtime) {
  return playbackTime(runtime.clock, performance.now());
}

function entropy() {
  return Math.random();
}

export function useMonstera(locale: Locale, character: CharacterId = 'monti', personality: PersonalityId = 'native', controls?: MonsteraControls) {
  const [state, dispatch] = useReducer(monsteraReducer, { character, personality }, (identity) =>
    createMonsteraState(identity.character, identity.personality),
  );
  const [hidden, setHidden] = useState(tabHidden);
  const [userPaused, setUserPaused] = useState(controls?.userPaused ?? false);
  const [muted, setMuted] = useState(controls?.muted ?? false);
  const [lessMotion, setLessMotion] = useState(controls?.lessMotion ?? false);
  const systemReducedMotion = useSyncExternalStore(subscribeMotionPreference, systemMotionPreference, () => false);
  const suspended = controls?.suspended ?? false;
  const reducedMotion = lessMotion || systemReducedMotion;
  const idleSpeech = !muted && !reducedMotion;
  const runtime = useRef<Runtime>({
    clock: stoppedClock, hidden: false, hiddenSince: null, userPaused, muted, lessMotion, lastGazeAt: -Infinity, suspended,
  });

  useEffect(() => {
    const session = runtime.current;
    session.suspended = suspended;
    session.clock = setPlaybackRunning(session.clock, !isPaused(session), performance.now());
  }, [suspended]);

  useEffect(() => {
    const session = runtime.current;
    const started = performance.now();
    session.hidden = tabHidden();
    session.hiddenSince = session.hidden ? started : null;
    session.clock = setPlaybackRunning(session.clock, !isPaused(session), started);

    function onVisibilityChange() {
      const nextHidden = tabHidden();
      if (nextHidden === session.hidden) return;
      const now = performance.now();
      const cameBack = !nextHidden && session.hiddenSince !== null && now - session.hiddenSince >= returnThreshold;
      session.hidden = nextHidden;
      session.hiddenSince = nextHidden ? now : null;
      session.clock = setPlaybackRunning(session.clock, !isPaused(session), now);
      setHidden(nextHidden);
      if (cameBack) {
        const at = elapsed(session);
        dispatch(isPaused(session)
          ? { type: 'discard', now: at, entropy: entropy() }
          : { type: 'react', event: 'return', now: at, entropy: entropy(), speak: !session.muted, replace: true });
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    const introduction = isPaused(session) ? null : window.setTimeout(() => {
      if (!isPaused(session)) {
        dispatch({ type: 'react', event: 'greeting', now: elapsed(session), entropy: entropy(), speak: !session.muted });
      }
    }, 55);
    return () => {
      if (introduction !== null) window.clearTimeout(introduction);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      session.clock = setPlaybackRunning(session.clock, false, performance.now());
    };
  }, []);

  useEffect(() => {
    if (hidden || userPaused || suspended) return;
    const deadline = scheduledTime(state, !reducedMotion, idleSpeech);
    if (deadline === null) return;
    const dueAt = deadline;
    const session = runtime.current;
    let timeout = window.setTimeout(tick, Math.max(1, Math.ceil(dueAt - elapsed(session))));
    function tick() {
      if (isPaused(session)) return;
      const now = elapsed(session);
      if (now < dueAt) {
        timeout = window.setTimeout(tick, Math.max(1, Math.ceil(dueAt - now)));
        return;
      }
      dispatch({ type: 'advance', now, entropy: entropy(), idleMotion: !reducedMotion, idleSpeech: idleSpeech && !session.muted });
    }
    return () => window.clearTimeout(timeout);
  }, [state, hidden, userPaused, suspended, reducedMotion, idleSpeech]);

  function react(event: Interaction, leafId?: string, visitorKind?: VisitorKind) {
    const session = runtime.current;
    if (isPaused(session)) return;
    dispatch({ type: 'react', event, leafId, visitorKind, now: elapsed(session), entropy: entropy(), speak: !session.muted });
  }

  function showEmotion(emotion: Emotion) {
    const session = runtime.current;
    if (isPaused(session)) return;
    dispatch({ type: 'preview', emotion, now: elapsed(session), entropy: entropy(), speak: !session.muted });
  }

  function setGaze(gaze: Gaze) {
    const session = runtime.current;
    if (isPaused(session) || reducedMotion) return;
    const at = elapsed(session);
    if ((gaze.x !== 0 || gaze.y !== 0) && at - session.lastGazeAt < 28) return;
    session.lastGazeAt = at;
    dispatch({ type: 'gaze', gaze, now: at });
  }

  function toggleSleep() {
    const session = runtime.current;
    if (!isPaused(session)) dispatch({ type: 'sleep', now: elapsed(session) });
  }

  function togglePause() {
    const session = runtime.current;
    session.userPaused = !session.userPaused;
    session.clock = setPlaybackRunning(session.clock, !isPaused(session), performance.now());
    setUserPaused(session.userPaused);
    controls?.onPausedChange?.(session.userPaused);
  }

  function toggleMuted() {
    const session = runtime.current;
    session.muted = !session.muted;
    const now = elapsed(session);
    if (session.muted) dispatch({ type: 'silence', now });
    dispatch({ type: 'defer-idle', now, entropy: entropy() });
    setMuted(session.muted);
    controls?.onMutedChange?.(session.muted);
  }

  function toggleReducedMotion() {
    if (!systemReducedMotion) {
      const session = runtime.current;
      session.lessMotion = !session.lessMotion;
      dispatch({ type: 'defer-idle', now: elapsed(session), entropy: entropy() });
      setLessMotion(session.lessMotion);
      controls?.onLessMotionChange?.(session.lessMotion);
    }
  }

  const { phase } = state;
  const showingLine = phase.kind === 'reaction' && phase.stage !== 'pose' && !muted ? phase.line : null;
  return {
    emotion: phase.kind === 'reaction' ? phase.emotion : phase.kind,
    talking: Boolean(showingLine && phase.kind === 'reaction' && phase.stage === 'speech'),
    blinking: !reducedMotion && state.blinkUntil !== null,
    gaze: reducedMotion ? centeredGaze : state.gaze,
    activeLeaf: phase.kind === 'reaction' ? phase.leafId : null,
    responseKey: state.reactionSequence,
    confirmed: phase.kind === 'reaction' && ['photo', 'care', 'bloom', 'new-leaf'].includes(phase.source ?? ''),
    speech: showingLine?.[locale] ?? null,
    speechId: showingLine?.id ?? null,
    paused: userPaused,
    motionPaused: userPaused || hidden || suspended,
    canWelcomeVisitor: phase.kind === 'idle' && !userPaused && !hidden && !suspended,
    reducedMotion,
    systemReducedMotion,
    muted,
    accessory: state.accessory,
    react,
    setGaze,
    toggleSleep,
    togglePause,
    toggleMuted,
    toggleReducedMotion,
    showEmotion,
  };
}
