import { act, renderHook } from '@testing-library/react';
import { createElement, StrictMode, type PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseLine, dialogue } from '../src/features/monstera/dialogue';
import {
  initialMonsteraState, monsteraReducer, playbackTime, scheduledTime, setPlaybackRunning,
  stoppedClock, type MonsteraState,
} from '../src/features/monstera/state';
import type { Interaction } from '../src/features/monstera/types';
import { useMonstera } from '../src/features/monstera/useMonstera';

function react(state: MonsteraState, event: Interaction, now = 0, options: { leafId?: string; replace?: boolean } = {}) {
  return monsteraReducer(state, { type: 'react', event, now, entropy: .5, speak: true, ...options });
}

function advance(state: MonsteraState, now = scheduledTime(state, true) ?? 0, entropy = .5, idleMotion = true) {
  return monsteraReducer(state, { type: 'advance', now, entropy, idleMotion });
}

describe('Monstera reactions', () => {
  it('interrupts a greeting for an explicit touch, then keeps a celebration ahead of subsequent touches', () => {
    const greeting = react(initialMonsteraState, 'greeting');
    const touched = react(greeting, 'touch', 220, { leafId: 'right' });
    expect(touched.phase).toMatchObject({ emotion: 'touch', leafId: 'right' });
    const celebration = react(touched, 'new-leaf', 310);
    expect(celebration.phase).toMatchObject({ emotion: 'new-leaf', leafId: null });
    expect(react(celebration, 'touch', 930, { leafId: 'left' })).toBe(celebration);
  });

  it('keeps an accessory selection responsive during a higher-priority reaction', () => {
    const active = react(initialMonsteraState, 'new-leaf');
    const accessory = react(active, 'accessory', 60);
    expect(accessory.accessory).toBe(true);
    expect(accessory.phase).toBe(active.phase);
    expect(react(accessory, 'accessory', 70).accessory).toBe(false);
  });

  it('debounces repeated touches and allows the next leaf after its cooldown', () => {
    const first = react(initialMonsteraState, 'touch', 1, { leafId: 'left' });
    expect(react(first, 'touch', 300, { leafId: 'right' })).toBe(first);
    expect(react(first, 'touch', 565, { leafId: 'right' }).phase).toMatchObject({ leafId: 'right' });
  });

  it('targets the hero leaf by default and issues a new key for an accepted repeat on the same leaf', () => {
    const first = react(initialMonsteraState, 'touch', 0);
    expect(first.phase).toMatchObject({ leafId: 'hero' });
    expect(first.reactionSequence).toBe(1);

    expect(react(first, 'touch', 549).reactionSequence).toBe(1);
    const repeat = react(first, 'touch', 550, { leafId: 'hero' });
    expect(repeat.phase).toMatchObject({ leafId: 'hero' });
    expect(repeat.reactionSequence).toBe(2);
  });

  it('bounds dialogue and leaves a short subtitle hold with no talking', () => {
    const pose = react(initialMonsteraState, 'greeting');
    expect(pose.phase).toMatchObject({ kind: 'reaction', stage: 'pose' });
    const speech = advance(pose);
    expect(speech.phase).toMatchObject({ stage: 'speech', line: { id: expect.stringMatching(/^greeting-/) } });
    const hold = advance(speech);
    expect(hold.phase).toMatchObject({ stage: 'settle' });
    expect(advance(hold).phase).toEqual({ kind: 'idle' });
  });

  it('allows a new physical reaction during the global speech cooldown', () => {
    const greeting = advance(react(initialMonsteraState, 'greeting'));
    const care = react(greeting, 'care', 930);
    expect(care.phase).toMatchObject({ emotion: 'joy', stage: 'settle', line: null });
    expect(advance(care).phase).toEqual({ kind: 'idle' });
  });

  it('wakes for direct input, retains only the strongest pending reaction and stays asleep on a passive return', () => {
    const sleeping = monsteraReducer(initialMonsteraState, { type: 'sleep', now: 0 });
    expect(scheduledTime(sleeping, true)).toBeNull();
    expect(react(sleeping, 'return', 100, { replace: true })).toBe(sleeping);
    const waking = react(sleeping, 'touch', 100, { leafId: 'left' });
    expect(waking.phase).toMatchObject({ kind: 'waking', pending: { event: 'touch' } });
    const waiting = react(waking, 'care', 140);
    expect(react(waiting, 'touch', 200)).toBe(waiting);
    expect(advance(waiting).phase).toMatchObject({ kind: 'reaction', emotion: 'joy', leafId: null });
  });

  it('replaces stale awake reactions after a long absence and discards them when the user kept pause enabled', () => {
    const active = advance(react(initialMonsteraState, 'new-leaf'));
    const returned = react(active, 'return', 2_000, { replace: true });
    expect(returned.phase).toMatchObject({ emotion: 'greeting', leafId: null });
    expect(monsteraReducer(active, { type: 'discard', now: 2_000, entropy: .9 }).phase.kind).toBe('idle');
  });

  it('does not revive a spoken line after muting it', () => {
    const speech = advance(react(initialMonsteraState, 'photo'));
    const silenced = monsteraReducer(speech, { type: 'silence', now: 810 });
    expect(silenced.phase).toMatchObject({ stage: 'settle', line: null });
    expect(advance(silenced).phase.kind).toBe('idle');
  });
});

describe('idle timing and pausing', () => {
  it('varies idle intervals, keeps idle silent and stops idle timing in reduced-motion mode', () => {
    const blink = advance(initialMonsteraState);
    expect(blink.blinkUntil).not.toBeNull();
    const early = advance(blink, 2_825, .08);
    const late = advance(blink, 2_825, .82);
    expect(late.nextBlinkAt).toBeGreaterThan(early.nextBlinkAt);
    expect(advance(early, early.nextGazeAt, .65)).toMatchObject({ phase: { kind: 'idle' }, recentLines: [] });
    expect(scheduledTime(initialMonsteraState, false)).toBeNull();
    expect(advance(initialMonsteraState, 10_000, .5, false)).toBe(initialMonsteraState);
  });

  it('keeps the remaining active interval frozen for the entire pause', () => {
    const started = setPlaybackRunning(stoppedClock, true, 50);
    const paused = setPlaybackRunning(started, false, 300);
    expect(playbackTime(paused, 30_300)).toBe(250);
    const resumed = setPlaybackRunning(paused, true, 30_300);
    expect(playbackTime(resumed, 30_425)).toBe(375);
  });
});

describe('scripted localization', () => {
  it('has distinct localized pairs in all seven contexts', () => {
    const all = Object.values(dialogue).flat();
    expect(all.length).toBeGreaterThanOrEqual(50);
    expect(new Set(all.map(([en]) => en)).size).toBe(all.length);
    expect(new Set(all.map(([, ru]) => ru)).size).toBe(all.length);
    expect(Object.values(dialogue).every((lines) => lines.length >= 7)).toBe(true);
    expect(all.every(([en, ru]) => /[a-z]/i.test(en) && /[а-яё]/i.test(ru))).toBe(true);
  });

  it('uses every fresh line before repeating and avoids the four most recent lines after exhaustion', () => {
    const recent: string[] = [];
    for (let index = 0; index < dialogue.touch.length; index += 1) {
      const line = chooseLine('touch', recent, 0);
      expect(recent).not.toContain(line.id);
      recent.push(line.id);
    }
    expect(recent.slice(-4)).not.toContain(chooseLine('touch', recent, 0).id);
  });
});

describe('Monstera playback lifecycle', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function Strict({ children }: PropsWithChildren) {
    return createElement(StrictMode, null, children);
  }

  function tick(ms: number) {
    act(() => { vi.advanceTimersByTime(ms); });
  }

  it('starts a single greeting in Strict Mode, holds the pose while paused, and cleans up on unmount', () => {
    const { result, unmount } = renderHook(() => useMonstera('en'), { wrapper: Strict });
    tick(56);
    expect(result.current.emotion).toBe('greeting');
    expect(vi.getTimerCount()).toBe(1);

    act(() => result.current.togglePause());
    expect(result.current.paused).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    tick(3_000);
    expect(result.current.speech).toBeNull();

    act(() => result.current.togglePause());
    tick(805);
    expect(result.current.speechId).toMatch(/^greeting-/);
    expect(result.current.talking).toBe(true);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops background playback and replaces an unfinished action with a return greeting', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const { result, unmount } = renderHook(() => useMonstera('ru'), { wrapper: Strict });
    tick(56);
    act(() => result.current.react('photo'));
    expect(result.current.emotion).toBe('surprised');
    tick(705);
    expect(result.current.speechId).toMatch(/^photo-/);

    visibility.mockReturnValue('hidden');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.motionPaused).toBe(true);
    expect(result.current.paused).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    tick(30_100);
    expect(result.current.speechId).toMatch(/^photo-/);

    visibility.mockReturnValue('visible');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.motionPaused).toBe(false);
    expect(result.current.emotion).toBe('greeting');
    expect(result.current.speech).toBeNull();
    tick(805);
    expect(result.current.speechId).toMatch(/^return-/);
    unmount();
  });
});
