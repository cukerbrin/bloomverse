import { useEffect, useReducer, useRef } from 'react';
import { playbackTime, setPlaybackRunning, stoppedClock } from './state';
import { createVisitorSchedule, nextVisitorDeadline, visitorReducer, type VisitorKind } from './visitors';

type VisitorOptions = { paused: boolean; reducedMotion: boolean; canLand: boolean; onLand: (kind: VisitorKind) => void };

export function useVisitors({ paused, reducedMotion, canLand, onLand }: VisitorOptions) {
  const [schedule, dispatch] = useReducer(visitorReducer, undefined, () => createVisitorSchedule(Math.random()));
  const clock = useRef(stoppedClock);
  const lastLanding = useRef(0);
  const deadline = nextVisitorDeadline(schedule, reducedMotion);
  const timingActive = !paused && deadline !== null;
  const { visitor } = schedule;

  useEffect(() => {
    clock.current = setPlaybackRunning(clock.current, timingActive, performance.now());
    return () => {
      clock.current = setPlaybackRunning(clock.current, false, performance.now());
    };
  }, [timingActive]);

  useEffect(() => {
    if (paused || deadline === null) return;
    const dueAt = deadline;
    let timer = window.setTimeout(tick, delay());
    function delay() {
      return Math.max(1, Math.ceil(dueAt - playbackTime(clock.current, performance.now())));
    }
    function tick() {
      const now = playbackTime(clock.current, performance.now());
      if (now < dueAt) timer = window.setTimeout(tick, delay());
      else dispatch({ type: 'advance', now, entropy: Math.random(), canLand, reducedMotion });
    }
    return () => window.clearTimeout(timer);
  }, [deadline, paused, canLand, reducedMotion]);

  useEffect(() => {
    // Fireflies pass overhead; acknowledge them at the turn of their flight.
    const encounter = visitor?.phase === 'landed' || (visitor?.kind === 'firefly' && (visitor.phase === 'departing' || visitor.still));
    if (!visitor || !encounter || visitor.id === lastLanding.current) return;
    lastLanding.current = visitor.id;
    if (!paused && canLand) onLand(visitor.kind);
  }, [visitor, paused, canLand, onLand]);

  function invite(kind?: VisitorKind) {
    if (!paused) dispatch({
      type: 'invite', kind, now: playbackTime(clock.current, performance.now()),
      entropy: Math.random(), canLand, reducedMotion,
    });
  }

  return { visitor, invite };
}
