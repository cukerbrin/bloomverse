const eventNames = new Set([
  'entry_seen', 'trial_started', 'trial_reaction_seen', 'registration_started',
  'registration_succeeded', 'first_plant_created', 'first_care_confirmed', 'return_seen',
]);
const locales = new Set(['en', 'ru']);
const hour = 3_600_000;

function exactKeys(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && keys.every(key => actual.includes(key));
}

function timestamp(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function cleanEvents(documentEvents) {
  const events = new Map();
  if (!Array.isArray(documentEvents)) return events;

  for (const event of documentEvents) {
    if (!exactKeys(event, ['name', 'locale', 'ms'])) continue;
    if (!eventNames.has(event.name) || !locales.has(event.locale) || !timestamp(event.ms)) continue;
    const previous = events.get(event.name);
    if (!previous || event.ms < previous.ms) {
      events.set(event.name, { locale: event.locale, ms: event.ms });
    }
  }
  return events;
}

function emptyCounts() {
  return {
    guest: { entry: 0, trialStarted: 0, reaction: 0, reactionWithin60s: 0 },
    registration: { started: 0, succeeded: 0 },
    garden: { firstPlantCreated: 0, firstCareConfirmed: 0, returnSeen: 0 },
  };
}

function follows(event, earlier) {
  return earlier !== undefined && event !== undefined && event.ms >= earlier.ms;
}

/** Observe per-document counts. A fresh document is a new observational unit. */
export function aggregatePilotDocuments(documents, { enabled = false } = {}) {
  const result = { total: emptyCounts(), en: emptyCounts(), ru: emptyCounts() };
  if (enabled !== true || !Array.isArray(documents)) return result;

  for (const documentEvents of new Set(documents)) {
    const events = cleanEvents(documentEvents);
    const entry = events.get('entry_seen');
    const trial = events.get('trial_started');
    const reaction = events.get('trial_reaction_seen');
    if (entry) {
      for (const counts of [result.total.guest, result[entry.locale].guest]) {
        counts.entry += 1;
        if (follows(trial, entry)) {
          counts.trialStarted += 1;
          if (follows(reaction, trial)) {
            counts.reaction += 1;
            if (reaction.ms - entry.ms <= 60_000) counts.reactionWithin60s += 1;
          }
        }
      }
    }

    const started = events.get('registration_started');
    if (started) {
      const succeeded = events.get('registration_succeeded');
      for (const counts of [result.total.registration, result[started.locale].registration]) {
        counts.started += 1;
        if (follows(succeeded, started)) counts.succeeded += 1;
      }
    }
    for (const [event, metric] of [
      ['first_plant_created', 'firstPlantCreated'],
      ['first_care_confirmed', 'firstCareConfirmed'],
      ['return_seen', 'returnSeen'],
    ]) {
      const observation = events.get(event);
      if (observation) {
        result.total.garden[metric] += 1;
        result[observation.locale].garden[metric] += 1;
      }
    }
  }
  return result;
}

/**
 * Simulate retention using one manually supplied synthetic row per created account.
 * All times are UTC epoch milliseconds. Return times stand for confirmed activity.
 */
export function aggregateSyntheticRetention(cohort, asOfMs, { enabled = false } = {}) {
  const result = { d1: { eligible: 0, returned: 0 }, d7: { eligible: 0, returned: 0 } };
  if (enabled !== true || !Array.isArray(cohort) || !timestamp(asOfMs)) return result;

  for (const row of new Set(cohort)) {
    if (!exactKeys(row, ['createdAtMs', 'returnTimesMs'])) continue;
    if (!timestamp(row.createdAtMs) || row.createdAtMs > asOfMs || !Array.isArray(row.returnTimesMs)) {
      continue;
    }
    const age = asOfMs - row.createdAtMs;
    for (const [range, start, end] of [
      [result.d1, 24 * hour, 48 * hour],
      [result.d7, 168 * hour, 192 * hour],
    ]) {
      if (age < end) continue;
      range.eligible += 1;
      const returned = row.returnTimesMs.some(ms => {
        if (!timestamp(ms) || ms > asOfMs) return false;
        const elapsed = ms - row.createdAtMs;
        return elapsed >= start && elapsed < end;
      });
      if (returned) range.returned += 1;
    }
  }
  return result;
}
