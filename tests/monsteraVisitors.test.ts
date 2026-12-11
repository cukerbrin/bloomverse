import { act, renderHook } from '@testing-library/react';
import { createElement, StrictMode, type PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVisitors } from '../src/features/monstera/useVisitors';
import { createVisitorSchedule, nextVisitorDeadline, visitorKinds, visitorReducer, type VisitorKind } from '../src/features/monstera/visitors';

function advance(state: ReturnType<typeof createVisitorSchedule>, { canLand = true, entropy = 0 } = {}) {
  return visitorReducer(state, { type: 'advance', now: state.deadline, canLand, entropy, reducedMotion: false });
}

describe('Greenhouse visitor schedule', () => {
  it('starts after a quiet interval and completes one landing before the next quiet interval', () => {
    const initial = createVisitorSchedule(0);
    expect(initial.deadline).toBe(12_000);
    expect(createVisitorSchedule(1).deadline).toBe(20_000);
    expect(visitorReducer(initial, { type: 'advance', now: 11_999, canLand: true, entropy: 0, reducedMotion: false })).toBe(initial);

    const arrival = advance(initial);
    expect(arrival.visitor).toMatchObject({ kind: 'butterfly', phase: 'arriving' });
    expect(arrival.deadline).toBe(16_000);
    const invitation = visitorReducer(arrival, { type: 'invite', kind: 'firefly', now: 13_500, canLand: true, entropy: 0, reducedMotion: false });
    expect(invitation).toBe(arrival);

    const landing = advance(arrival);
    expect(landing.visitor).toMatchObject({ id: arrival.visitor?.id, kind: 'butterfly', phase: 'landed' });
    expect(landing.deadline).toBe(19_000);
    const exit = advance(landing);
    expect(exit.visitor?.phase).toBe('departing');
    expect(exit.deadline).toBe(23_000);
    expect(advance(exit)).toMatchObject({ visitor: null, deadline: 53_000 });
    expect(advance(exit, { entropy: 1 })).toMatchObject({ visitor: null, deadline: 83_000 });
  });

  it('cycles through all four guests and avoids immediate repeats across cycles', () => {
    const sequence: VisitorKind[] = [];
    let schedule = createVisitorSchedule(0);
    for (let i = 0; i < 8; i++) {
      const arrival = advance(schedule, { entropy: i === 3 ? 1 : 0 });
      if (arrival.visitor) sequence.push(arrival.visitor.kind);
      const exit = advance(arrival, { canLand: false });
      schedule = advance(exit);
    }
    expect(new Set(sequence.slice(0, 4))).toEqual(new Set(visitorKinds));
    expect(new Set(sequence.slice(4))).toEqual(new Set(visitorKinds));
    expect(sequence.every((kind, index) => index === 0 || kind !== sequence[index - 1])).toBe(true);
  });

  it('uses the current landing permission and never lands a firefly', () => {
    const initial = createVisitorSchedule(0);
    const arrival = advance(initial);
    expect(advance(arrival, { canLand: false }).visitor?.phase).toBe('departing');
    const firefly = visitorReducer(initial, { type: 'invite', kind: 'firefly', now: 0, canLand: true, entropy: 0, reducedMotion: false });
    expect(firefly.visitor?.kind).toBe('firefly');
    expect(advance(firefly).visitor?.phase).toBe('departing');
    expect(nextVisitorDeadline(initial, true)).toBeNull();
  });
});

function Strict({ children }: PropsWithChildren) {
  return createElement(StrictMode, null, children);
}

function tick(milliseconds: number) {
  act(() => { vi.advanceTimersByTime(milliseconds); });
}

describe('Greenhouse visitor playback', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('freezes an arrival on pause, accepts no other visitor, and calls onLand once in Strict Mode', () => {
    const onLand = vi.fn();
    const { result, rerender, unmount } = renderHook((paused: boolean) => useVisitors({
      paused, reducedMotion: false, canLand: true, onLand,
    }), { initialProps: false, wrapper: Strict });

    expect(vi.getTimerCount()).toBe(1);
    tick(12_000);
    expect(result.current.visitor?.phase).toBe('arriving');
    tick(2_000);
    rerender(true);
    expect(vi.getTimerCount()).toBe(0);
    act(() => result.current.invite('ladybug'));
    tick(50_000);
    expect(onLand).not.toHaveBeenCalled();
    expect(result.current.visitor?.kind).toBe('butterfly');
    rerender(false);
    tick(1_999);
    expect(onLand).not.toHaveBeenCalled();
    tick(1);
    expect(result.current.visitor?.phase).toBe('landed');
    expect(onLand).toHaveBeenCalledTimes(1);
    rerender(true);
    rerender(false);
    expect(onLand).toHaveBeenCalledTimes(1);
    tick(3_000);
    expect(result.current.visitor?.phase).toBe('departing');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps reduced motion quiet and lets a user try still visitors', () => {
    const onLand = vi.fn();
    const { result, rerender, unmount } = renderHook((reducedMotion: boolean) => useVisitors({
      paused: false, reducedMotion, canLand: true, onLand,
    }), { initialProps: true, wrapper: Strict });
    expect(vi.getTimerCount()).toBe(0);
    tick(60_000);
    expect(result.current.visitor).toBeNull();

    act(() => result.current.invite('firefly'));
    expect(result.current.visitor).toMatchObject({ kind: 'firefly', phase: 'arriving', still: true });
    expect(onLand).toHaveBeenCalledExactlyOnceWith('firefly');
    tick(2_999);
    expect(result.current.visitor?.kind).toBe('firefly');
    tick(1);
    expect(result.current.visitor).toBeNull();

    act(() => result.current.invite('ladybug'));
    expect(result.current.visitor).toMatchObject({ kind: 'ladybug', phase: 'landed', still: true });
    expect(onLand).toHaveBeenCalledTimes(2);
    expect(onLand).toHaveBeenLastCalledWith('ladybug');
    rerender(false);
    expect(result.current.visitor?.still).toBe(true);
    tick(3_000);
    expect(result.current.visitor).toBeNull();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('acknowledges a passing firefly once but never disturbs an unavailable plant', () => {
    const onLand = vi.fn();
    const { result, rerender, unmount } = renderHook((canLand: boolean) => useVisitors({
      paused: false, reducedMotion: false, canLand, onLand,
    }), { initialProps: true, wrapper: Strict });
    act(() => result.current.invite('firefly'));
    tick(4_000);
    expect(onLand).toHaveBeenCalledExactlyOnceWith('firefly');
    tick(4_000);
    rerender(false);
    act(() => result.current.invite('firefly'));
    tick(4_000);
    expect(onLand).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('rechecks landing permission after visual changes during flight', () => {
    const onLand = vi.fn();
    const { result, rerender, unmount } = renderHook((canLand: boolean) => useVisitors({
      paused: false, reducedMotion: false, canLand, onLand,
    }), { initialProps: true, wrapper: Strict });
    act(() => result.current.invite('dragonfly'));
    tick(2_700);
    rerender(false);
    tick(1_300);
    expect(result.current.visitor?.phase).toBe('departing');
    expect(onLand).not.toHaveBeenCalled();
    unmount();
  });
});
