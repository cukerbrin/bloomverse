import { act, renderHook } from '@testing-library/react';
import { StrictMode, type PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cheerfulDialogue } from '../src/features/monstera/cheerfulDialogue';
import { useMonstera, type MonsteraControls } from '../src/features/monstera/useMonstera';
import { useVisitors } from '../src/features/monstera/useVisitors';
import type { VisitorKind } from '../src/features/monstera/visitors';

const idleSpeechIds = new Set(cheerfulDialogue.filter(({ context }) => context === 'idle').map(({ id }) => id));

function Strict({ children }: PropsWithChildren) {
  return <StrictMode>{children}</StrictMode>;
}

function useGreenhouse(controls: MonsteraControls | undefined, onLand: (kind: VisitorKind) => void) {
  const actor = useMonstera('ru', 'fred', 'cheerful', controls);
  const visits = useVisitors({
    paused: actor.motionPaused,
    reducedMotion: actor.reducedMotion,
    canLand: actor.canWelcomeVisitor,
    onLand: (kind) => {
      onLand(kind);
      actor.react('visitor', undefined, kind);
    },
  });
  return { actor, visits };
}

function observe(ms: number, speechId: () => string | null) {
  const lines = new Map<string, number>();
  const step = 200;
  for (let offset = step; offset <= ms; offset += step) {
    // Commit React effects between timer steps, as separate browser tasks would.
    act(() => { vi.advanceTimersByTime(step); });
    const id = speechId();
    if (id && !lines.has(id)) lines.set(id, offset);
  }
  return lines;
}

describe('companion playback and ambient visitors', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    vi.spyOn(Math, 'random').mockReturnValue(.5);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('speaks distinct spontaneous lines between recurring quiet visits', () => {
    const landings: { at: number; kind: VisitorKind }[] = [];
    const { result, unmount } = renderHook(() => useGreenhouse(undefined, (kind) => {
      landings.push({ at: performance.now(), kind });
    }), { wrapper: Strict });

    const lines = observe(165_000, () => result.current.actor.speechId);
    const idleLines = [...lines].filter(([id]) => idleSpeechIds.has(id));
    expect(landings.length).toBeGreaterThanOrEqual(2);
    expect(idleLines).toHaveLength(2);
    expect(idleLines[0][1]).toBeGreaterThan(landings[0].at);
    expect(idleLines[0][1]).toBeLessThanOrEqual(95_000);
    expect(idleLines[1][1] - idleLines[0][1]).toBeGreaterThanOrEqual(45_000);
    expect(landings.some(({ at }) => at > idleLines[0][1] && at < idleLines[1][1])).toBe(true);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { label: 'muted', controls: { muted: true }, visitorsAllowed: true },
    { label: 'paused', controls: { userPaused: true }, visitorsAllowed: false },
    { label: 'reduced motion', controls: { lessMotion: true }, visitorsAllowed: false },
  ])('blocks spontaneous dialogue with initial $label controls', ({ controls, visitorsAllowed }) => {
    const land = vi.fn();
    const { result, unmount } = renderHook(() => useGreenhouse(controls, land), { wrapper: Strict });
    const lines = observe(95_000, () => result.current.actor.speechId);

    expect([...lines.keys()].some((id) => idleSpeechIds.has(id))).toBe(false);
    if (controls.muted) expect(lines.size).toBe(0);
    if (controls.userPaused) expect(vi.getTimerCount()).toBe(0);
    expect(land.mock.calls.length > 0).toBe(visitorsAllowed);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
