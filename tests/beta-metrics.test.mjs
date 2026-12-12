import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregatePilotDocuments, aggregateSyntheticRetention } from '../deploy/beta-metrics.mjs';

const event = (name, ms, locale = 'en') => ({ name, locale, ms });
const enabled = { enabled: true };

test('counts a guest document once, uses entry locale and enforces observed order', () => {
  const quick = [
    event('entry_seen', 100, 'ru'), event('trial_started', 130),
    event('trial_reaction_seen', 60_100), event('trial_reaction_seen', 90_000),
  ];
  const slow = [event('entry_seen', 0), event('trial_started', 1), event('trial_reaction_seen', 60_001)];
  const absent = [event('entry_seen', 100), event('trial_started', 120), event('trial_reaction_seen', 119)];
  const report = aggregatePilotDocuments([quick, quick, slow, absent, [event('trial_started', 1)]], enabled);
  assert.deepEqual(report.total.guest, { entry: 3, trialStarted: 3, reaction: 2, reactionWithin60s: 1 });
  assert.deepEqual(report.ru.guest, { entry: 1, trialStarted: 1, reaction: 1, reactionWithin60s: 1 });
  assert.equal(report.en.guest.entry, 2);
});

test('keeps registration and garden observations separate and rejects extra or invalid fields', () => {
  const documents = [
    [event('registration_started', 0), event('registration_succeeded', 1)],
    [event('registration_started', 0, 'ru')],
    [event('registration_succeeded', 100)],
    [
      event('first_plant_created', 11), event('first_care_confirmed', 18, 'ru'),
      { ...event('return_seen', 10), invite: 'secret-example' },
      event('return_seen', -1), event('return_seen', 1, 'fr'), event('unknown', 1),
    ],
  ];
  const report = aggregatePilotDocuments(documents, enabled);
  assert.deepEqual(report.total.registration, { started: 2, succeeded: 1 });
  assert.deepEqual(report.total.garden, { firstPlantCreated: 1, firstCareConfirmed: 1, returnSeen: 0 });
  assert.equal(report.ru.garden.firstCareConfirmed, 1);
  assert.equal(report.total.guest.entry, 0);
  assert.doesNotMatch(JSON.stringify(report), /secret-example/);
  assert.equal(aggregatePilotDocuments(documents).total.registration.started, 0);
});

test('uses only mature cohorts, counts one eligible return, and enforces half-open windows', () => {
  const hour = 3_600_000;
  const asOfMs = 200 * hour;
  const first = { createdAtMs: 0, returnTimesMs: [24 * hour, 25 * hour, 168 * hour] };
  const atEnd = { createdAtMs: 8 * hour, returnTimesMs: [56 * hour, 200 * hour] };
  const immatureD7 = { createdAtMs: 10 * hour, returnTimesMs: [34 * hour, 190 * hour] };
  const immatureD1 = { createdAtMs: 153 * hour, returnTimesMs: [180 * hour] };
  const invalidTimes = { createdAtMs: 0, returnTimesMs: [-1, '86400000', 201 * hour, NaN, 24 * hour - 1] };
  const future = { createdAtMs: asOfMs + 1, returnTimesMs: [] };
  const disallowed = { ...first, accountId: 'secret-example' };
  const cohort = [first, first, atEnd, immatureD7, immatureD1, invalidTimes, future, disallowed];

  assert.deepEqual(aggregateSyntheticRetention(cohort, asOfMs, enabled), {
    d1: { eligible: 4, returned: 2 }, d7: { eligible: 3, returned: 1 },
  });
  assert.deepEqual(aggregateSyntheticRetention(cohort, asOfMs), {
    d1: { eligible: 0, returned: 0 }, d7: { eligible: 0, returned: 0 },
  });
});
