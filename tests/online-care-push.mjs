import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import process from 'node:process';

const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
const database = process.env.BLOOM_ONLINE_DB_CONTAINER ?? 'bloomverse-db';
assert.match(database, /^[a-z][a-z0-9_.-]*$/i);

const sql = String.raw`begin;
set local lock_timeout = '2s';
set local plpgsql.check_asserts = on;
-- Only run the global scheduler with disposable device rows and never call a provider.
lock table bloomverse_private.bv_push_subscriptions in share row exclusive mode;
do $check$
declare
  u uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  unaccepted uuid := gen_random_uuid();
  pending1 uuid := gen_random_uuid();
  pending2 uuid := gen_random_uuid();
  completed uuid := gen_random_uuid();
  vacation uuid := gen_random_uuid();
  draft uuid := gen_random_uuid();
  quiet_plant uuid := gen_random_uuid();
  at_time timestamptz := pg_catalog.clock_timestamp();
  weekday_zone text;
  quiet_zone text;
  disposable_base text := 'https://fcm.googleapis.com/fcm/send/disposable-';
  endpoint text := disposable_base || gen_random_uuid();
  quiet_endpoint text := disposable_base || gen_random_uuid();
  public_key text := repeat('A',87);
  auth_key text := repeat('B',22);
  d uuid;
  device jsonb;
  jobs jsonb;
  job uuid;
  export_result jsonb;
  i integer;
begin
  if exists(select 1 from bloomverse_private.bv_push_subscriptions) then
    raise exception 'Push rollback test requires a database without existing devices';
  end if;
  assert has_function_privilege('service_role','public.bv_push_claim_due(integer)','EXECUTE'), 'scheduler role cannot claim';
  assert has_function_privilege('service_role','public.bv_push_device(uuid,text,text,text,text,text,text)','EXECUTE'), 'server role cannot manage devices';
  assert not exists (
    select 1 from (values ('anon'),('authenticated')) as roles(db_role)
    where has_function_privilege(db_role,'public.bv_push_claim_due(integer)','EXECUTE')
       or has_function_privilege(db_role,'public.bv_push_due_device(uuid,uuid)','EXECUTE')
       or has_function_privilege(db_role,'public.bv_push_device(uuid,text,text,text,text,text,text)','EXECUTE')
       or has_function_privilege(db_role,'public.bv_push_expired(uuid,timestamptz)','EXECUTE')
  ), 'browser can execute internal push RPC';
  assert not exists (
    select 1 from (values ('anon'),('authenticated'),('service_role')) as roles(db_role)
    where has_any_column_privilege(db_role,'bloomverse_private.bv_push_subscriptions','SELECT')
       or has_any_column_privilege(db_role,'bloomverse_private.bv_push_subscriptions','INSERT')
       or has_any_column_privilege(db_role,'bloomverse_private.bv_push_reminders','SELECT')
       or has_any_column_privilege(db_role,'bloomverse_private.bv_push_reminders','INSERT')
  ), 'private push rows can be accessed directly';
  assert (select count(*)=2 from pg_class where oid in (
    'bloomverse_private.bv_push_subscriptions'::regclass,'bloomverse_private.bv_push_reminders'::regclass) and relrowsecurity), 'push RLS is disabled';
  assert not bloomverse_private.bv_push_daytime('America/Toronto','2026-01-01 13:00:00+00'), 'quiet morning in EST';
  assert bloomverse_private.bv_push_daytime('America/Toronto','2026-07-01 13:00:00+00'), 'daylight start in EDT';
  assert not bloomverse_private.bv_push_daytime('America/Toronto','2026-07-02 01:00:00+00'), '21:00 is quiet';
  select name into weekday_zone from pg_timezone_names
    where name like 'Etc/%' and extract(hour from pg_catalog.timezone(name,at_time)) between 11 and 17
    order by name limit 1;
  select name into quiet_zone from pg_timezone_names
    where name like 'Etc/%' and extract(hour from pg_catalog.timezone(name,at_time)) between 1 and 5
    order by name limit 1;
  assert weekday_zone is not null and quiet_zone is not null, 'real-time fixture zones missing';

  insert into auth.users(id,email)
    select v,'care-push-qa-'||v::text||'@example.invalid' from unnest(array[u,other,unaccepted]) as v;
  insert into bloomverse_private.bv_beta_members(user_id,accepted_at) values(u,at_time),(other,at_time),(unaccepted,null);
  begin
    perform public.bv_push_device(unaccepted,'list',null,null,null,null,null);
    raise exception 'Unaccepted owner can manage push';
  exception when insufficient_privilege then null;
  end;

  assert (public.bv_push_device(u,'list',null,null,null,null,null)->>'devices')::int=0, 'push initially disabled';
  assert (public.bv_push_device(u,'subscribe',endpoint,public_key,auth_key,weekday_zone,'ru')->>'ok')::boolean,
    'owner cannot subscribe';
  assert not (public.bv_push_device(other,'status',endpoint,null,null,null,null)->>'enabled')::boolean, 'foreign endpoint status exposed';
  assert public.bv_push_device(other,'test',endpoint,null,null,null,null) is null, 'foreign endpoint test accepted';
  perform public.bv_push_device(other,'unsubscribe',endpoint,null,null,null,null);
  assert (public.bv_push_device(u,'status',endpoint,null,null,null,null)->>'enabled')::boolean, 'foreign unsubscribe removed device';
  begin
    perform public.bv_push_device(other,'subscribe',endpoint,public_key,auth_key,weekday_zone,'en');
    raise exception 'Existing device transferred unexpectedly';
  exception when sqlstate 'BVP01' then null;
  end;
  for i in 1..4 loop
    perform public.bv_push_device(u,'subscribe',endpoint||'-'||i,public_key,auth_key,weekday_zone,'en');
  end loop;
  assert (public.bv_push_device(u,'list',null,null,null,null,null)->>'devices')::int=5, 'device count incorrect';
  begin
    perform public.bv_push_device(u,'subscribe',endpoint||'-new',public_key,auth_key,weekday_zone,'en');
    raise exception 'Sixth subscription accepted';
  exception when program_limit_exceeded then null;
  end;
  perform public.bv_push_device(u,'subscribe',endpoint,public_key,auth_key,weekday_zone,'ru');
  device := public.bv_push_device(u,'test',endpoint,null,null,null,null);
  assert device->>'endpoint'=endpoint, 'eligible test device unavailable';
  d := (device->>'id')::uuid;
  begin
    perform public.bv_push_device(u,'test',endpoint,null,null,null,null);
    raise exception 'Test push cooldown not enforced';
  exception when program_limit_exceeded then null;
  end;
  perform public.bv_push_expired(d,(device->>'updatedAt')::timestamptz-interval '1 microsecond');
  assert (public.bv_push_device(u,'status',endpoint,null,null,null,null)->>'enabled')::boolean, 'stale expiry removed current revision';

  perform public.bv_push_device(other,'subscribe',quiet_endpoint,public_key,auth_key,quiet_zone,'en');
  insert into public.bv_plants(id,owner_id,name,species,avatar)
    select id,u,'Push QA',U&'\0424\0438\043A\0443\0441','fred' from unnest(array[pending1,pending2,completed,vacation,draft]) as id;
  insert into public.bv_plants(id,owner_id,name,species,avatar)
    values(quiet_plant,other,'Quiet push QA',U&'\0424\0438\043A\0443\0441','fred');
  perform bloomverse_private.bv_game_sync_photo(gen_random_uuid(),p,at_time-interval '1 hour',false,false)
    from unnest(array[pending1,pending2,completed,vacation,quiet_plant]) as p;
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform public.bv_game_action('care',completed,gen_random_uuid(),'{"outcome":"checked"}');
  perform public.bv_game_action('vacation',vacation,gen_random_uuid(),'{"days":1}');

  jobs := public.bv_push_claim_due(8);
  assert jsonb_array_length(jobs)=1, 'due plants must coalesce into one account notification';
  assert jsonb_array_length(jobs->0->'deviceIds')=5, 'eligible devices missing';
  assert (jobs->0->'deviceIds'->>0)::uuid=d, 'most recently registered eligible device is first';
  job := (jobs->0->>'claimId')::uuid;
  assert (select count(*) from bloomverse_private.bv_push_reminders r where r.claim_id=job)=2, 'nonpending plants caused extra reminders';
  assert not exists(select 1 from bloomverse_private.bv_push_reminders r where r.claim_id=job and r.plant_id not in (pending1,pending2)),
    'completed/vacation/draft/quiet plants must be skipped';
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'same soil window sent twice';
  assert public.bv_push_due_device(d,job)->>'endpoint'=endpoint, 'fresh due claim no longer dispatchable';
  perform public.bv_game_action('care',pending1,gen_random_uuid(),'{"outcome":"checked"}');
  assert public.bv_push_due_device(d,job) is not null, 'remaining pending plant lost';
  perform public.bv_game_action('care',pending2,gen_random_uuid(),'{"outcome":"checked"}');
  assert public.bv_push_due_device(d,job) is null, 'dispatch not suppressed after care completion';

  export_result:=public.bv_export_my_data()->'push'->'devices';
  assert jsonb_array_length(export_result)=5, 'opt-in settings missing from export';
  assert not exists(select 1 from jsonb_array_elements(export_result) e where e.value ?| array['endpoint','p256dh','auth','id']),
    'export includes secret device data';
  perform public.bv_push_expired(d,(device->>'updatedAt')::timestamptz);
  assert not (public.bv_push_device(u,'status',endpoint,null,null,null,null)->>'enabled')::boolean, 'expired device survived';
  assert public.bv_delete_my_data(), 'could not delete garden';
  assert (public.bv_push_device(u,'list',null,null,null,null,null)->>'devices')::int=0, 'push subscriptions survived deletion';
  assert not exists(select 1 from bloomverse_private.bv_push_reminders r where r.owner_id=u), 'reminders survived deletion';
  assert (public.bv_push_device(other,'list',null,null,null,null,null)->>'devices')::int=1, 'another account changed after deletion';
end;
$check$;
rollback;
`;

try {
  const result = execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: sql, stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8', timeout: 15_000,
  });
  assert.match(result, /^ROLLBACK\r?$/m);
  log('PASS push SQL grants, device ownership/cap, test cooldown, quiet hours, care eligibility, coalescing, deduplication, export and deletion');
} catch (failure) {
  const reason = String(failure.stderr ?? '').match(/^ERROR:\s+([^\r\n]+)$/m)?.[1];
  error(reason ?? 'Local push SQL fixture failed.');
  process.exitCode = 1;
}
