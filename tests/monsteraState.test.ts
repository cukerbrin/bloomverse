import { act, renderHook } from '@testing-library/react';
import { createElement, StrictMode, type PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseLine, dialogue } from '../src/features/monstera/dialogue';
import { nativeDialogues, selectPersonalityLine } from '../src/features/monstera/personalities';
import {
  createMonsteraState, initialMonsteraState, monsteraReducer, playbackTime, scheduledTime, setPlaybackRunning,
  stoppedClock, type MonsteraState,
} from '../src/features/monstera/state';
import type { CharacterId, Interaction } from '../src/features/monstera/types';
import type { VisitorKind } from '../src/features/monstera/visitors';
import { useMonstera } from '../src/features/monstera/useMonstera';

function react(state: MonsteraState, event: Interaction, now = 0, options: { leafId?: string; replace?: boolean; entropy?: number; speak?: boolean; visitorKind?: VisitorKind } = {}) {
  return monsteraReducer(state, { type: 'react', event, now, entropy: .5, speak: true, ...options });
}

function advance(state: MonsteraState, now = scheduledTime(state, true) ?? 0, entropy = .5, idleMotion = true) {
  return monsteraReducer(state, { type: 'advance', now, entropy, idleMotion });
}

describe('Monstera reactions', () => {
  it('interrupts a greeting for an explicit touch, then keeps a celebration ahead of subsequent touches', () => {
    const greeting = react(initialMonsteraState, 'greeting');
    const touched = react(greeting, 'touch', 220, { leafId: 'right' });
    expect(touched.phase).toMatchObject({ emotion: 'joy', leafId: 'right' });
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
    const briefTap = react(first, 'touch', 300, { leafId: 'right' });
    expect(briefTap.phase).toBe(first.phase);
    expect(briefTap.reactionSequence).toBe(first.reactionSequence);
    expect(react(briefTap, 'touch', 565, { leafId: 'right' }).phase).toMatchObject({ leafId: 'right' });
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

  it('matches affectionate, joyful and laughing whole-plant poses to distinct touch dialogue', () => {
    const gentle = react(initialMonsteraState, 'touch', 0, { entropy: .2 });
    const joy = react(initialMonsteraState, 'touch', 0, { entropy: .59 });
    const laugh = react(initialMonsteraState, 'touch', 0, { entropy: .86 });
    expect(gentle.phase).toMatchObject({ emotion: 'touch', line: { id: expect.stringMatching(/^touch-[12]$/) } });
    expect(joy.phase).toMatchObject({ emotion: 'joy', line: { id: expect.stringMatching(/^touch-[34]$/) } });
    expect(laugh.phase).toMatchObject({ emotion: 'laughing', line: { id: expect.stringMatching(/^touch-[56]$/) } });
  });

  it('responds to a short tap burst with one soft boundary and resumes affection after a brief rest', () => {
    const first = react(initialMonsteraState, 'touch', 0, { entropy: .3 });
    const second = react(first, 'touch', 100, { entropy: .3 });
    const third = react(second, 'touch', 200, { entropy: .3 });
    const boundary = react(third, 'touch', 320, { entropy: .3 });
    expect(boundary.phase).toMatchObject({ emotion: 'annoyed', line: { id: expect.stringMatching(/^touch-[78]$/) } });
    expect(boundary.reactionSequence).toBe(first.reactionSequence + 1);
    expect(react(boundary, 'touch', 480)).toBe(boundary);
    expect(react(boundary, 'touch', 1_900)).toBe(boundary);
    expect(react(boundary, 'touch', 2_040, { entropy: .99 }).phase).toMatchObject({ emotion: 'laughing' });
  });

  it('welcomes successive visitors while awake and idle and debounces duplicate landings', () => {
    const visitor = react(initialMonsteraState, 'visitor', 0, { entropy: .1, speak: false });
    expect(visitor.phase).toMatchObject({ emotion: 'thinking', line: null, leafId: null });
    const care = react(visitor, 'care', 230);
    expect(care.phase).toMatchObject({ emotion: 'joy' });
    expect(react(care, 'visitor', 300)).toBe(care);
    const idle = advance(visitor);
    expect(react(idle, 'visitor', 2_999)).toBe(idle);
    expect(react(idle, 'visitor', 3_000).reactionSequence).toBe(idle.reactionSequence + 1);
    expect(react(idle, 'visitor', 11_000, { entropy: .62 }).phase).toMatchObject({ emotion: 'surprised', line: null });
    const sleeping = monsteraReducer(initialMonsteraState, { type: 'sleep', now: 0 });
    expect(react(sleeping, 'visitor', 2_000)).toBe(sleeping);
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

  it('leaves time for the full quiet pet animation when muted before or during the response', () => {
    const muted = react(initialMonsteraState, 'touch', 100, { entropy: .86, speak: false });
    expect(muted.phase).toMatchObject({ emotion: 'laughing', line: null, until: 1_850 });
    expect(advance(muted, 1_749)).toBe(muted);
    expect(advance(muted, 1_850).phase.kind).toBe('idle');

    const pose = react(initialMonsteraState, 'touch', 100, { entropy: .2 });
    const silenced = monsteraReducer(pose, { type: 'silence', now: 190 });
    expect(silenced.phase).toMatchObject({ emotion: 'touch', line: null, stage: 'settle', until: 1_850 });
    expect(advance(silenced, 1_749)).toBe(silenced);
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
  it('has distinct localized pairs in all nine contexts', () => {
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
    expect(chooseLine('touch', ['touch-7', 'touch-8'], .82, 'annoyed').id).toBe('touch-7');
  });
});

describe('expanded companions and selectable personality', () => {
  const cast = ['fred', 'bella', 'spike'] as const;

  it('uses independent touch expressions and timing for the native cast', () => {
    const [fred, bella, spike] = cast.map((character) => createMonsteraState(character));
    const starts = [fred, bella, spike].map((state) => react(state, 'touch', 0, { entropy: .65 }));
    expect(starts.map((state) => state.phase)).toMatchObject([
      { emotion: 'touch', line: { id: 'fred-touch-touch-2' } },
      { emotion: 'laughing', line: { id: 'bella-touch-laughing-2' } },
      { emotion: 'joy', line: { id: 'spike-touch-joy-2' } },
    ]);
    expect(react(starts[0], 'touch', 620).reactionSequence).toBe(1);
    expect(react(starts[1], 'touch', 620).reactionSequence).toBe(2);
    expect(react(starts[2], 'touch', 620).reactionSequence).toBe(1);
    expect(new Set([fred.nextBlinkAt, bella.nextBlinkAt, spike.nextBlinkAt]).size).toBe(3);
  });

  it('provides 50 or more unique bilingual pairs per native companion across all contexts', () => {
    const allEnglish: string[] = [];
    const allRussian: string[] = [];
    for (const character of Object.keys(nativeDialogues) as (keyof typeof nativeDialogues)[]) {
      const { touch, visitor, ...ordinary } = nativeDialogues[character];
      const entries = [...Object.values(ordinary).flat(), ...Object.values(touch).flat(), ...Object.values(visitor).flat()];
      expect(Object.keys(ordinary)).toHaveLength(7);
      expect(ordinary.bloom.length).toBeGreaterThan(0);
      expect(Object.keys(touch)).toHaveLength(4);
      expect(Object.keys(visitor)).toHaveLength(5);
      expect(entries.length).toBeGreaterThanOrEqual(50);
      expect(entries.every(([en, ru]) => /[a-z]/i.test(en) && /[а-яё]/i.test(ru))).toBe(true);
      allEnglish.push(...entries.map(([en]) => en));
      allRussian.push(...entries.map(([, ru]) => ru));
    }
    expect(new Set(allEnglish).size).toBe(allEnglish.length);
    expect(new Set(allRussian).size).toBe(allRussian.length);
  });

  it('changes both the pose and line with a character and visitor kind while preserving care priority and sleep', () => {
    const visit = (character: CharacterId, visitorKind: VisitorKind) => react(
      createMonsteraState(character), 'visitor', 0, { visitorKind, entropy: .12 },
    );
    const fred = visit('fred', 'butterfly');
    const bella = visit('bella', 'butterfly');
    const spike = visit('spike', 'dragonfly');
    expect(fred.phase).toMatchObject({ emotion: 'thinking', line: { id: 'fred-visitor-butterfly-1' } });
    expect(bella.phase).toMatchObject({ emotion: 'joy', line: { id: 'bella-visitor-butterfly-1' } });
    expect(spike.phase).toMatchObject({ emotion: 'annoyed', line: { id: 'spike-visitor-dragonfly-1' } });
    expect(visit('spike', 'ladybug').phase).toMatchObject({ emotion: 'joy', line: { id: 'spike-visitor-ladybug-1' } });
    const caredFor = react(bella, 'care', 200);
    expect(react(caredFor, 'visitor', 3_200, { visitorKind: 'firefly' })).toBe(caredFor);
    const asleep = monsteraReducer(spike, { type: 'sleep', now: 400 });
    expect(react(asleep, 'visitor', 4_000, { visitorKind: 'ladybug' })).toBe(asleep);
  });

  it('selects a cheerful voice independently of the companion and keeps the touch and visitor context', () => {
    const cheerful = createMonsteraState('spike', 'cheerful');
    const native = createMonsteraState('spike', 'native');
    expect(react(cheerful, 'greeting').phase).not.toEqual(react(native, 'greeting').phase);
    const line = selectPersonalityLine({ character: 'spike', personality: 'cheerful', context: 'touch', emotion: 'annoyed', recent: [], entropy: .5 });
    expect(line).toMatchObject({ emotion: 'annoyed' });
    const visitor = selectPersonalityLine({ character: 'fred', personality: 'cheerful', context: 'visitor', visitorKind: 'firefly', recent: [], entropy: .5 });
    expect(visitor).toMatchObject({ visitorKind: 'firefly' });
  });

  it('uses the cheerful visitor expression both with a matching line and with muted text', () => {
    const cheerful = createMonsteraState('spike', 'cheerful');
    const visitorKind = 'dragonfly';
    const spoken = react(cheerful, 'visitor', 0, { visitorKind, entropy: .12 });
    expect(spoken.phase).toMatchObject({ emotion: 'surprised', line: { visitorKind, emotion: 'surprised' } });
    expect(react(cheerful, 'visitor', 0, { visitorKind, entropy: .12, speak: false }).phase).toMatchObject({
      emotion: 'surprised', line: null,
    });
    expect(react(createMonsteraState('spike'), 'visitor', 0, { visitorKind, entropy: .12 }).phase).toMatchObject({
      emotion: 'annoyed',
    });
  });

  it('only plays a cheerful idle line on time when enabled and keeps it interruptible', () => {
    const cheerful = createMonsteraState('bella', 'cheerful');
    const native = createMonsteraState('bella', 'native');
    const now = cheerful.nextIdleLineAt;
    const tick = { type: 'advance', now, entropy: .5, idleMotion: false, idleSpeech: true } as const;
    expect(scheduledTime(native, false, true)).toBeNull();
    expect(scheduledTime(cheerful, false, true)).toBe(now);
    expect(monsteraReducer(cheerful, { ...tick, idleSpeech: false })).toBe(cheerful);
    expect(monsteraReducer(cheerful, { ...tick, now: now + 3_000 }).phase.kind).toBe('idle');
    const speaking = monsteraReducer(cheerful, tick);
    expect(speaking.phase).toMatchObject({ kind: 'reaction', stage: 'speech', priority: 0 });
    expect(react(speaking, 'new-leaf', now + 220).phase).toMatchObject({ emotion: 'new-leaf' });
    const guest = react(cheerful, 'visitor', now - 100, { visitorKind: 'firefly' });
    expect(monsteraReducer(guest, tick)).toBe(guest);
  });

  it('preserves the upcoming cheerful line across an earlier quiet visit and briefly defers it when the visit overlaps', () => {
    const cheerful = createMonsteraState('fred', 'cheerful');
    const original = cheerful.nextIdleLineAt;
    const visitorKind = 'ladybug';
    const options = { visitorKind, entropy: .5, speak: false } as const;
    const early = advance(react(cheerful, 'visitor', original - 2_000, options));
    expect(early.nextIdleLineAt).toBe(original);

    const lateVisit = react(cheerful, 'visitor', original - 450, options);
    const overlap = advance(lateVisit);
    const wait = overlap.nextIdleLineAt - (scheduledTime(lateVisit, true) ?? 0);
    expect(wait).toBeGreaterThan(2_000);
    expect(wait).toBeLessThan(5_000);
    const line = monsteraReducer(overlap, { type: 'advance', now: overlap.nextIdleLineAt, entropy: .5, idleMotion: false, idleSpeech: true });
    expect(line.phase).toMatchObject({ kind: 'reaction', stage: 'speech', priority: 0 });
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

  it('keeps an invited visitor available as a static reaction with reduced motion and muted text', () => {
    const { result, unmount } = renderHook(() => useMonstera('en'), { wrapper: Strict });
    tick(56);
    act(() => result.current.showEmotion('idle'));
    act(() => result.current.toggleReducedMotion());
    act(() => result.current.toggleMuted());
    expect(result.current.canWelcomeVisitor).toBe(true);
    act(() => result.current.react('visitor'));
    expect(result.current.canWelcomeVisitor).toBe(false);
    expect(['thinking', 'surprised', 'touch']).toContain(result.current.emotion);
    tick(901);
    expect(result.current.canWelcomeVisitor).toBe(false);
    tick(859);
    expect(result.current.canWelcomeVisitor).toBe(true);
    expect(result.current.speech).toBeNull();
    unmount();
  });

  it('reuses player settings on a remount without greeting or background timers while paused', () => {
    const settings = { muted: false, lessMotion: false, userPaused: false };
    const onMutedChange = (value: boolean) => { settings.muted = value; };
    const onLessMotionChange = (value: boolean) => { settings.lessMotion = value; };
    const onPausedChange = (value: boolean) => { settings.userPaused = value; };
    const initial = renderHook(() => useMonstera('en', 'fred', 'native', {
      ...settings, onMutedChange, onLessMotionChange, onPausedChange,
    }), { wrapper: Strict });
    act(() => {
      initial.result.current.toggleMuted();
      initial.result.current.toggleReducedMotion();
      initial.result.current.togglePause();
    });
    expect(settings).toEqual({ muted: true, lessMotion: true, userPaused: true });
    initial.unmount();

    const switched = renderHook(() => useMonstera('en', 'bella', 'cheerful', settings), { wrapper: Strict });
    expect(switched.result.current).toMatchObject({ emotion: 'idle', muted: true, reducedMotion: true, paused: true });
    expect(vi.getTimerCount()).toBe(0);
    tick(3_000);
    act(() => switched.result.current.togglePause());
    tick(3_000);
    expect(switched.result.current).toMatchObject({ emotion: 'idle', speech: null, paused: false });
    switched.unmount();
  });
});
