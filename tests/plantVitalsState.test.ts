import { describe, expect, it } from 'vitest';
import type { CareWindow } from '../src/features/online/gameApi';
import { derivePlantVitals } from '../src/features/online/plantVitalsState';

const activatedAt = '2026-11-19T04:30:00+00:00';
const start = '2026-11-22T04:30:00+00:00';
const end = '2026-11-24T04:30:00+00:00';
const next = '2026-11-25T04:30:00+00:00';
const vacationUntil = '2026-11-29T04:30:00+00:00';

function window(status: CareWindow['status']): CareWindow {
  return { id: start, startsAt: start, dueAt: start, endsAt: end, nextDueAt: next, status };
}

describe('owner plant vitals', () => {
  it('shows the open window deadline instead of the previous start or the next window', () => {
    const { soil } = derivePlantVitals({ activatedAt, care: { vacationUntil: null, window: window('pending') }, journal: [] });
    expect(soil).toEqual({ status: 'ready', date: end });
  });

  it.each(['completed', 'expired'] as const)('shows the next due time after the %s window', (status) => {
    const { soil } = derivePlantVitals({ activatedAt, care: { vacationUntil: null, window: window(status) }, journal: [] });
    expect(soil).toEqual({ status, date: next });
  });

  it('uses the vacation end instead of an open check or following date', () => {
    const { soil } = derivePlantVitals({ activatedAt, care: { vacationUntil, window: window('pending') }, journal: [] });
    expect(soil).toEqual({ status: 'vacation', date: vacationUntil });
    expect(derivePlantVitals({ activatedAt, care: { vacationUntil: null, window: window('vacation') }, journal: [] }).soil)
      .toEqual({ status: 'vacation', date: null });
  });

  it('distinguishes a plant waiting for activation from a missing schedule', () => {
    const care = { vacationUntil: null, window: null };
    expect(derivePlantVitals({ activatedAt: null, care, journal: [] })).toEqual({ soil: { status: 'needsPhoto', date: null }, lastWateredAt: null });
    expect(derivePlantVitals({ activatedAt, care, journal: [] })).toEqual({ soil: { status: 'unavailable', date: null }, lastWateredAt: null });
  });

  it('omits missing or invalid dates without inventing a deadline', () => {
    const pending = { ...window('pending'), endsAt: 'invalid' };
    const completed = { ...window('completed'), nextDueAt: null };
    expect(derivePlantVitals({ activatedAt, care: { vacationUntil: null, window: pending }, journal: [] }).soil)
      .toEqual({ status: 'ready', date: null });
    expect(derivePlantVitals({ activatedAt, care: { vacationUntil: null, window: completed }, journal: [] }).soil)
      .toEqual({ status: 'completed', date: null });
  });

  it('finds the latest typed watering regardless of order and time zone representation', () => {
    const journal = [
      { kind: 'watering', outcome: null, createdAt: '2026-11-24T15:45:00Z' },
      { kind: 'care', outcome: 'watered', createdAt: '2026-11-24T12:15:00-05:00' },
      { kind: 'care', outcome: 'checked', createdAt: next },
      { kind: 'note', outcome: 'watered', createdAt: vacationUntil },
      { kind: 'watering', outcome: null, createdAt: 'invalid' },
    ];
    const care = { vacationUntil, window: window('vacation') };
    expect(derivePlantVitals({ activatedAt, care, journal }).lastWateredAt).toBe(journal[1].createdAt);
    expect(derivePlantVitals({ activatedAt, care, journal: journal.slice(0, 1) }).lastWateredAt).toBe(journal[0].createdAt);
    expect(derivePlantVitals({ activatedAt, care, journal: journal.slice(2) }).lastWateredAt).toBeNull();
  });
});
