import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomFeedbackProvider } from '../src/features/monstera/RoomFeedbackProvider';
import { confirmedRoomInteraction, useRoomFeedback } from '../src/features/monstera/roomFeedback';
import { useMonstera } from '../src/features/monstera/useMonstera';
import { useGameAction } from '../src/features/online/gameApi';

afterEach(() => vi.useRealTimers());

describe('room cosmetic feedback', () => {
  it('keeps one bounded, expiring reaction per plant and acknowledges only the matching event', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { result } = renderHook(useRoomFeedback, { wrapper: RoomFeedbackProvider });
    act(() => result.current.publish('first', 'care'));
    const old = result.current.pending.first.id;
    act(() => result.current.publish('first', 'accessory'));
    act(() => result.current.acknowledge('first', old));
    expect(result.current.pending.first.interaction).toBe('accessory');
    act(() => {
      for (let index = 0; index < 25; index++) result.current.publish('plant-' + index, 'care');
    });
    expect(Object.keys(result.current.pending)).toHaveLength(20);
    expect(result.current.pending.first).toBeUndefined();
    vi.spyOn(Date, 'now').mockReturnValue(122000);
    act(() => result.current.publish('second', 'new-leaf'));
    expect(Object.keys(result.current.pending)).toEqual(['second']);
    act(() => result.current.acknowledge('second', result.current.pending.second.id));
    expect(result.current.pending).toEqual({});
  });

  it('queues only successful server actions, credits no-water checking and preserves retry identity', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'Fixture denial' } })
      .mockResolvedValue({ data: { ok: true, xp: 20 }, error: null });
    const client = { rpc } as unknown as SupabaseClient;
    const { result, rerender, unmount } = renderHook(({ id }) => ({
      action: useGameAction(client, id), feedback: useRoomFeedback(),
    }), { wrapper: RoomFeedbackProvider, initialProps: { id: 'fred-one' } });
    await act(async () => { await result.current.action.submit('care', { outcome: 'no_action' }); });
    expect(result.current.feedback.pending).toEqual({});
    expect(result.current.action.errorCode).toBe('42501');
    await act(async () => { await result.current.action.submit('care', { outcome: 'no_action' }); });
    expect(rpc.mock.calls[0][1].p_request_id).toBe(rpc.mock.calls[1][1].p_request_id);
    expect(rpc.mock.calls[1][1].p_payload).toEqual({ outcome: 'no_action' });
    expect(result.current.feedback.pending['fred-one'].interaction).toBe('care');
    rerender({ id: 'fred-two' });
    await act(async () => { await result.current.action.submit('equip', { itemId: 'badge_star' }); });
    expect(result.current.feedback.pending['fred-one'].interaction).toBe('care');
    expect(result.current.feedback.pending['fred-two'].interaction).toBe('accessory');
    unmount();
    const fresh = renderHook(useRoomFeedback, { wrapper: RoomFeedbackProvider });
    expect(fresh.result.current.pending).toEqual({});
  });

  it('plays each photo receipt once even after acknowledgement, scoped to its plant', () => {
    const { result } = renderHook(useRoomFeedback, { wrapper: RoomFeedbackProvider });
    act(() => result.current.publish('one', 'photo', 'receipt'));
    act(() => result.current.acknowledge('one', result.current.pending.one.id));
    act(() => result.current.publish('one', 'photo', 'receipt'));
    expect(result.current.pending.one).toBeUndefined();
    act(() => result.current.publish('two', 'photo', 'receipt'));
    expect(result.current.pending.two.interaction).toBe('photo');
  });

  it('does not animate unequip, spending or unrelated social actions', () => {
    expect(confirmedRoomInteraction('equip', { itemId: null })).toBeUndefined();
    expect(confirmedRoomInteraction('buy', { itemId: 'badge_star' })).toBeUndefined();
    expect(confirmedRoomInteraction('heart', { targetId: 'friend' })).toBeUndefined();
    expect(confirmedRoomInteraction('journal', { kind: 'watering' })).toBeUndefined();
    expect(confirmedRoomInteraction('journal', { kind: 'bloom' })).toBe('bloom');
    expect(confirmedRoomInteraction('journal', { kind: 'leaf' })).toBe('new-leaf');
    expect(confirmedRoomInteraction('gift_open', { giftId: 'gift' })).toBe('accessory');
  });

  it('freezes a room under a modal and resumes the remaining reaction without timer leaks', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const { result, rerender, unmount } = renderHook(({ suspended }) => useMonstera('en', 'fred', 'native', { suspended }), { initialProps: { suspended: false } });
    act(() => vi.advanceTimersByTime(100));
    act(() => result.current.react('care'));
    const emotion = result.current.emotion;
    rerender({ suspended: true });
    expect(result.current.motionPaused).toBe(true);
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current.emotion).toBe(emotion);
    act(() => result.current.react('touch'));
    expect(result.current.emotion).toBe(emotion);
    rerender({ suspended: false });
    for (let index = 0; index < 20; index++) act(() => vi.advanceTimersByTime(500));
    expect(result.current.emotion).not.toBe(emotion);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
