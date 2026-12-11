begin;

create table bloomverse_private.bv_push_subscriptions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (pg_catalog.octet_length(endpoint) between 10 and 2048),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_key text not null check (auth_key ~ '^[A-Za-z0-9_-]{22}$'),
  timezone text not null check (pg_catalog.char_length(timezone) between 1 and 64),
  language text not null check (language in ('ru','en')),
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index bv_push_device_owner_idx on bloomverse_private.bv_push_subscriptions(owner_id,updated_at desc,id);

create table bloomverse_private.bv_push_reminders (
  owner_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  window_start timestamptz not null,
  claim_id uuid not null,
  primary key (owner_id,plant_id,window_start)
);
create index bv_push_reminders_window_idx on bloomverse_private.bv_push_reminders(window_start);
create index bv_push_reminders_claim_idx on bloomverse_private.bv_push_reminders(claim_id,owner_id);
create index bv_push_reminders_plant_idx on bloomverse_private.bv_push_reminders(plant_id);
alter table bloomverse_private.bv_push_subscriptions enable row level security;
alter table bloomverse_private.bv_push_reminders enable row level security;
revoke all on bloomverse_private.bv_push_subscriptions,bloomverse_private.bv_push_reminders from public,anon,authenticated,service_role;

alter table bloomverse_private.bv_action_events drop constraint bv_action_events_action_check;
alter table bloomverse_private.bv_action_events add constraint bv_action_events_action_check
  check (action in ('plant','visibility','post','follow','comment','message','block','report','push_test'));

create function bloomverse_private.bv_push_device_json(p_row bloomverse_private.bv_push_subscriptions) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('id',p_row.id,'endpoint',p_row.endpoint,'p256dh',p_row.p256dh,'auth',p_row.auth_key,
    'language',p_row.language,'updatedAt',p_row.updated_at);
$$;

create function bloomverse_private.bv_push_daytime(p_timezone text,p_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select pg_catalog.timezone(p_timezone,p_at)::time >= time '09:00' and pg_catalog.timezone(p_timezone,p_at)::time < time '21:00';
$$;

create function public.bv_push_device(p_user_id uuid,p_action text,p_endpoint text,p_p256dh text,
  p_auth_key text,p_timezone text,p_language text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row bloomverse_private.bv_push_subscriptions%rowtype;
begin
  if not bloomverse_private.bv_is_accepted(p_user_id) then
    raise exception using errcode='42501',message='An active beta invitation is required';
  end if;
  if p_action='list' then
    return pg_catalog.jsonb_build_object('devices',(select count(*) from bloomverse_private.bv_push_subscriptions s where s.owner_id=p_user_id));
  end if;
  if p_action is null or p_action not in ('status','subscribe','unsubscribe','test')
    or p_endpoint is null or pg_catalog.octet_length(p_endpoint) not between 10 and 2048 then
    raise exception using errcode='22023',message='Invalid push action';
  end if;
  if p_action='status' then
    return pg_catalog.jsonb_build_object('enabled',exists(select 1 from bloomverse_private.bv_push_subscriptions s
      where s.owner_id=p_user_id and s.endpoint=p_endpoint));
  end if;

  -- Serialize per-account bounds and update/deletion with game and account actions.
  perform bloomverse_private.bv_game_owner_lock(p_user_id);
  if not bloomverse_private.bv_is_accepted(p_user_id) then
    raise exception using errcode='42501',message='An active beta invitation is required';
  end if;
  if p_action='unsubscribe' then
    delete from bloomverse_private.bv_push_subscriptions s where s.owner_id=p_user_id and s.endpoint=p_endpoint;
  elsif p_action='test' then
    select * into v_row from bloomverse_private.bv_push_subscriptions s where s.owner_id=p_user_id and s.endpoint=p_endpoint;
    if not found then return null; end if;
    perform bloomverse_private.bv_rate(p_user_id,'push_test',3,1);
    return bloomverse_private.bv_push_device_json(v_row);
  else
    if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}$' or p_auth_key is null or p_auth_key !~ '^[A-Za-z0-9_-]{22}$'
      or p_language is null or p_language not in ('en','ru') or p_timezone is null or pg_catalog.char_length(p_timezone)>64
      or not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=p_timezone) then
      raise exception using errcode='22023',message='Invalid push subscription';
    end if;
    if (select count(*) from bloomverse_private.bv_push_subscriptions s where s.owner_id=p_user_id)>=5
      and not exists(select 1 from bloomverse_private.bv_push_subscriptions s where s.owner_id=p_user_id and s.endpoint=p_endpoint) then
      raise exception using errcode='54000',message='Push device limit reached';
    end if;
    insert into bloomverse_private.bv_push_subscriptions as s(owner_id,endpoint,p256dh,auth_key,timezone,language)
    values(p_user_id,p_endpoint,p_p256dh,p_auth_key,p_timezone,p_language)
    on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,timezone=excluded.timezone,
      language=excluded.language,updated_at=pg_catalog.clock_timestamp()
    where s.owner_id=excluded.owner_id;
    if not found then raise exception using errcode='BVP01',message='Push device must be registered again'; end if;
  end if;
  return '{"ok":true}'::jsonb;
end;
$$;

create function public.bv_push_expired(p_device_id uuid,p_updated_at timestamptz) returns void
language sql security definer set search_path = '' as $$
  delete from bloomverse_private.bv_push_subscriptions s where s.id=p_device_id and s.updated_at=p_updated_at;
$$;

create function public.bv_push_claim_due(p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_owner uuid;
  v_claim uuid;
  v_devices jsonb;
  v_jobs jsonb := '[]'::jsonb;
begin
  if p_limit is null or p_limit<1 or p_limit>20 then raise exception using errcode='22023',message='Invalid push batch'; end if;
  delete from bloomverse_private.bv_push_reminders r where r.window_start<v_now-interval '7 days';
  for v_owner in
    select p.owner_id from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
    cross join lateral bloomverse_private.bv_game_window_at(p.id,v_now) w
    where g.activated_at is not null and w.status='pending' and bloomverse_private.bv_is_accepted(p.owner_id)
      and exists(select 1 from bloomverse_private.bv_push_subscriptions s where s.owner_id=p.owner_id and bloomverse_private.bv_push_daytime(s.timezone,v_now))
      and not exists(select 1 from bloomverse_private.bv_push_reminders r where r.owner_id=p.owner_id
        and r.plant_id=p.id and r.window_start=w.starts_at)
    group by p.owner_id order by min(w.starts_at),p.owner_id limit p_limit*3
  loop
    -- A scheduler never waits while holding another account's lock.
    if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text,490031))
      or not bloomverse_private.bv_is_accepted(v_owner) then continue; end if;
    select pg_catalog.jsonb_agg(s.id order by s.updated_at desc,s.id) into v_devices
    from bloomverse_private.bv_push_subscriptions s
    where s.owner_id=v_owner and bloomverse_private.bv_push_daytime(s.timezone,v_now);
    if v_devices is null then continue; end if;
    v_claim:=pg_catalog.gen_random_uuid();
    -- Reserve all currently pending windows for this account in one transaction.
    insert into bloomverse_private.bv_push_reminders(owner_id,plant_id,window_start,claim_id)
    select v_owner,p.id,w.starts_at,v_claim from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
    cross join lateral bloomverse_private.bv_game_window_at(p.id,v_now) w
    where p.owner_id=v_owner and g.activated_at is not null and w.status='pending'
    on conflict do nothing;
    if found then
      v_jobs:=v_jobs || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('claimId',v_claim,'deviceIds',v_devices));
      if pg_catalog.jsonb_array_length(v_jobs)>=p_limit then exit; end if;
    end if;
  end loop;
  return v_jobs;
end;
$$;

create function public.bv_push_due_device(p_device_id uuid,p_claim_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with instant as (select pg_catalog.statement_timestamp() as now_at)
  select bloomverse_private.bv_push_device_json(s) || pg_catalog.jsonb_build_object('expiresAt',due.expires_at)
  from bloomverse_private.bv_push_subscriptions s cross join instant i
  cross join lateral (
    select max(w.ends_at) as expires_at
    from bloomverse_private.bv_push_reminders r join public.bv_plants p on p.id=r.plant_id and p.owner_id=s.owner_id
    join bloomverse_private.bv_game_profiles g on g.plant_id=p.id and g.activated_at is not null
    cross join lateral bloomverse_private.bv_game_window_at(p.id,i.now_at) w
    where r.owner_id=s.owner_id and r.claim_id=p_claim_id and w.status='pending' and w.starts_at=r.window_start
  ) due
  where s.id=p_device_id and bloomverse_private.bv_is_accepted(s.owner_id)
    and bloomverse_private.bv_push_daytime(s.timezone,i.now_at) and due.expires_at is not null;
$$;

revoke all on function bloomverse_private.bv_push_device_json(bloomverse_private.bv_push_subscriptions),
  bloomverse_private.bv_push_daytime(text,timestamptz),public.bv_push_device(uuid,text,text,text,text,text,text),
  public.bv_push_expired(uuid,timestamptz),public.bv_push_claim_due(integer),public.bv_push_due_device(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.bv_push_device(uuid,text,text,text,text,text,text),public.bv_push_expired(uuid,timestamptz),
  public.bv_push_claim_due(integer),public.bv_push_due_device(uuid,uuid) to service_role;

create or replace function public.bv_export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  return pg_catalog.jsonb_build_object(
    'exported_at', pg_catalog.statement_timestamp(),
    'game', bloomverse_private.bv_game_export(v_user),
    'push',pg_catalog.jsonb_build_object('devices',coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('timezone',s.timezone,'language',s.language,'updatedAt',s.updated_at)
        order by s.updated_at,s.id) from bloomverse_private.bv_push_subscriptions s where s.owner_id=v_user),'[]'::jsonb)),
    'polls', public.bv_poll_export(),
    'plants', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) - 'owner_id' order by p.created_at, p.id) from public.bv_plants p where p.owner_id = v_user), '[]'::jsonb),
    'posts', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.created_at, p.id) from public.bv_posts p where bloomverse_private.bv_owns_plant(p.plant_id, v_user)), '[]'::jsonb),
    'comments', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.created_at, c.id) from public.bv_comments c where bloomverse_private.bv_owns_plant(c.plant_id, v_user)), '[]'::jsonb),
    'follows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f) order by f.created_at, f.from_plant_id, f.to_plant_id) from public.bv_follows f where bloomverse_private.bv_owns_plant(f.from_plant_id, v_user)), '[]'::jsonb),
    'messages', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m) order by m.created_at, m.id) from public.bv_messages m
      where bloomverse_private.bv_owns_plant(m.sender_plant_id, v_user) or bloomverse_private.bv_owns_plant(m.recipient_plant_id, v_user)), '[]'::jsonb),
    'blocks', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('plant_id', b.target_plant_id, 'created_at', b.created_at) order by b.created_at, b.target_plant_id)
      from public.bv_blocks b where b.blocker_id = v_user), '[]'::jsonb),
    'reports', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) - 'author_id' order by r.created_at, r.id) from public.bv_reports r where r.author_id = v_user), '[]'::jsonb)
  );
end;
$$;

create or replace function public.bv_delete_my_data() returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  perform bloomverse_private.bv_lock_accounts(v_user,null);
  delete from public.bv_reports r where r.author_id=v_user;
  delete from public.bv_blocks b where b.blocker_id=v_user;
  delete from bloomverse_private.bv_push_subscriptions s where s.owner_id=v_user;
  delete from public.bv_plants p where p.owner_id=v_user;
  delete from bloomverse_private.bv_game_wallets w where w.owner_id=v_user;
  delete from bloomverse_private.bv_game_inventory i where i.owner_id=v_user;
  delete from bloomverse_private.bv_game_receipts r where r.owner_id=v_user;
  update bloomverse_private.bv_game_votes v set entry_id=null where v.voter_id=v_user;
  return true;
end;
$$;

notify pgrst, 'reload schema';
commit;
