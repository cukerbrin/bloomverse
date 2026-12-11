import { describe, expect, it } from 'vitest';
import { availableDecor, demoReducer, INITIAL_DEMO_STATE, remainingParcelCount } from '../src/features/demo/demoState';

describe('finite local demo loop', () => {
  it.each(['noWater', 'watered'] as const)('rewards %s once with equal XP', outcome => {
    const checked = demoReducer(INITIAL_DEMO_STATE, { type: 'completeCare', outcome });
    expect(checked.xp).toBe(40);
    expect(checked.journal).toHaveLength(2);
    const repeated = demoReducer(checked, { type: 'completeCare', outcome: 'watered' });
    expect(repeated).toEqual(checked);
  });
  it('postponing does not award XP or finish the check', () => {
    const later = demoReducer(INITIAL_DEMO_STATE, { type: 'completeCare', outcome: 'checkLater' });
    expect(later.xp).toBe(20);
    expect(later.careOutcome).toBeNull();
  });
  it('one sample week unlocks one parcel, independent of care', () => {
    const photo = demoReducer(INITIAL_DEMO_STATE, { type: 'recordPhoto' });
    expect(remainingParcelCount(photo)).toBe(2);
    expect(demoReducer(photo, { type: 'recordPhoto' })).toEqual(photo);
    expect(remainingParcelCount(demoReducer(INITIAL_DEMO_STATE, { type: 'completeCare', outcome: 'watered' }))).toBe(1);
  });
  it('does not allow claiming an unearned weekly parcel', () => {
    expect(demoReducer(INITIAL_DEMO_STATE, { type: 'claimParcel', parcel: 'weekly', item: 'star' })).toEqual(INITIAL_DEMO_STATE);
  });
  it('a repeated claim cannot reroll; a second parcel must be new', () => {
    const first = demoReducer(INITIAL_DEMO_STATE, { type: 'claimParcel', parcel: 'welcome', item: 'sun' });
    expect(demoReducer(first, { type: 'claimParcel', parcel: 'welcome', item: 'snail' })).toEqual(first);
    const photo = demoReducer(first, { type: 'recordPhoto' });
    expect(demoReducer(photo, { type: 'claimParcel', parcel: 'weekly', item: 'sun' })).toEqual(photo);
    const second = demoReducer(photo, { type: 'claimParcel', parcel: 'weekly', item: 'snail' });
    expect(second.inventory).toEqual(['sun', 'snail']);
    expect(remainingParcelCount(second)).toBe(0);
    expect(availableDecor(second)).toHaveLength(4);
    expect(second.xp).toBe(20);
  });
  it('equips only collected items and keeps XP when changing character', () => {
    expect(demoReducer(INITIAL_DEMO_STATE, { type: 'equipDecor', item: 'sun' })).toEqual(INITIAL_DEMO_STATE);
    const owned = demoReducer(INITIAL_DEMO_STATE, { type: 'claimParcel', parcel: 'welcome', item: 'sun' });
    expect(demoReducer(owned, { type: 'equipDecor', item: 'sun' }).equippedDecor).toBe('sun');
    expect(demoReducer(owned, { type: 'setPersonality', personality: 'artist' }).xp).toBe(20);
  });
  it('reset starts a fresh explicitly local example', () => {
    const changed = demoReducer(INITIAL_DEMO_STATE, { type: 'recordPhoto' });
    expect(demoReducer(changed, { type: 'reset' })).toEqual(INITIAL_DEMO_STATE);
  });
});
