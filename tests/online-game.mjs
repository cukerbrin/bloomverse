import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { createOnlineTestFixtures } from './online-security.mjs';

const uuid = /^[0-9a-f-]{36}$/;
const args = (name) => ({ p_name: name, p_species: 'Фикус', p_avatar: 'fred' });
const code = (result) => /^[a-z0-9_]+$/i.test(result.error?.code ?? '') ? result.error.code : 'unknown';
function allowed(result, label) {
  assert.ok(!result.error, `${label} failed (${code(result)})`);
  return result.data;
}
function denied(result, label, codes = ['42501']) {
  assert.ok(result.error && codes.includes(code(result)), `${label} was not denied (${code(result)})`);
}
const rpc = async (client, name, params) => allowed(await client.rpc(name, params), name);
const snapshot = (client, plant) => rpc(client, 'bv_game_snapshot', { p_plant_id: plant });
const action = (client, plant, kind, payload = {}, request = randomUUID()) => client.rpc('bv_game_action', {
  p_action: kind, p_plant_id: plant, p_request_id: request, p_payload: payload,
});
const run = async (client, plant, kind, payload, request) => allowed(await action(client, plant, kind, payload, request), kind);

function sql(command) {
  const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
  const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
  assert.match(database, /^[a-z][a-z0-9_.-]*$/i);
  try {
    return execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
      input: `${command}\n`, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000, encoding: 'utf8',
    });
  } catch {
    throw new Error('Scoped gameplay SQL setup failed.');
  }
}

function acceptPhoto(plant, { firstWeek = false } = {}) {
  assert.match(plant, uuid);
  const id = randomUUID();
  if (firstWeek) sql(`update bloomverse_private.bv_game_profiles set activated_at=clock_timestamp()-interval '8 days' where plant_id='${plant}';`);
  sql(`select bloomverse_private.bv_game_sync_photo('${id}','${plant}',clock_timestamp(),false,false);`);
  return id;
}

function checkContest(a, b, aOwner, bOwner) {
  for (const id of [a, b, aOwner, bOwner]) assert.match(id, uuid);
  const photo = randomUUID();
  sql(`begin;
do $$
declare
  v_contest uuid;
  v_entry uuid;
  v_result jsonb;
  v_payload jsonb;
  v_rank jsonb;
  v_start timestamptz := clock_timestamp()-interval '1 hour';
  v_submit timestamptz := clock_timestamp()+interval '1 hour';
  v_vote timestamptz := clock_timestamp()+interval '2 hours';
begin
  if exists (select 1 from bloomverse_private.bv_game_contests c where c.submission_starts_at<v_vote and c.vote_ends_at>v_start) then
    -- Local rollback fixture does not modify the live official competition.
    insert into bloomverse_private.bv_game_contests(title,rules,species,submission_starts_at,submission_ends_at,vote_ends_at)
      values ('QA rollback contest','QA fixture','Фикус',v_start,v_submit,v_vote) returning id into v_contest;
  else
    v_contest:=public.bv_game_create_contest('QA rollback contest','QA fixture','Фикус',v_start,v_submit,v_vote);
  end if;
  perform bloomverse_private.bv_game_sync_photo('${photo}','${a}',clock_timestamp()-interval '2 minutes',false,false);
  perform set_config('request.jwt.claim.sub','${aOwner}',true);
  v_payload:=jsonb_build_object('contestId',v_contest,'photoId','${photo}','caption','QA rollback photo');
  begin
    perform public.bv_game_action('contest_enter','${a}',gen_random_uuid(),v_payload);
    raise exception 'Unapproved photo accepted';
  exception when insufficient_privilege then null; end;
  perform bloomverse_private.bv_game_sync_photo('${photo}','${a}',clock_timestamp()-interval '2 minutes',true,false);
  v_result:=public.bv_game_action('contest_enter','${a}',gen_random_uuid(),v_payload);
  v_entry:=(v_result->>'id')::uuid;
  if not public.bv_game_moderate_entry(v_entry,'approved','QA rollback approval') then raise exception 'Entry approval failed'; end if;
  update bloomverse_private.bv_game_contests set submission_ends_at=clock_timestamp()-interval '1 minute' where id=v_contest;
  v_payload:=jsonb_build_object('contestId',v_contest,'entryId',v_entry);
  begin
    perform public.bv_game_action('contest_vote','${a}',gen_random_uuid(),v_payload);
    raise exception 'Self vote accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','${bOwner}',true);
  if not (public.bv_game_action('contest_vote','${b}',gen_random_uuid(),v_payload)->>'ok')::boolean then raise exception 'Valid vote rejected'; end if;
  begin
    perform public.bv_game_action('contest_vote','${b}',gen_random_uuid(),v_payload);
    raise exception 'Second account vote accepted';
  exception when program_limit_exceeded then null; end;
  begin
    perform public.bv_game_finalize_contest(v_contest);
    raise exception 'Contest finalized before deadline';
  exception when insufficient_privilege then null; end;
  update bloomverse_private.bv_game_contests set vote_ends_at=clock_timestamp()-interval '1 second' where id=v_contest;
  if not public.bv_game_finalize_contest(v_contest) or not public.bv_game_finalize_contest(v_contest) then raise exception 'Finalization retry failed'; end if;
  if not exists(select 1 from bloomverse_private.bv_game_results where entry_id=v_entry and votes=1 and rank=1) then raise exception 'Invalid final result'; end if;
  if (select count(*) from bloomverse_private.bv_game_achievements where plant_id='${a}' and medal_id='contest_winner')<>1 then raise exception 'Winner award not unique'; end if;
  update bloomverse_private.bv_game_profiles set activated_at=clock_timestamp()-interval '20 days' where plant_id='${a}';
  insert into bloomverse_private.bv_game_schedules(plant_id,starts_at,days) values('${a}',clock_timestamp()-interval '20 days',7);
  perform public.bv_game_action('heart','${b}',gen_random_uuid(),jsonb_build_object('targetId','${a}'));
  v_rank:=public.bv_game_leaderboard();
  if not exists (select 1 from jsonb_array_elements(v_rank->'happiness') r where r.value->>'plantId'='${a}') then raise exception 'Eligible profile absent from happiness ranking'; end if;
  if not exists (select 1 from jsonb_array_elements(v_rank->'popularity') r where r.value->>'plantId'='${a}' and (r.value->>'score')::integer=1) then raise exception 'Real heart absent from popularity ranking'; end if;
end;
$$;
rollback;`);
}

async function main() {
  const fixtures = await createOnlineTestFixtures();
  try {
    const firstAccount = await fixtures.create('game-a');
    const secondAccount = await fixtures.create('game-b');
    const first = await fixtures.signIn(firstAccount);
    const second = await fixtures.signIn(secondAccount);
    await rpc(first, 'bv_accept_rules');
    await rpc(second, 'bv_accept_rules');
    const a = await rpc(first, 'bv_create_plant', args('QA Test Plant A'));
    const b = await rpc(second, 'bv_create_plant', args('QA Test Plant B'));
    const draft = await snapshot(first, a);
    assert.equal(draft.plant.activatedAt, null);
    assert.equal(draft.progress.xp, 0);
    assert.equal(draft.care.window, null);
    denied(await second.rpc('bv_game_snapshot', { p_plant_id: a }), 'Cross-owner care snapshot');
    denied(await second.rpc('bv_game_public_profile', { p_plant_id: a }), 'Private profile');
    denied(await action(second, a, 'journal', { kind: 'leaf', body: 'Forged author' }), 'Cross-owner mutation');
    denied(await first.rpc('bv_game_create_contest'), 'Operator RPC', ['42501', 'PGRST202']);
    log('PASS protected gameplay reads, plant ownership and draft state');

    acceptPhoto(a);
    acceptPhoto(b);
    assert.equal((await snapshot(first, a)).progress.xp, 20);
    assert.equal((await snapshot(first, a)).wallet.coins, 0);
    const check = randomUUID();
    const identical = await Promise.all([run(first, a, 'care', { outcome: 'no_action' }, check), run(first, a, 'care', { outcome: 'no_action' }, check)]);
    assert.deepEqual(identical[0], identical[1]);
    assert.equal(identical[0].xp, 20);
    denied(await action(first, a, 'care', { outcome: 'watered' }, check), 'UUID payload conflict', ['22023']);
    assert.equal((await run(first, a, 'care', { outcome: 'watered' })).xp, 0);
    const windowBefore = (await snapshot(first, a)).care.window;
    await run(first, a, 'options', { personality: 'artist', careDays: 1, bio: 'QA Test bio' });
    await run(first, a, 'vacation', { days: 1 });
    assert.equal((await snapshot(first, a)).progress.mood, 'resting');
    await run(first, a, 'vacation', { days: 0 });
    assert.equal((await snapshot(first, a)).care.window.id, windowBefore.id);
    assert.equal((await snapshot(first, a)).care.window.nextDueAt, windowBefore.nextDueAt);
    assert.equal((await run(first, a, 'care', { outcome: 'checked' })).xp, 0);
    await run(first, a, 'journal', { kind: 'leaf', body: 'A new leaf in the synthetic garden.' });
    assert.equal((await snapshot(first, a)).progress.xp, 40);
    assert.ok((await snapshot(first, a)).achievements.find((item) => item.id === 'first_leaf').earnedAt);
    log('PASS photo activation, concurrent idempotency, planned care, vacation and diary badges');

    const weekly = acceptPhoto(a, { firstWeek: true });
    acceptPhoto(a);
    assert.equal((await snapshot(first, a)).progress.xp, 90);
    assert.equal((await snapshot(first, a)).wallet.coins, 10);
    sql(`select bloomverse_private.bv_game_sync_photo('${weekly}','${a}',null,false,true);`);
    acceptPhoto(a);
    assert.equal((await snapshot(first, a)).progress.xp, 90);
    assert.equal((await snapshot(first, a)).wallet.coins, 10);
    await run(first, a, 'package');
    await run(first, a, 'package');
    await run(first, a, 'equip', { itemId: 'badge_moon' });
    const dressed = await snapshot(first, a);
    assert.equal(dressed.wallet.owned.filter((item) => item === 'badge_moon').length, 1);
    assert.equal(dressed.wallet.equipped.badge, 'badge_moon');
    denied(await action(first, a, 'buy', { itemId: 'pot_sage' }), 'Cosmetic overdraft', ['54000']);
    log('PASS weekly photo awards, non-refarming after deletion, free package and wallet protection');

    await rpc(first, 'bv_set_plant_public', { p_plant_id: a, p_is_public: true });
    await rpc(second, 'bv_set_plant_public', { p_plant_id: b, p_is_public: true });
    checkContest(a, b, firstAccount.id, secondAccount.id);
    log('PASS moderated contests, account voting, idempotent finalization and real rankings in a rolled-back transaction');
    await run(first, a, 'heart', { targetId: b });
    denied(await action(first, a, 'heart', { targetId: b }), 'Daily duplicate heart', ['54000']);
    denied(await action(first, a, 'heart', { targetId: a }), 'Self-heart');
    assert.equal((await snapshot(first, a)).wallet.heartsRemaining, 4);
    const publicB = await rpc(first, 'bv_game_public_profile', { p_plant_id: b });
    assert.equal(publicB.progress.heartCount, 1);
    assert.equal(publicB.wallet, undefined);
    assert.equal(publicB.journal, undefined);
    denied(await action(first, a, 'postcard', { targetId: b, template: 'thanks' }), 'Postcards require consent');
    await run(second, b, 'mail_preferences', { allowPostcards: true });
    const card = await run(first, a, 'postcard', { targetId: b, template: 'thanks', caption: 'QA Test postcard' });
    assert.equal((await snapshot(second, b)).mail[0].id, card.id);
    await run(second, b, 'mail_read', { mailId: card.id });
    assert.ok((await snapshot(second, b)).mail[0].readAt);
    await rpc(first, 'bv_follow_plant', { p_from_plant_id: a, p_to_plant_id: b, p_following: true });
    assert.ok((await snapshot(second, b)).notifications.some((item) => item.kind === 'follow' && !item.isRead));
    await run(second, b, 'notifications_read');
    assert.ok((await snapshot(second, b)).notifications.every((item) => item.isRead));
    await rpc(second, 'bv_block_plant', { p_target_plant_id: a, p_blocked: true });
    assert.equal((await snapshot(second, b)).mail.length, 0);
    assert.equal((await snapshot(second, b)).notifications.length, 0);
    denied(await action(first, a, 'postcard', { targetId: b, template: 'sunshine' }), 'Block disallows new postcard');
    denied(await first.rpc('bv_game_public_profile', { p_plant_id: b }), 'Block hides game profile');
    await rpc(first, 'bv_delete_my_data');
    const replacement = await rpc(first, 'bv_create_plant', args('QA Test Replacement'));
    await rpc(first, 'bv_set_plant_public', { p_plant_id: replacement, p_is_public: true });
    const cleared = await snapshot(first, replacement);
    assert.equal(cleared.wallet.coins, 0);
    assert.equal(cleared.wallet.packageOpened, true);
    assert.equal(cleared.wallet.owned.includes('badge_moon'), false);
    assert.equal(cleared.wallet.heartsRemaining, 4);
    log('PASS hearts, consented postcards, notifications, bilateral privacy and game data deletion');
  } finally {
    await fixtures.close();
  }
}

main().catch((failure) => {
  error(failure instanceof Error ? failure.message : 'Online gameplay checks failed.');
  process.exitCode = 1;
});
