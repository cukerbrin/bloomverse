import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { error, log } from 'node:console';
import process from 'node:process';
import { createOnlineTestFixtures } from './online-security.mjs';

function setupHistory(plant) {
  assert.match(plant, /^[0-9a-f-]{36}$/);
  const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
  assert.match(database, /^[a-z][a-z0-9_.-]*$/i);
  // Only the plant just created by this test is changed. Never touch existing gardens.
  const sql = `begin;
    update bloomverse_private.bv_game_profiles set activated_at=clock_timestamp()-interval '49 hours',care_days=1 where plant_id='${plant}';
    insert into bloomverse_private.bv_game_schedules(plant_id,starts_at,days)
      select plant_id,activated_at,1 from bloomverse_private.bv_game_profiles where plant_id='${plant}';
    insert into bloomverse_private.bv_game_completed_care(plant_id,window_start,completed_at)
      select plant_id,activated_at,activated_at from bloomverse_private.bv_game_profiles where plant_id='${plant}';
    insert into bloomverse_private.bv_game_completed_care(plant_id,window_start,completed_at)
      select plant_id,activated_at+interval '24 hours',activated_at+interval '24 hours' from bloomverse_private.bv_game_profiles where plant_id='${plant}';
    commit;`;
  try {
    execFileSync(process.env.BLOOM_ONLINE_DOCKER ?? 'docker', ['exec', '-i', database, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
      input: sql, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000,
    });
  } catch { throw new Error('Scoped streak history setup failed.'); }
}

async function main() {
  const fixtures = await createOnlineTestFixtures();
  try {
    const owner = await fixtures.signIn(await fixtures.create('streak-http-owner'));
    const other = await fixtures.signIn(await fixtures.create('streak-http-other'));
    const rpc = async (name, args) => {
      const result = await owner.rpc(name, args);
      assert.equal(result.error, null, `${name} failed`);
      return result.data;
    };
    await rpc('bv_accept_rules');
    const accepted = await other.rpc('bv_accept_rules');
    assert.equal(accepted.error, null);
    const plant = await rpc('bv_create_plant', { p_name: 'Streak HTTP fixture', p_species: 'Фикус', p_avatar: 'fred' });
    const snapshot = () => rpc('bv_game_snapshot', { p_plant_id: plant });
    const action = (kind, payload, request = randomUUID()) => rpc('bv_game_action', {
      p_action: kind, p_plant_id: plant, p_request_id: request, p_payload: payload,
    });
    assert.equal((await snapshot()).care.streak.current, 0);
    setupHistory(plant);
    const before = await snapshot();
    assert.equal(before.care.streak.current, 2);
    assert.equal(before.care.streak.best, 2);

    const request = randomUUID();
    const results = await Promise.all([
      action('care', { outcome: 'no_action', note: '' }, request),
      action('care', { outcome: 'no_action', note: '' }, request),
      action('care', { outcome: 'watered', note: '' }),
    ]);
    assert.deepEqual(results[0], results[1], 'Receipt retry must return the same result');
    const after = await snapshot();
    assert.equal(after.progress.xp - before.progress.xp, 20, 'Concurrent care awards XP once');
    assert.equal(after.wallet.coins, before.wallet.coins, 'Streak medals do not create coins');
    assert.equal(after.care.streak.current, 3);
    assert.equal(after.care.streak.best, 3);
    assert.equal(after.care.streak.nextMilestone, 7);
    assert.deepEqual(after.care.streak.earnedMilestones, [3]);
    assert.equal(after.achievements.filter(item => item.id === 'care_streak_3' && item.earnedAt).length, 1);
    await action('journal', { kind: 'watering', body: 'Unrewarded fixture note' });
    await action('care', { outcome: 'checked', note: '' });
    assert.deepEqual((await snapshot()).care.streak, after.care.streak, 'Repeat and journal cannot advance streak');
    const foreign = await other.rpc('bv_game_snapshot', { p_plant_id: plant });
    assert.equal(foreign.error?.code, '42501');
    const foreignAction = await other.rpc('bv_game_action', {
      p_action: 'care', p_plant_id: plant, p_request_id: randomUUID(), p_payload: { outcome: 'no_action' },
    });
    assert.equal(foreignAction.error?.code, '42501');
    log('PASS: concurrent care, receipt retry, single medal, unchanged economy, owner-only reads and writes');

    await action('vacation', { days: 7 });
    const paused = await snapshot();
    assert.equal(paused.care.streak.paused, true);
    assert.equal(paused.care.streak.current, 3);
    await action('care', { outcome: 'watered', note: '' });
    assert.deepEqual((await snapshot()).care.streak, paused.care.streak);
    await action('vacation', { days: 0 });
    const resumed = await snapshot();
    assert.equal(resumed.care.streak.paused, false);
    assert.equal(resumed.care.streak.current, 3);
    assert.equal(resumed.progress.xp, after.progress.xp);
    log('PASS: vacation pause/resume preserves streak, repeated watering creates no reward');
  } finally { await fixtures.close(); }
}

main().catch(() => { error('Care streak HTTP checks failed. No credentials were logged.'); process.exitCode = 1; });
