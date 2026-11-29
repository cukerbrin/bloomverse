\set ON_ERROR_STOP on
\set VERBOSITY terse
\set QUIET 1

begin read write;
set local timezone = 'UTC';
set local plpgsql.check_asserts = on;

do $restore_fixture$
declare
  v_base64 text := '__RESTORE_PROBE_JPEG__';
  v_jpeg bytea;
  v_hash bytea;
  v_owner uuid := pg_catalog.gen_random_uuid();
  v_peer uuid := pg_catalog.gen_random_uuid();
  v_observer uuid := pg_catalog.gen_random_uuid();
  v_plant uuid := pg_catalog.gen_random_uuid();
  v_peer_plant uuid := pg_catalog.gen_random_uuid();
  v_photo uuid := pg_catalog.gen_random_uuid();
  v_anchor timestamptz := pg_catalog.date_trunc('second',pg_catalog.clock_timestamp())-interval '48 hours 15 minutes';
  v_window timestamptz;
  v_completed timestamptz;
  v_key text;
  v_index integer;
  v_care jsonb;
  v_streak jsonb;
  v_note uuid;
  v_message uuid;
  v_recorded_at timestamptz;
begin
  if pg_catalog.current_database() <> 'bloomverse_restore_probe'
    or pg_catalog.current_setting('bloomverse.restore_probe',true) is distinct from 'yes' then
    raise exception 'Synthetic fixture may be installed only in the isolated BLOOMVERSE restore clone';
  end if;
  if pg_catalog.length(v_base64) not between 28 and 160000 or pg_catalog.length(v_base64)%4<>0
    or v_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'Supply a synthetic 32 by 24 JPEG as plain base64 before running the fixture';
  end if;
  v_jpeg:=pg_catalog.decode(v_base64,'base64');
  if pg_catalog.octet_length(v_jpeg) not between 20 and 120000
    or substring(v_jpeg from 1 for 2)<>pg_catalog.decode('ffd8','hex')
    or substring(v_jpeg from pg_catalog.octet_length(v_jpeg)-1 for 2)<>pg_catalog.decode('ffd9','hex')
    or pg_catalog.replace(pg_catalog.encode(v_jpeg,'base64'),E'\n','')<>v_base64 then
    raise exception 'Synthetic fixture JPEG has invalid bytes';
  end if;
  v_hash:=pg_catalog.sha256(v_jpeg);

  insert into auth.users(id,email)
    select id,'bloomverse-restore-fixture-'||id::text||'@example.test'
    from pg_catalog.unnest(array[v_owner,v_peer,v_observer]) as owners(id);
  insert into bloomverse_private.bv_beta_members(user_id,accepted_at)
    select id,v_anchor from pg_catalog.unnest(array[v_owner,v_peer,v_observer]) as owners(id);
  insert into public.bv_plants(id,owner_id,name,species,avatar,is_public,created_at) values
    (v_plant,v_owner,'Restore QA plant',U&'\0424\0438\043A\0443\0441','fred',true,v_anchor),
    (v_peer_plant,v_peer,'Restore QA peer',U&'\0424\0438\043A\0443\0441','fred',true,v_anchor);
  update bloomverse_private.bv_game_profiles g set care_days=1 where g.plant_id=v_plant;
  insert into bloomverse_private.bv_photo_fingerprints(plant_id,content_hash) values(v_plant,v_hash);
  insert into bloomverse_private.bv_photos(id,plant_id,capture_date,caption,jpeg,width,height,source_hash,created_at,accepted_at)
    values(v_photo,v_plant,v_anchor::date,'Synthetic private restore photo',v_jpeg,32,24,v_hash,v_anchor,v_anchor);
  assert exists(select 1 from bloomverse_private.bv_game_profiles g where g.plant_id=v_plant and g.activated_at=v_anchor)
    and exists(select 1 from bloomverse_private.bv_game_photo_refs f where f.photo_id=v_photo and not f.public_ready and not f.removed),
    'Synthetic private photo did not activate through the restored trigger';

  for v_index in 0..1 loop
    v_window:=v_anchor+interval '24 hours'*v_index;
    v_completed:=v_window+interval '5 minutes';
    v_key:='care:'||extract(epoch from v_window)::text;
    insert into bloomverse_private.bv_game_completed_care(plant_id,window_start,completed_at)
      values(v_plant,v_window,v_completed);
    insert into bloomverse_private.bv_game_xp(plant_id,source_key,amount,is_care,created_at)
      values(v_plant,v_key,20,true,v_completed);
    insert into bloomverse_private.bv_game_journal(plant_id,kind,body,outcome,xp,created_at)
      values(v_plant,'care','Synthetic planned check','checked',20,v_completed);
  end loop;
  insert into bloomverse_private.bv_game_wallets(owner_id,coins) values(v_owner,37);

  perform pg_catalog.set_config('request.jwt.claim.sub',v_owner::text,true);
  v_note:=(public.bv_game_action('journal',v_plant,pg_catalog.gen_random_uuid(),
    '{"kind":"note","body":"Synthetic private restore diary entry"}')->>'id')::uuid;
  v_care:=public.bv_game_action('care',v_plant,pg_catalog.gen_random_uuid(),'{"outcome":"no_action"}');
  v_recorded_at:=pg_catalog.clock_timestamp();
  v_streak:=bloomverse_private.bv_game_care_streak_json(v_plant,v_recorded_at);
  assert (v_care->>'xp')::integer=20 and (v_care->>'coins')::integer=0
    and (v_streak->>'current')::integer=3 and (v_streak->>'best')::integer=3
    and v_streak->'earnedMilestones'='[3]'::jsonb, 'Synthetic check did not earn the three-window milestone';
  v_message:=public.bv_send_message(v_plant,v_peer_plant,'Synthetic restore conversation');
  assert v_message is not null, 'Synthetic private message was not created';
  perform pg_catalog.set_config('request.jwt.claim.sub','',true);

  create table bloomverse_private.bv_restore_probe_fixture (
    singleton boolean primary key check (singleton),
    owner_id uuid not null references auth.users(id),
    peer_id uuid not null references auth.users(id),
    observer_id uuid not null references auth.users(id),
    plant_id uuid not null references public.bv_plants(id),
    peer_plant_id uuid not null references public.bv_plants(id),
    photo_id uuid not null references bloomverse_private.bv_photos(id),
    note_id uuid not null references bloomverse_private.bv_game_journal(id),
    message_id uuid not null references public.bv_messages(id),
    photo_hash bytea not null check (pg_catalog.octet_length(photo_hash)=32),
    recorded_at timestamptz not null,
    check (owner_id<>peer_id and owner_id<>observer_id and peer_id<>observer_id)
  );
  alter table bloomverse_private.bv_restore_probe_fixture enable row level security;
  revoke all on bloomverse_private.bv_restore_probe_fixture from public,anon,authenticated,service_role;
  insert into bloomverse_private.bv_restore_probe_fixture(
    singleton,owner_id,peer_id,observer_id,plant_id,peer_plant_id,photo_id,note_id,message_id,photo_hash,recorded_at
  ) values(true,v_owner,v_peer,v_observer,v_plant,v_peer_plant,v_photo,v_note,v_message,v_hash,v_recorded_at);
end
$restore_fixture$;

commit;
\echo PASS synthetic history, private photo, message, XP, wallet and awarded streak inserted in the isolated clone
