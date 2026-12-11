import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import {
  initialMonsteraState, monsteraReducer, playbackTime, scheduledTime, setPlaybackRunning, stoppedClock,
} from './state';
import type { Emotion, Gaze, Interaction, Locale } from './types';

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
  lastGazeAt: number;
};

function isPaused(runtime: Runtime) {
  return runtime.hidden || runtime.userPaused;
}

function elapsed(runtime: Runtime) {
  return playbackTime(runtime.clock, performance.now());
}

function entropy() {
  return Math.random();
}

export function useMonstera(locale: Locale) {
  const [state, dispatch] = useReducer(monsteraReducer, initialMonsteraState);
  const [hidden, setHidden] = useState(tabHidden);
  const [userPaused, setUserPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [lessMotion, setLessMotion] = useState(false);
  const systemReducedMotion = useSyncExternalStore(subscribeMotionPreference, systemMotionPreference, () => false);
  const reducedMotion = lessMotion || systemReducedMotion;
  const runtime = useRef<Runtime>({
    clock: stoppedClock, hidden: false, hiddenSince: null, userPaused: false, muted: false, lastGazeAt: -Infinity,
  });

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
        dispatch(session.userPaused
          ? { type: 'discard', now: at, entropy: entropy() }
          : { type: 'react', event: 'return', now: at, entropy: entropy(), speak: !session.muted, replace: true });
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    const introduction = window.setTimeout(() => {
      if (!isPaused(session)) {
        dispatch({ type: 'react', event: 'greeting', now: elapsed(session), entropy: entropy(), speak: !session.muted });
      }
    }, 55);
    return () => {
      window.clearTimeout(introduction);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      session.clock = setPlaybackRunning(session.clock, false, performance.now());
    };
  }, []);

  useEffect(() => {
    if (hidden || userPaused) return;
    const deadline = scheduledTime(state, !reducedMotion);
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
      dispatch({ type: 'advance', now, entropy: entropy(), idleMotion: !reducedMotion });
    }
    return () => window.clearTimeout(timeout);
  }, [state, hidden, userPaused, reducedMotion]);

  function react(event: Interaction, leafId?: string) {
    const session = runtime.current;
    if (isPaused(session)) return;
    dispatch({ type: 'react', event, leafId, now: elapsed(session), entropy: entropy(), speak: !session.muted });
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
  }

  function toggleMuted() {
    const session = runtime.current;
    session.muted = !session.muted;
    if (session.muted) dispatch({ type: 'silence', now: elapsed(session) });
    setMuted(session.muted);
  }

  function toggleReducedMotion() {
    if (!systemReducedMotion) setLessMotion((value) => !value);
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
    speech: showingLine?.[locale] ?? null,
    speechId: showingLine?.id ?? null,
    paused: userPaused,
    motionPaused: userPaused || hidden,
    canWelcomeVisitor: phase.kind === 'idle' && !userPaused && !hidden,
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
