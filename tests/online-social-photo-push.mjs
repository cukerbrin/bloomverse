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
lock table bloomverse_private.bv_push_subscriptions in share row exclusive mode;
do $check$
declare
  receiver uuid := gen_random_uuid();
  friend uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  plant uuid := gen_random_uuid();
  friend_plant uuid := gen_random_uuid();
  stranger_plant uuid := gen_random_uuid();
  fresh_plant uuid := gen_random_uuid();
  draft_plant uuid := gen_random_uuid();
  device_id uuid;
  moment timestamptz := clock_timestamp();
  day_zone text;
  quiet_zone text;
  endpoint text := 'https://fcm.googleapis.com/fcm/send/disposable-' || gen_random_uuid();
  pk text := repeat('A',87);
  ak text := repeat('B',22);
  default_prefs jsonb := '{"care":true,"photo":false,"gifts":false,"messages":false,"comments":false}';
  none_prefs jsonb := '{"care":false,"photo":false,"gifts":false,"messages":false,"comments":false}';
  social_prefs jsonb := '{"care":false,"photo":false,"gifts":true,"messages":true,"comments":true}';
  photo_prefs jsonb := '{"care":false,"photo":true,"gifts":false,"messages":false,"comments":false}';
  m1 uuid;
  m2 uuid;
  own_post uuid;
  c1 uuid;
  gift uuid;
  photo_id uuid;
  jobs jsonb;
  claim uuid;
  payload jsonb;
begin
  if exists(select 1 from bloomverse_private.bv_push_subscriptions) then
    raise exception 'Social/photo push rollback test requires a database without existing devices';
  end if;
  assert has_function_privilege('service_role','public.bv_push_preferences(uuid,text,jsonb)','EXECUTE'), 'service grant missing';
  assert not has_function_privilege('authenticated','public.bv_push_preferences(uuid,text,jsonb)','EXECUTE'), 'browser granted preferences RPC';
  assert not has_function_privilege('anon','public.bv_push_preferences(uuid,text,jsonb)','EXECUTE'), 'anon granted preferences RPC';
  assert not has_table_privilege('service_role','bloomverse_private.bv_push_social_events','SELECT'), 'queue accessible to service table API';
  assert not has_table_privilege('authenticated','bloomverse_private.bv_push_social_events','SELECT'), 'queue accessible to browser';
  assert (select relrowsecurity from pg_class where oid='bloomverse_private.bv_push_social_events'::regclass), 'queue RLS disabled';
  select name into day_zone from pg_timezone_names
    where name like 'Etc/%' and extract(hour from timezone(name,moment)) between 11 and 17 order by name limit 1;
  select name into quiet_zone from pg_timezone_names
    where name like 'Etc/%' and extract(hour from timezone(name,moment)) between 1 and 5 order by name limit 1;
  assert day_zone is not null and quiet_zone is not null, 'daylight/quiet test clocks missing';

  insert into auth.users(id,email) select id,'push-social-qa-'||id::text||'@example.invalid' from unnest(array[receiver,friend,stranger]) as id;
  insert into bloomverse_private.bv_beta_members(user_id,accepted_at)
    select id,moment from unnest(array[receiver,friend,stranger]) as id;
  insert into public.bv_plants(id,owner_id,name,species,avatar,is_public) values
    (plant,receiver,'QA receiver',U&'\0424\0438\043A\0443\0441','fred',true),
    (friend_plant,friend,'QA friend',U&'\0424\0438\043A\0443\0441','fred',true),
    (stranger_plant,stranger,'QA stranger',U&'\0424\0438\043A\0443\0441','fred',true),
    (fresh_plant,receiver,'QA fresh photo',U&'\0424\0438\043A\0443\0441','fred',false),
    (draft_plant,receiver,'QA draft',U&'\0424\0438\043A\0443\0441','fred',false);
  insert into public.bv_follows(from_plant_id,to_plant_id,created_at)
    values(plant,friend_plant,moment-interval '1 hour'),(friend_plant,plant,moment-interval '1 hour');
  perform bloomverse_private.bv_game_sync_photo(gen_random_uuid(),plant,moment-interval '192 hours',false,false);
  perform bloomverse_private.bv_game_sync_photo(gen_random_uuid(),friend_plant,moment-interval '192 hours',false,false);
  perform bloomverse_private.bv_game_sync_photo(gen_random_uuid(),fresh_plant,moment-interval '192 hours',false,false);
  perform bloomverse_private.bv_game_sync_photo(gen_random_uuid(),fresh_plant,moment-interval '1 hour',false,false);

  perform public.bv_push_device(receiver,'subscribe',endpoint,pk,ak,quiet_zone,'en');
  select s.id into device_id from bloomverse_private.bv_push_subscriptions s where owner_id=receiver;
  assert public.bv_push_device(receiver,'status',endpoint,null,null,null,null)->'preferences'=default_prefs, 'legacy defaults changed';
  assert public.bv_push_device(friend,'status',endpoint,null,null,null,null)
    =jsonb_build_object('enabled',false,'preferences',default_prefs), 'foreign settings revealed';
  assert public.bv_push_preferences(friend,endpoint,social_prefs) is null, 'foreign update was accepted';
  begin
    perform public.bv_push_preferences(receiver,endpoint,none_prefs||'{"messages":"true"}');
    raise exception 'String preference accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.bv_push_preferences(receiver,endpoint,none_prefs||'{"unknown":true}');
    raise exception 'Unknown preference accepted';
  exception when invalid_parameter_value then null;
  end;
  insert into public.bv_messages(sender_plant_id,recipient_plant_id,body,created_at)
    values(friend_plant,plant,'QA before opting in',clock_timestamp()) returning id into m1;
  assert not exists(select 1 from bloomverse_private.bv_push_social_events e where event_id=m1), 'pre-enable history added';
  assert public.bv_push_preferences(receiver,endpoint,social_prefs)->'preferences'=social_prefs, 'preferences not persisted';
  insert into public.bv_messages(sender_plant_id,recipient_plant_id,body,created_at)
    values(stranger_plant,plant,'QA stranger event',clock_timestamp()) returning id into m1;
  assert not exists(select 1 from bloomverse_private.bv_push_social_events e where event_id=m1), 'stranger push added';
  insert into public.bv_messages(sender_plant_id,recipient_plant_id,body,created_at)
    values(friend_plant,plant,'QA removed message',clock_timestamp()) returning id into m1;
  delete from public.bv_messages where id=m1;
  assert not exists(select 1 from bloomverse_private.bv_push_live_social(receiver,clock_timestamp()) e where event_id=m1),
    'deleted message remained actionable';
  insert into public.bv_messages(sender_plant_id,recipient_plant_id,body,created_at)
    values(friend_plant,plant,'QA friend old pair',clock_timestamp()) returning id into m1;
  delete from public.bv_follows f where f.from_plant_id=friend_plant and f.to_plant_id=plant;
  assert not exists(select 1 from bloomverse_private.bv_push_live_social(receiver,clock_timestamp()) e where event_id=m1), 'unfollow ignored';
  insert into public.bv_follows(from_plant_id,to_plant_id,created_at) values(friend_plant,plant,clock_timestamp());
  assert not exists(select 1 from bloomverse_private.bv_push_live_social(receiver,clock_timestamp()) e where event_id=m1), 'refollow resurrected old event';

  insert into public.bv_messages(sender_plant_id,recipient_plant_id,body,created_at)
    values(friend_plant,plant,'QA friend one',clock_timestamp()) returning id into m1;
  insert into public.bv_messages(sender_plant_id,recipient_plant_id,body,created_at)
    values(friend_plant,plant,'QA friend two',clock_timestamp()) returning id into m2;
  insert into public.bv_posts(plant_id,body) values(plant,'QA synthetic topic') returning id into own_post;
  insert into public.bv_comments(post_id,plant_id,body,created_at)
    values(own_post,friend_plant,'QA comment',clock_timestamp()) returning id into c1;
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'quiet device received a push';
  perform public.bv_push_device(receiver,'subscribe',endpoint,pk,ak,day_zone,'ru');
  assert public.bv_push_device(receiver,'status',endpoint,null,null,null,null)->'preferences'=social_prefs, 'legacy refresh reset preferences';
  jobs:=public.bv_push_claim_due(8);
  assert jsonb_array_length(jobs)=1 and jobs->0->>'kind'='message', 'message burst/cross-kind coalescing failed';
  claim:=(jobs->0->>'claimId')::uuid;
  assert (select count(*)=2 from bloomverse_private.bv_push_social_events e where e.claim_id=claim and e.event_id in(m1,m2)),
    'same-kind messages not coalesced';
  payload:=public.bv_push_due_device(device_id,claim);
  assert payload->>'kind'='message' and not payload ?| array['plantId','eventId','caption','text','message','sender'], 'private content or wrong kind';
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'social cooldown not enforced';
  perform set_config('request.jwt.claim.sub',receiver::text,true);
  perform public.bv_game_action('notifications_read',plant,gen_random_uuid(),'{}');
  assert public.bv_push_due_device(device_id,claim) is null, 'reading before delivery was ignored';
  assert not exists(select 1 from bloomverse_private.bv_push_live_social(receiver,clock_timestamp()) e where e.event_id=c1),
    'read comment remained actionable';

  update bloomverse_private.bv_push_social_events e set claimed_at=moment-interval '16 minutes' where e.claim_id=claim;
  insert into public.bv_comments(post_id,plant_id,body,created_at)
    values(own_post,friend_plant,'QA before block',clock_timestamp());
  jobs:=public.bv_push_claim_due(8);
  assert jsonb_array_length(jobs)=1 and jobs->0->>'kind'='comment', 'fresh friend comment did not claim';
  claim:=(jobs->0->>'claimId')::uuid;
  assert public.bv_push_due_device(device_id,claim)->>'kind'='comment', 'friend comment missing at dispatch';
  perform public.bv_block_plant(friend_plant,true);
  assert public.bv_push_due_device(device_id,claim) is null, 'blocked comment still dispatchable';
  perform public.bv_block_plant(friend_plant,false);
  insert into public.bv_follows(from_plant_id,to_plant_id,created_at)
    values(plant,friend_plant,clock_timestamp()),(friend_plant,plant,clock_timestamp());
  update bloomverse_private.bv_push_social_events e set claimed_at=moment-interval '16 minutes' where e.owner_id=receiver and claimed_at is not null;
  insert into public.bv_comments(post_id,plant_id,body,created_at)
    values(own_post,friend_plant,'QA old opt-in epoch',clock_timestamp());
  perform public.bv_push_preferences(receiver,endpoint,none_prefs);
  perform public.bv_push_preferences(receiver,endpoint,social_prefs);
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'old opt-in epoch leaked';
  insert into public.bv_comments(post_id,plant_id,body,created_at)
    values(own_post,friend_plant,'QA before post delete',clock_timestamp());
  jobs:=public.bv_push_claim_due(8);
  assert jsonb_array_length(jobs)=1 and jobs->0->>'kind'='comment', 'new opt-in epoch did not notify';
  claim:=(jobs->0->>'claimId')::uuid;
  delete from public.bv_posts where id=own_post;
  assert public.bv_push_due_device(device_id,claim) is null, 'deleted post comment still dispatchable';

  perform public.bv_game_action('gift_preferences',plant,gen_random_uuid(),'{"allowGifts":true}');
  perform set_config('request.jwt.claim.sub',friend::text,true);
  gift:=(public.bv_game_action('gift_send',friend_plant,gen_random_uuid(),
    jsonb_build_object('targetId',plant,'itemId','badge_friendship','caption','QA synthetic gift'))->>'id')::uuid;
  update bloomverse_private.bv_push_social_events e set claimed_at=moment-interval '16 minutes' where e.owner_id=receiver and claimed_at is not null;
  jobs:=public.bv_push_claim_due(8);
  assert jsonb_array_length(jobs)=1 and jobs->0->>'kind'='gift', 'real friend gift did not claim';
  claim:=(jobs->0->>'claimId')::uuid;
  perform set_config('request.jwt.claim.sub',receiver::text,true);
  perform public.bv_game_action('gift_open',plant,gen_random_uuid(),jsonb_build_object('giftId',gift));
  assert public.bv_push_due_device(device_id,claim) is null, 'already opened gift did not suppress pending push';
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'claimed social events replayed';

  perform public.bv_push_preferences(receiver,endpoint,photo_prefs);
  insert into bloomverse_private.bv_game_vacations(plant_id,starts_at,ends_at)
    values(plant,moment-interval '10 minutes',moment+interval '1 hour');
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'vacation, draft or fresh photo produced a reminder';
  delete from bloomverse_private.bv_game_vacations v where v.plant_id=plant;
  jobs:=public.bv_push_claim_due(8);
  assert jsonb_array_length(jobs)=1 and jobs->0->>'kind'='photo', 'overdue photo did not resume after vacation';
  claim:=(jobs->0->>'claimId')::uuid;
  assert public.bv_push_due_device(device_id,claim)->>'kind'='photo', 'weekly photo dispatch missing';
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'duplicate weekly photo claim';
  photo_id:=gen_random_uuid();
  perform bloomverse_private.bv_game_sync_photo(photo_id,plant,moment-interval '1 minute',false,false);
  assert public.bv_push_due_device(device_id,claim) is null, 'new accepted photo did not suppress pending dispatch';
  perform bloomverse_private.bv_game_sync_photo(photo_id,plant,null,false,true);
  assert public.bv_push_claim_due(8)='[]'::jsonb, 'rolling 7-day duplicate after photo deletion';
  assert exists(select 1 from bloomverse_private.bv_push_unclaimed_windows(receiver,'photo',moment+interval '169 hours') d where d.plant_id=plant),
    'next overdue week not eligible';

  payload:=public.bv_export_my_data()->'push'->'devices'->0;
  assert payload->'preferences'=photo_prefs and not payload ?| array['endpoint','p256dh','auth','id'], 'private export shape incorrect';
  assert public.bv_delete_my_data(), 'account data deletion failed';
  assert not exists(select 1 from bloomverse_private.bv_push_subscriptions s where s.owner_id=receiver), 'preferences survived data deletion';
  assert not exists(select 1 from bloomverse_private.bv_push_social_events e where e.owner_id=receiver), 'queue survived data deletion';
  assert not exists(select 1 from bloomverse_private.bv_push_reminders r where r.owner_id=receiver), 'reminders survived data deletion';
end;
$check$;
rollback;
`;

try {
  const result = execFileSync(docker, ['exec', '-i', database, 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: sql, stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8', timeout: 20_000,
  });
  assert.match(result, /^ROLLBACK\r?$/m);
  log('PASS push preferences, friend-only social sources, opt-in epochs, privacy, coalescing, cooldown, photo cadence and deletion');
} catch (failure) {
  const reason = String(failure.stderr ?? '').match(/^ERROR:\s+([^\r\n]+)$/m)?.[1];
  error(reason ?? 'Local social/photo push SQL fixture failed.');
  process.exitCode = 1;
}
