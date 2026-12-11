import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { URL } from 'node:url';

const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
assert.match(database, /^[a-z][a-z0-9_.-]*$/i);
const flags = process.argv.slice(2);
assert.ok(!flags.length || flags.length === 1 && flags[0] === '--applied', 'Expected no arguments or --applied.');

const history = String.raw`create temporary table qa_streak_ids(key text primary key,id uuid not null default gen_random_uuid());
insert into qa_streak_ids(key) values ('owner'),('visitor'),('historic'),('vacation'),('irregular'),('live'),('draft');
create temporary table qa_streak_times(key text primary key,at_time timestamptz not null);
insert into qa_streak_times values ('base','2025-01-01 10:00:00Z'),('live',clock_timestamp()-interval '48 hours 10 minutes');
-- The combined rollback check may run beside real plants. Allow only fixture award inserts.
create function pg_temp.qa_streak_only_fixture() returns trigger
language plpgsql as $guard$
begin
  if new.medal_id in ('care_streak_3','care_streak_7','care_streak_14')
    and not exists(select 1 from pg_temp.qa_streak_ids q where q.id=new.plant_id) then return null; end if;
  return new;
end
$guard$;
create trigger qa_streak_only_fixture before insert on bloomverse_private.bv_game_achievements
  for each row execute function pg_temp.qa_streak_only_fixture();
do $history$
declare
  u uuid := (select id from qa_streak_ids where key='owner');
  historic uuid := (select id from qa_streak_ids where key='historic');
  vacation uuid := (select id from qa_streak_ids where key='vacation');
  irregular uuid := (select id from qa_streak_ids where key='irregular');
  live uuid := (select id from qa_streak_ids where key='live');
  t timestamptz := (select at_time from qa_streak_times where key='base');
  live_t timestamptz := (select at_time from qa_streak_times where key='live');
begin
  insert into auth.users(id,email)
    select id,'streak-qa-'||id::text||'@example.invalid' from qa_streak_ids where key in ('owner','visitor');
  insert into bloomverse_private.bv_beta_members(user_id,accepted_at)
    select id,clock_timestamp() from qa_streak_ids where key in ('owner','visitor');
  insert into public.bv_plants(id,owner_id,name,species,avatar,is_public)
    select id,u,'Care streak QA '||key,U&'\0424\0438\043A\0443\0441','fred',key='historic'
    from qa_streak_ids where key not in ('owner','visitor');
  update bloomverse_private.bv_game_profiles g set
    activated_at=case when g.plant_id=live then live_t else t end,care_days=1
  where g.plant_id in (historic,vacation,irregular,live);
  insert into bloomverse_private.bv_game_schedules(plant_id,starts_at,days) values
    (historic,t,1),(vacation,t,1),(irregular,t,7),(irregular,t+interval '168 hours',3),
    (irregular,t+interval '312 hours',1),(live,live_t,1);
  insert into bloomverse_private.bv_game_vacations(plant_id,starts_at,ends_at) values
    (vacation,t+interval '30 hours',t+interval '72 hours'),
    (vacation,t+interval '121 hours',t+interval '146 hours');
  insert into bloomverse_private.bv_game_completed_care(plant_id,window_start,completed_at)
    select historic,t+n*interval '24 hours',t+n*interval '24 hours'+interval '1 hour'
    from generate_series(0,16) n where n<>14;
  insert into bloomverse_private.bv_game_completed_care(plant_id,window_start,completed_at) values
    (vacation,t,t+interval '1 hour'),(vacation,t+interval '24 hours',t+interval '25 hours'),
    (vacation,t+interval '72 hours',t+interval '73 hours'),(vacation,t+interval '144 hours',t+interval '149 hours'),
    (irregular,t,t+interval '1 hour'),(irregular,t+interval '168 hours',t+interval '169 hours'),
    (irregular,t+interval '240 hours',t+interval '241 hours'),
    (live,live_t,live_t+interval '5 minutes'),(live,live_t+interval '24 hours',live_t+interval '24 hours 5 minutes');
  insert into bloomverse_private.bv_game_xp(plant_id,source_key,amount,is_care) values
    (historic,'qa-old-xp',20,false),(live,'qa-daily-cap',40,true);
  insert into bloomverse_private.bv_game_wallets(owner_id,coins) values(u,37);
end
$history$;`;
const checks = String.raw`do $checks$
declare
  u uuid := (select id from qa_streak_ids where key='owner');
  visitor uuid := (select id from qa_streak_ids where key='visitor');
  historic uuid := (select id from qa_streak_ids where key='historic');
  vacation uuid := (select id from qa_streak_ids where key='vacation');
  irregular uuid := (select id from qa_streak_ids where key='irregular');
  live uuid := (select id from qa_streak_ids where key='live');
  draft uuid := (select id from qa_streak_ids where key='draft');
  t timestamptz := (select at_time from qa_streak_times where key='base');
  live_t timestamptz := (select at_time from qa_streak_times where key='live');
  request_id uuid := gen_random_uuid();
  data jsonb;
  reply jsonb;
begin
  assert not exists(
    select 1 from (values ('anon'),('authenticated'),('service_role')) roles(role_name)
    where has_function_privilege(role_name,'bloomverse_private.bv_game_care_streak_counts(uuid,timestamptz)','EXECUTE')
       or has_function_privilege(role_name,'bloomverse_private.bv_game_care_streak_json(uuid,timestamptz)','EXECUTE')
       or has_function_privilege(role_name,'bloomverse_private.bv_game_award_care_streak()','EXECUTE')
       or has_table_privilege(role_name,'bloomverse_private.bv_game_completed_care','INSERT')
  ), 'care history or awards granted to browser roles';
  assert has_function_privilege('authenticated','public.bv_game_snapshot(uuid)','EXECUTE')
    and not has_function_privilege('anon','public.bv_game_snapshot(uuid)','EXECUTE'), 'snapshot ACL regression';
  assert (select count(*)=3 from bloomverse_private.bv_game_achievements a where a.plant_id=historic and a.medal_id like 'care_streak_%'),
    'historic qualifying runs did not receive all three awards';
  assert (select sum(x.amount)=20 from bloomverse_private.bv_game_xp x where x.plant_id=historic)
    and (select w.coins=37 from bloomverse_private.bv_game_wallets w where w.owner_id=u), 'awards changed historic XP or coins';

  assert (select current_length=13 and best_length=13 from bloomverse_private.bv_game_care_streak_counts(historic,t+interval '312 hours')),
    'a not-yet-completed open window broke the run';
  assert (select current_length=14 and best_length=14 from bloomverse_private.bv_game_care_streak_counts(historic,t+interval '336 hours')),
    'completed streak did not survive next open window';
  assert (select current_length=0 and best_length=14 from bloomverse_private.bv_game_care_streak_counts(historic,t+interval '360 hours')),
    'missed window did not reset exactly at closing boundary';
  assert (select current_length=2 and best_length=14 from bloomverse_private.bv_game_care_streak_counts(historic,t+interval '392 hours')),
    'new run did not keep old best';

  data:=bloomverse_private.bv_game_care_streak_json(vacation,t+interval '48 hours');
  assert (data->>'current')::integer=2 and (data->>'paused')::boolean, 'vacation did not preserve a completed overlapping window';
  data:=bloomverse_private.bv_game_care_streak_json(vacation,t+interval '72 hours');
  assert (data->>'current')::integer=2 and not (data->>'paused')::boolean, 'return/open window did not preserve paused run';
  assert (select current_length=3 and best_length=3 from bloomverse_private.bv_game_care_streak_counts(vacation,t+interval '74 hours')),
    'overlapped incomplete window should be skipped';
  data:=bloomverse_private.bv_game_care_streak_json(vacation,t+interval '122 hours');
  assert (data->>'current')::integer=0 and (data->>'best')::integer=3 and (data->>'paused')::boolean,
    'a holiday started after a miss erased the miss';
  assert (select current_length=1 and best_length=3 from bloomverse_private.bv_game_care_streak_counts(vacation,t+interval '150 hours')),
    'resumed check after vacation did not count';

  assert (select current_length=1 and best_length=1 from bloomverse_private.bv_game_care_streak_counts(irregular,t+interval '167 hours')),
    'an interval between weekly checks fabricated a missed window';
  assert (select current_length=1 and best_length=1 from bloomverse_private.bv_game_care_streak_counts(irregular,t+interval '168 hours')),
    'new epoch boundary counted before completion';
  assert (select current_length=3 and best_length=3 from bloomverse_private.bv_game_care_streak_counts(irregular,t+interval '312 hours')),
    'historical schedule versions duplicated or broke a completed run';
  assert (select current_length=0 and best_length=3 from bloomverse_private.bv_game_care_streak_counts(irregular,t+interval '336 hours')),
    'new daily interval did not control missed window boundary';

  perform set_config('request.jwt.claim.sub',u::text,true);
  data:=public.bv_game_snapshot(draft)->'care'->'streak';
  assert data='{"current":0,"best":0,"paused":false,"nextMilestone":3,"earnedMilestones":[]}'::jsonb,'draft streak state mismatch';
  data:=public.bv_game_snapshot(historic)->'care'->'streak';
  assert (data->>'current')::integer=0 and (data->>'best')::integer=14
    and data->'nextMilestone'='null'::jsonb and data->'earnedMilestones'='[3,7,14]'::jsonb,'owner streak snapshot mismatch';
  assert (select a."earnedAt" is null from jsonb_to_recordset(public.bv_game_snapshot(live)->'achievements') as a(id text, "earnedAt" timestamptz)
    where a.id='care_streak_3'), 'threshold unlocked before third planned check';
  perform public.bv_game_action('journal',live,gen_random_uuid(),'{"kind":"watering","body":"QA journal only"}');
  assert (select current_length=2 from bloomverse_private.bv_game_care_streak_counts(live,clock_timestamp())), 'journal watering counted';
  assert not exists(select 1 from bloomverse_private.bv_game_achievements a where a.plant_id=live and a.medal_id='care_streak_3'),
    'new medal issued too early';
  reply:=public.bv_game_action('care',live,request_id,'{"outcome":"no_action"}');
  assert (reply->>'ok')::boolean and (reply->>'xp')::integer=0 and (reply->>'coins')::integer=0, 'care reward changed at daily XP cap';
  assert (select current_length=3 and best_length=3 from bloomverse_private.bv_game_care_streak_counts(live,clock_timestamp())),
    'accepted no-water check did not increment streak';
  assert (select count(*)=1 from bloomverse_private.bv_game_achievements a where a.plant_id=live and a.medal_id='care_streak_3'),
    'AFTER trigger did not see threshold completion';
  assert public.bv_game_action('care',live,request_id,'{"outcome":"no_action"}')=reply, 'retry replaced receipt';
  perform public.bv_game_action('care',live,gen_random_uuid(),'{"outcome":"watered"}');
  perform public.bv_game_action('options',live,gen_random_uuid(),'{"personality":"philosopher","bio":"","careDays":7}');
  perform public.bv_game_action('care',live,gen_random_uuid(),'{"outcome":"checked"}');
  assert (select count(*)=3 from bloomverse_private.bv_game_completed_care c where c.plant_id=live),
    'retries or schedule updates inserted extra completed windows';
  assert (select count(*)=1 from bloomverse_private.bv_game_achievements a where a.plant_id=live and a.medal_id='care_streak_3'),
    'retry or schedule change duplicated medal';
  assert (select count(*)=1 from bloomverse_private.bv_game_schedules s where s.plant_id=live and s.starts_at=live_t+interval '72 hours' and s.days=7),
    'game options did not preserve active window until the next version';
  assert (select sum(x.amount)=40 from bloomverse_private.bv_game_xp x where x.plant_id=live)
    and (select w.coins=37 from bloomverse_private.bv_game_wallets w where w.owner_id=u), 'award paid progression currency';

  data:=public.bv_export_my_data()->'game'->'careStreaks';
  assert exists(select 1 from jsonb_array_elements(data) entry
    where entry.value->>'plantId'=historic::text and (entry.value->>'best')::integer=14), 'streak missing from owner export';
  perform set_config('request.jwt.claim.sub',visitor::text,true);
  begin
    perform public.bv_game_snapshot(historic);
    raise exception 'Visitor can read private streak';
  exception when insufficient_privilege then null;
  end;
  assert public.bv_export_my_data()->'game'->'careStreaks'='[]'::jsonb, 'visitor export includes owner streaks';
  data:=public.bv_game_public_profile(historic);
  assert not data ? 'care' and (select count(*)=3 from jsonb_array_elements(data->'achievements') a where a.value->>'id' like 'care_streak_%'),
    'public view leaked streak statistics or removed public earned achievements';
  perform set_config('request.jwt.claim.sub',u::text,true);
  assert public.bv_delete_my_data(), 'owner deletion failed';
  assert not exists(select 1 from bloomverse_private.bv_game_achievements a where a.plant_id in (historic,live))
    and not exists(select 1 from bloomverse_private.bv_game_completed_care c where c.plant_id in (historic,live))
    and public.bv_export_my_data()->'game'->'careStreaks'='[]'::jsonb, 'streak history survived deletion';
end
$checks$;`;

try {
  let migrationBody = '';
  if (!flags.length) {
    const location = new URL('../supabase/migrations/202611280014_care_streaks.sql', import.meta.url);
    const migration = (await readFile(location, 'utf8')).trim();
    assert.match(migration, /^begin;\s[\s\S]+\scommit;$/);
    migrationBody = migration.replace(/^begin;\s*/, '').replace(/\s*commit;$/, '');
  }
  const sql = ['begin;', "set local lock_timeout = '2s';", 'set local plpgsql.check_asserts = on;',
    history, migrationBody, checks, 'rollback;'].join('\n');
  const result = execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: sql, stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8', timeout: 25_000,
  });
  assert.match(result, /^ROLLBACK\r?$/m);
  if (!flags.length) log('PASS migration with qualifying history seeded before migration, without backfill XP or coins');
  log('PASS care streak boundaries, vacation, schedule epochs, accepted no-water check, retry, medals, ACL, export and deletion');
} catch (failure) {
  const reason = String(failure.stderr ?? '').match(/^ERROR:\s+([^\r\n]+)$/m)?.[1];
  error(reason ?? 'Local care streak fixture failed.');
  process.exitCode = 1;
}
