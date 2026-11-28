import type { CareOptions, JournalEntry } from './gameApi';

type SoilStatus = 'ready' | 'completed' | 'expired' | 'vacation' | 'needsPhoto' | 'unavailable';

type PlantVitalsSource = {
  activatedAt: string | null;
  care: Pick<CareOptions, 'vacationUntil' | 'window'>;
  journal: readonly Pick<JournalEntry, 'kind' | 'outcome' | 'createdAt'>[];
};

function validDate(value: string | null): string | null {
  return value && Number.isFinite(Date.parse(value)) ? value : null;
}

export function derivePlantVitals({ activatedAt, care, journal }: PlantVitalsSource): {
  soil: { status: SoilStatus; date: string | null };
  lastWateredAt: string | null;
} {
  let lastWateredAt: string | null = null;
  let latest = -Infinity;
  for (const entry of journal) {
    if (entry.kind !== 'watering' && !(entry.kind === 'care' && entry.outcome === 'watered')) continue;
    const recorded = Date.parse(entry.createdAt);
    if (recorded > latest) {
      latest = recorded;
      lastWateredAt = entry.createdAt;
    }
  }

  const { window, vacationUntil } = care;
  if (vacationUntil || window?.status === 'vacation') {
    return { soil: { status: 'vacation', date: validDate(vacationUntil) }, lastWateredAt };
  }
  if (!activatedAt) return { soil: { status: 'needsPhoto', date: null }, lastWateredAt };
  if (!window) return { soil: { status: 'unavailable', date: null }, lastWateredAt };
  if (window.status === 'pending') {
    return { soil: { status: 'ready', date: validDate(window.endsAt) }, lastWateredAt };
  }
  return { soil: { status: window.status, date: validDate(window.nextDueAt) }, lastWateredAt };
}
