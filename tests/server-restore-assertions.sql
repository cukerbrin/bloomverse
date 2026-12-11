\set ON_ERROR_STOP on
\set VERBOSITY terse
\set QUIET 1

begin isolation level repeatable read read only;
set local timezone = 'UTC';
set local plpgsql.check_asserts = on;

do $probe_guard$
begin
  if pg_catalog.current_database() <> 'bloomverse_restore_probe'
    or pg_catalog.current_setting('bloomverse.restore_probe',true) is distinct from 'yes'
    or pg_catalog.current_setting('transaction_read_only') <> 'on' then
    raise exception 'Use only the isolated, read-only BLOOMVERSE restore clone';
  end if;
  if pg_catalog.current_setting('bloomverse.probe.require_fixture',true)='yes' then
    assert pg_catalog.to_regclass('bloomverse_private.bv_restore_probe_fixture') is not null,
      'Required synthetic fixture marker was not restored';
    assert (select count(*)=1 from bloomverse_private.bv_restore_probe_fixture), 'Synthetic marker is not unique';
  end if;
end
$probe_guard$;

do $restore_acl$
declare
  v_private_table text;
  v_public_table text;
  v_rpc text;
begin
  assert (select count(*)=5 from pg_catalog.pg_roles where rolname in
    ('anon','authenticated','service_role','authenticator','supabase_auth_admin')), 'Supabase roles missing';
  assert pg_catalog.pg_has_role('authenticator','anon','MEMBER')
    and pg_catalog.pg_has_role('authenticator','authenticated','MEMBER')
    and pg_catalog.pg_has_role('authenticator','service_role','MEMBER'), 'Proxy role membership missing';
  assert not exists(select 1 from pg_catalog.pg_roles where rolname in ('anon','authenticated','authenticator')
    and (rolsuper or rolbypassrls)), 'A browser role bypasses RLS';
  assert pg_catalog.has_table_privilege('supabase_auth_admin','auth.users','SELECT')
    and not pg_catalog.has_any_column_privilege('authenticated','auth.users','SELECT')
    and not pg_catalog.has_any_column_privilege('anon','auth.users','SELECT'), 'Auth table permissions changed';

  foreach v_public_table in array array['bv_plants','bv_posts','bv_comments','bv_follows','bv_messages','bv_blocks','bv_reports'] loop
    assert (select c.relrowsecurity from pg_catalog.pg_class c where c.oid=('public.'||v_public_table)::regclass),
      'RLS missing on a social table';
    assert not pg_catalog.has_any_column_privilege('anon','public.'||v_public_table,'SELECT')
      and not pg_catalog.has_any_column_privilege('authenticated','public.'||v_public_table,'INSERT')
      and not pg_catalog.has_any_column_privilege('authenticated','public.'||v_public_table,'UPDATE')
      and not pg_catalog.has_table_privilege('authenticated','public.'||v_public_table,'DELETE'),
      'Direct social table permissions changed';
  end loop;
  assert pg_catalog.has_column_privilege('authenticated','public.bv_plants','id','SELECT')
    and not pg_catalog.has_column_privilege('authenticated','public.bv_plants','owner_id','SELECT')
    and pg_catalog.has_table_privilege('authenticated','public.bv_messages','SELECT'), 'Expected public projections changed';
  assert exists(select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='bv_plants' and policyname='bv_plants_read')
    and exists(select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='bv_messages' and policyname='bv_messages_read'),
    'Expected owner/participant policies missing';

  foreach v_private_table in array array[
    'bv_beta_invites','bv_beta_members','bv_photos','bv_photo_reviews','bv_game_journal',
    'bv_game_completed_care','bv_game_wallets','bv_game_achievements','bv_game_receipts',
    'bv_game_decoration_gifts','bv_poll_votes','bv_push_subscriptions','bv_push_social_events'
  ] loop
    assert (select c.relrowsecurity from pg_catalog.pg_class c where c.oid=('bloomverse_private.'||v_private_table)::regclass),
      'RLS missing on a private table';
    assert not exists(
      select 1 from (values ('anon'),('authenticated'),('service_role')) as roles(role_name)
      where pg_catalog.has_any_column_privilege(role_name,'bloomverse_private.'||v_private_table,'SELECT')
        or pg_catalog.has_any_column_privilege(role_name,'bloomverse_private.'||v_private_table,'INSERT')
        or pg_catalog.has_any_column_privilege(role_name,'bloomverse_private.'||v_private_table,'UPDATE')
        or pg_catalog.has_table_privilege(role_name,'bloomverse_private.'||v_private_table,'DELETE')
    ), 'Direct private table permissions changed';
  end loop;

  foreach v_rpc in array array['public.bv_game_snapshot(uuid)','public.bv_export_my_data()','public.bv_game_action(text,uuid,uuid,jsonb)'] loop
    assert pg_catalog.has_function_privilege('authenticated',v_rpc,'EXECUTE')
      and not pg_catalog.has_function_privilege('anon',v_rpc,'EXECUTE')
      and not pg_catalog.has_function_privilege('service_role',v_rpc,'EXECUTE'), 'Browser RPC role grants changed';
  end loop;
  foreach v_rpc in array array['public.bv_photo_read(uuid,uuid)','public.bv_photo_list(uuid,uuid)','public.bv_album_export(uuid,uuid)',
    'public.bv_push_preferences(uuid,text,jsonb)','public.bv_push_claim_due(integer)'] loop
    assert pg_catalog.has_function_privilege('service_role',v_rpc,'EXECUTE')
      and not pg_catalog.has_function_privilege('anon',v_rpc,'EXECUTE')
      and not pg_catalog.has_function_privilege('authenticated',v_rpc,'EXECUTE'), 'Service RPC role grants changed';
  end loop;
  foreach v_rpc in array array['bloomverse_private.bv_game_care_streak_json(uuid,timestamptz)',
    'bloomverse_private.bv_game_action_base(text,uuid,uuid,jsonb)','bloomverse_private.bv_photo_review_checked(uuid,text,boolean)'] loop
    assert not exists(select 1 from (values ('anon'),('authenticated'),('service_role')) as roles(role_name)
      where pg_catalog.has_function_privilege(role_name,v_rpc,'EXECUTE')), 'A private helper is exposed';
  end loop;

  assert (select count(*)=3 from bloomverse_private.bv_game_medals where id in ('care_streak_3','care_streak_7','care_streak_14')),
    'Expected schema through 014 has not been restored';
  assert exists(select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_proc f on f.oid=t.tgfoid
    where t.tgrelid='bloomverse_private.bv_game_completed_care'::regclass
      and t.tgname='bv_game_care_streak_awards' and t.tgenabled in ('O','A') and f.prosecdef),
    'Care streak award trigger is missing or disabled';
  assert exists(select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_proc f on f.oid=t.tgfoid
    where t.tgrelid='bloomverse_private.bv_photos'::regclass
      and t.tgname='bv_photo_sync_game' and t.tgenabled in ('O','A') and f.prosecdef),
    'Photo sync trigger is missing or disabled';
end
$restore_acl$;
\echo PASS restored roles, RPC grants, privacy policies and progression/photo triggers

do $restore_game$
declare
  v_plant uuid;
  v_owner uuid;
  v_visitor uuid;
  v_owner_plants uuid[];
  v_journal_count integer;
  v_coins integer;
  v_has_care_history boolean;
  v_streak jsonb;
  v_snapshot jsonb;
  v_export jsonb;
  v_fixture boolean:=pg_catalog.current_setting('bloomverse.probe.require_fixture',true) is not distinct from 'yes';
  v_recorded_at timestamptz;
  v_note uuid;
begin
  if v_fixture then
    select p.id,p.owner_id,f.observer_id,f.recorded_at,f.note_id into v_plant,v_owner,v_visitor,v_recorded_at,v_note
    from bloomverse_private.bv_restore_probe_fixture f
    join public.bv_plants p on p.id=f.plant_id and p.owner_id=f.owner_id
    join bloomverse_private.bv_beta_members m on m.user_id=f.owner_id and m.accepted_at is not null
    join bloomverse_private.bv_beta_members visitor on visitor.user_id=f.observer_id and visitor.accepted_at is not null;
    assert found, 'Required synthetic owner, plant or accepted visitor missing';
  else
    select p.id,p.owner_id into v_plant,v_owner
    from public.bv_plants p join bloomverse_private.bv_beta_members m on m.user_id=p.owner_id and m.accepted_at is not null
    order by exists(select 1 from bloomverse_private.bv_game_journal j where j.plant_id=p.id) desc,
      exists(select 1 from bloomverse_private.bv_game_completed_care c where c.plant_id=p.id) desc,
      exists(select 1 from bloomverse_private.bv_photos f where f.plant_id=p.id) desc,p.id limit 1;
    select m.user_id into v_visitor from bloomverse_private.bv_beta_members m
    where m.accepted_at is not null and m.user_id<>v_owner order by m.user_id limit 1;
  end if;
  perform pg_catalog.set_config('bloomverse.probe.owner_coverage',(v_plant is not null)::text,true);
  perform pg_catalog.set_config('bloomverse.probe.foreign_coverage','false',true);
  perform pg_catalog.set_config('bloomverse.probe.journal_coverage','false',true);
  perform pg_catalog.set_config('bloomverse.probe.streak_coverage','false',true);
  if v_plant is null then return; end if;

  select pg_catalog.array_agg(p.id) into v_owner_plants from public.bv_plants p where p.owner_id=v_owner;
  select count(*) into v_journal_count from bloomverse_private.bv_game_journal j where j.plant_id=v_plant;
  select exists(select 1 from bloomverse_private.bv_game_completed_care c where c.plant_id=v_plant) into v_has_care_history;
  perform pg_catalog.set_config('bloomverse.probe.journal_coverage',(v_journal_count>0)::text,true);
  perform pg_catalog.set_config('bloomverse.probe.streak_coverage',v_has_care_history::text,true);
  select coalesce((select w.coins from bloomverse_private.bv_game_wallets w where w.owner_id=v_owner),0) into v_coins;
  v_streak:=bloomverse_private.bv_game_care_streak_json(v_plant,pg_catalog.statement_timestamp());
  if v_fixture then
    assert bloomverse_private.bv_game_care_streak_json(v_plant,v_recorded_at)
      ='{"current":3,"best":3,"paused":false,"nextMilestone":7,"earnedMilestones":[3]}'::jsonb,
      'Synthetic streak differs at its recorded point in time';
    assert v_journal_count=4 and v_coins=37
      and (select count(*)=3 from bloomverse_private.bv_game_completed_care c where c.plant_id=v_plant)
      and (select sum(x.amount)=60 and count(*)=3 from bloomverse_private.bv_game_xp x where x.plant_id=v_plant and x.is_care)
      and (select sum(x.amount)=80 from bloomverse_private.bv_game_xp x where x.plant_id=v_plant), 'Synthetic care, XP or wallet totals differ';
  end if;

  perform pg_catalog.set_config('request.jwt.claim.sub',v_owner::text,true);
  execute 'set local role authenticated';
  assert exists(select 1 from public.bv_plants p where p.id=v_plant), 'Restored owner cannot see own plant';
  v_snapshot:=public.bv_game_snapshot(v_plant);
  assert v_snapshot->'plant'->>'id'=v_plant::text
    and pg_catalog.jsonb_array_length(v_snapshot->'journal')=v_journal_count
    and (v_snapshot->'wallet'->>'coins')::integer=v_coins
    and v_snapshot->'care'->'streak'=v_streak, 'Owner snapshot does not match restored state';
  assert (v_streak->>'current')::integer<=(v_streak->>'best')::integer
    and pg_catalog.jsonb_typeof(v_streak->'earnedMilestones')='array', 'Care streak state is inconsistent';
  if v_fixture then
    assert (v_snapshot->'progress'->>'xp')::integer=80
      and exists(select 1 from pg_catalog.jsonb_array_elements(v_snapshot->'journal') j
        where j.value->>'id'=v_note::text and j.value->>'kind'='note')
      and exists(select 1 from pg_catalog.jsonb_array_elements(v_snapshot->'achievements') a
        where a.value->>'id'='care_streak_3' and a.value->>'earnedAt' is not null), 'Synthetic note or award missing from owner snapshot';
  end if;
  v_export:=public.bv_export_my_data();
  assert not exists(select 1 from pg_catalog.jsonb_array_elements(v_export->'plants') p
    where not ((p.value->>'id')::uuid=any(v_owner_plants)) or p.value ? 'owner_id'), 'Owner export includes internal plant ownership data';
  assert exists(select 1 from pg_catalog.jsonb_array_elements(v_export->'game'->'careStreaks') s
    where s.value->>'plantId'=v_plant::text and s.value-'plantId'=v_streak), 'Owner export is missing restored care streaks';
  assert not exists(select 1 from pg_catalog.jsonb_array_elements(v_export->'game'->'journal') j
      where j.value ? 'source_key' or not ((j.value->>'plant_id')::uuid=any(v_owner_plants)))
    and not exists(select 1 from pg_catalog.jsonb_array_elements(v_export->'push'->'devices') s
      where s.value ?| array['id','endpoint','p256dh','auth','auth_key']), 'Owner export did not redact journal or push internals';
  execute 'reset role';

  if v_visitor is not null then
    perform pg_catalog.set_config('request.jwt.claim.sub',v_visitor::text,true);
    execute 'set local role authenticated';
    begin
      perform public.bv_game_snapshot(v_plant);
      raise exception 'A different accepted account read the owner snapshot';
    exception when insufficient_privilege then null;
    end;
    v_export:=public.bv_export_my_data();
    assert not exists(select 1 from pg_catalog.jsonb_array_elements(v_export->'game'->'careStreaks') s
      where s.value->>'plantId'=v_plant::text), 'Another account export includes owner streak';
    execute 'reset role';
    perform pg_catalog.set_config('bloomverse.probe.foreign_coverage','true',true);
  end if;
  perform pg_catalog.set_config('request.jwt.claim.sub','',true);
end
$restore_game$;
select pg_catalog.current_setting('bloomverse.probe.owner_coverage') as owner_coverage,
  pg_catalog.current_setting('bloomverse.probe.foreign_coverage') as foreign_coverage,
  pg_catalog.current_setting('bloomverse.probe.journal_coverage') as journal_coverage,
  pg_catalog.current_setting('bloomverse.probe.streak_coverage') as streak_coverage \gset
\if :owner_coverage
\echo PASS sampled restored owner snapshot, wallet, streak projection and redacted export
\if :journal_coverage
\echo PASS restored journal rows visible in sampled owner snapshot
\else
\echo PASS empty-journal projection checked for the sampled owner
\endif
\if :streak_coverage
\echo PASS streak projection checked for a sampled plant with restored care history
\else
\echo PASS streak projection checked without a care-history row for the sampled plant
\endif
\else
\echo PASS owner projection schema and ACL only, no accepted-owned plants in archive
\endif
\if :foreign_coverage
\echo PASS a different accepted account cannot read the restored owner snapshot or export its streak
\else
\echo PASS owner projection ACL checked, no different accepted account sampled
\endif

do $restore_photos$
declare
  v_photo record;
  v_expected bytea[];
  v_actual bytea[];
  v_uninvited uuid:=pg_catalog.gen_random_uuid();
  v_visitor uuid;
  v_album jsonb;
  v_fixture boolean:=pg_catalog.current_setting('bloomverse.probe.require_fixture',true) is not distinct from 'yes';
begin
  if v_fixture then
    select f.id,f.plant_id,f.content_hash,p.owner_id,false as is_shared into v_photo
    from bloomverse_private.bv_restore_probe_fixture fixture
    join bloomverse_private.bv_photos f on f.id=fixture.photo_id and f.plant_id=fixture.plant_id
    join public.bv_plants p on p.id=f.plant_id and p.owner_id=fixture.owner_id
    where f.content_hash=fixture.photo_hash and f.width=32 and f.height=24 and f.accepted_at is not null
      and f.requested_at is null and f.approved_at is null;
    assert found, 'Required synthetic private photo, approval status or byte hash differs';
    select f.observer_id into v_visitor from bloomverse_private.bv_restore_probe_fixture f;
  else
    select f.id,f.plant_id,f.content_hash,p.owner_id,(f.approved_at is not null and p.is_public) as is_shared into v_photo
    from bloomverse_private.bv_photos f join public.bv_plants p on p.id=f.plant_id
    join bloomverse_private.bv_beta_members m on m.user_id=p.owner_id and m.accepted_at is not null
    order by (f.approved_at is not null and p.is_public),f.id limit 1;
    select m.user_id into v_visitor from bloomverse_private.bv_beta_members m
    where m.accepted_at is not null and m.user_id<>v_photo.owner_id
      and (not v_photo.is_shared or bloomverse_private.bv_are_blocked(m.user_id,v_photo.owner_id)) limit 1;
  end if;
  perform pg_catalog.set_config('bloomverse.probe.photo_coverage',(v_photo.id is not null)::text,true);
  perform pg_catalog.set_config('bloomverse.probe.photo_foreign_coverage','false',true);
  if v_photo.id is null then return; end if;

  select pg_catalog.array_agg(pg_catalog.sha256(f.jpeg) order by f.capture_date,f.id) into v_expected
  from bloomverse_private.bv_photos f where f.plant_id=v_photo.plant_id;
  execute 'set local role service_role';
  assert pg_catalog.sha256(pg_catalog.decode(public.bv_photo_read(v_photo.owner_id,v_photo.id),'base64'))=v_photo.content_hash,
    'Restored owner photo read did not return the stored JPEG bytes';
  assert public.bv_photo_read(v_uninvited,v_photo.id) is null, 'Photo visible without beta membership';
  if v_visitor is not null then
    assert public.bv_photo_read(v_visitor,v_photo.id) is null, 'Private or blocked photo visible to another account';
    perform pg_catalog.set_config('bloomverse.probe.photo_foreign_coverage','true',true);
  end if;
  v_album:=public.bv_album_export(v_photo.owner_id,v_photo.plant_id);
  select pg_catalog.array_agg(pg_catalog.sha256(pg_catalog.decode(f.value->>'inputBase64','base64')) order by f.ord) into v_actual
  from pg_catalog.jsonb_array_elements(v_album->'photos') with ordinality as f(value,ord);
  assert v_actual=v_expected and pg_catalog.jsonb_typeof(v_album->'notes')='array',
    'Restored photos or diary shape differs through the album endpoint';
  execute 'reset role';
end
$restore_photos$;
select pg_catalog.current_setting('bloomverse.probe.photo_coverage') as photo_coverage,
  pg_catalog.current_setting('bloomverse.probe.photo_foreign_coverage') as photo_foreign_coverage \gset
\if :photo_coverage
\echo PASS service RPC reproduced stored JPEG bytes and owner album, uninvited photo read denied
\else
\echo PASS photo schema, trigger and ACL only, no accepted-owner photos in archive
\endif
\if :photo_foreign_coverage
\echo PASS restored private or blocked photo denied to another accepted account
\else
\echo PASS photo access ACL checked without a private-photo sample for a different accepted account
\endif

do $restore_social$
declare
  v_message uuid;
  v_sender uuid;
  v_recipient uuid;
  v_visitor uuid;
  v_fixture boolean:=pg_catalog.current_setting('bloomverse.probe.require_fixture',true) is not distinct from 'yes';
begin
  assert not exists(select 1 from pg_catalog.pg_constraint c join pg_catalog.pg_namespace n on n.oid=c.connamespace
    where n.nspname in ('public','bloomverse_private') and c.conname like 'bv_%' and not c.convalidated),
    'A BLOOMVERSE constraint was restored without validation';
  if v_fixture then
    select d.id,p.owner_id,q.owner_id,f.observer_id into v_message,v_sender,v_recipient,v_visitor
    from bloomverse_private.bv_restore_probe_fixture f
    join public.bv_messages d on d.id=f.message_id and d.sender_plant_id=f.plant_id and d.recipient_plant_id=f.peer_plant_id
    join public.bv_plants p on p.id=f.plant_id and p.owner_id=f.owner_id
    join public.bv_plants q on q.id=f.peer_plant_id and q.owner_id=f.peer_id
    join bloomverse_private.bv_beta_members peer on peer.user_id=f.peer_id and peer.accepted_at is not null;
    assert found, 'Required synthetic conversation or accepted recipient missing';
  else
    select d.id,p.owner_id,q.owner_id into v_message,v_sender,v_recipient
    from public.bv_messages d join public.bv_plants p on p.id=d.sender_plant_id
    join public.bv_plants q on q.id=d.recipient_plant_id
    join bloomverse_private.bv_beta_members m on m.user_id=p.owner_id and m.accepted_at is not null
    order by d.id limit 1;
    select m.user_id into v_visitor from bloomverse_private.bv_beta_members m
    where m.accepted_at is not null and m.user_id not in (v_sender,v_recipient) limit 1;
    v_visitor:=coalesce(v_visitor,pg_catalog.gen_random_uuid());
  end if;
  perform pg_catalog.set_config('bloomverse.probe.social_coverage',(v_message is not null)::text,true);
  if v_message is null then return; end if;
  perform pg_catalog.set_config('request.jwt.claim.sub',v_sender::text,true);
  execute 'set local role authenticated';
  assert exists(select 1 from public.bv_messages m where m.id=v_message), 'Restored message missing for the sender';
  if v_fixture then
    perform pg_catalog.set_config('request.jwt.claim.sub',v_recipient::text,true);
    assert exists(select 1 from public.bv_messages m where m.id=v_message), 'Synthetic message missing for the recipient';
  end if;
  perform pg_catalog.set_config('request.jwt.claim.sub',v_visitor::text,true);
  assert not exists(select 1 from public.bv_messages m where m.id=v_message), 'Restored conversation visible to a nonparticipant';
  execute 'reset role';
  perform pg_catalog.set_config('request.jwt.claim.sub','',true);
end
$restore_social$;
select pg_catalog.current_setting('bloomverse.probe.social_coverage') as social_coverage \gset
\if :social_coverage
\echo PASS restored message visible to its participant and hidden from a nonparticipant
\else
\echo PASS social schema, constraints and policies only, no accepted-sender messages in archive
\endif

rollback;
