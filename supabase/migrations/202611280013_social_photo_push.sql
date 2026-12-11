begin;

alter table bloomverse_private.bv_push_subscriptions
  add column care_enabled boolean not null default true,
  add column photo_since timestamptz,
  add column gifts_since timestamptz,
  add column messages_since timestamptz,
  add column comments_since timestamptz;

alter table bloomverse_private.bv_push_reminders
  add column kind text not null default 'care' check (kind in ('care','photo')),
  add column claimed_at timestamptz not null default pg_catalog.clock_timestamp(),
  drop constraint bv_push_reminders_pkey,
  add primary key(owner_id,plant_id,kind,window_start);

create table bloomverse_private.bv_push_social_events (
  kind text not null check (kind in ('gift','message','comment')),
  event_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  from_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  to_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  source_at timestamptz not null,
  queued_at timestamptz not null,
  claim_id uuid,
  claimed_at timestamptz,
  primary key(kind,event_id),
  check ((claim_id is null)=(claimed_at is null))
);
create index bv_push_social_owner_idx on bloomverse_private.bv_push_social_events(owner_id,kind,queued_at);
create index bv_push_social_from_idx on bloomverse_private.bv_push_social_events(from_plant_id);
create index bv_push_social_to_idx on bloomverse_private.bv_push_social_events(to_plant_id);
create index bv_push_social_claim_idx on bloomverse_private.bv_push_social_events(claim_id) where claim_id is not null;
create index bv_push_social_recent_idx on bloomverse_private.bv_push_social_events(owner_id,claimed_at) where claimed_at is not null;
create index bv_push_social_age_idx on bloomverse_private.bv_push_social_events(queued_at);
alter table bloomverse_private.bv_push_social_events enable row level security;
revoke all on bloomverse_private.bv_push_social_events from public,anon,authenticated,service_role;

create function bloomverse_private.bv_push_preference_json(p_row bloomverse_private.bv_push_subscriptions) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('care',coalesce(p_row.care_enabled,true),'photo',p_row.photo_since is not null,
    'gifts',p_row.gifts_since is not null,'messages',p_row.messages_since is not null,'comments',p_row.comments_since is not null);
$$;

create function bloomverse_private.bv_push_wants(p_row bloomverse_private.bv_push_subscriptions,p_kind text,p_event_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select case p_kind when 'care' then p_row.care_enabled when 'photo' then p_row.photo_since is not null
    when 'gift' then p_row.gifts_since <= p_event_at when 'message' then p_row.messages_since <= p_event_at
    when 'comment' then p_row.comments_since <= p_event_at else false end;
$$;

create function public.bv_push_preferences(p_user_id uuid,p_endpoint text,p_preferences jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz;
  v_row bloomverse_private.bv_push_subscriptions%rowtype;
begin
  if not bloomverse_private.bv_is_accepted(p_user_id) then
    raise exception using errcode='42501',message='An active beta invitation is required';
  end if;
  if p_endpoint is null or pg_catalog.octet_length(p_endpoint) not between 10 and 2048
    or pg_catalog.jsonb_typeof(p_preferences) is distinct from 'object'
    or p_preferences-array['care','photo','gifts','messages','comments']<>'{}'::jsonb
    or exists(select 1 from pg_catalog.unnest(array['care','photo','gifts','messages','comments']) as field(key)
      where pg_catalog.jsonb_typeof(p_preferences->field.key) is distinct from 'boolean') then
    raise exception using errcode='22023',message='Invalid push preferences';
  end if;
  perform bloomverse_private.bv_game_owner_lock(p_user_id);
  if not bloomverse_private.bv_is_accepted(p_user_id) then
    raise exception using errcode='42501',message='An active beta invitation is required';
  end if;
  v_now:=pg_catalog.clock_timestamp();
  update bloomverse_private.bv_push_subscriptions s set
    care_enabled=(p_preferences->>'care')::boolean,
    photo_since=case when (p_preferences->>'photo')::boolean then coalesce(s.photo_since,v_now) end,
    gifts_since=case when (p_preferences->>'gifts')::boolean then coalesce(s.gifts_since,v_now) end,
    messages_since=case when (p_preferences->>'messages')::boolean then coalesce(s.messages_since,v_now) end,
    comments_since=case when (p_preferences->>'comments')::boolean then coalesce(s.comments_since,v_now) end,
    updated_at=v_now
  where s.owner_id=p_user_id and s.endpoint=p_endpoint returning * into v_row;
  if not found then return null; end if;
  return pg_catalog.jsonb_build_object('ok',true,'preferences',bloomverse_private.bv_push_preference_json(v_row));
end;
$$;

create function bloomverse_private.bv_push_friend_pair(p_from uuid,p_to uuid,p_owner uuid,p_source_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.bv_plants a join public.bv_plants b on b.id=p_to
    join public.bv_follows f on f.from_plant_id=a.id and f.to_plant_id=b.id and f.created_at<=p_source_at
    join public.bv_follows back on back.from_plant_id=b.id and back.to_plant_id=a.id and back.created_at<=p_source_at
    where a.id=p_from and b.owner_id=p_owner and a.owner_id<>b.owner_id and a.is_public and b.is_public
      and bloomverse_private.bv_is_accepted(a.owner_id) and bloomverse_private.bv_is_accepted(b.owner_id)
      and not bloomverse_private.bv_are_blocked(a.owner_id,b.owner_id)
  );
$$;

create function bloomverse_private.bv_push_enqueue_social() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text := tg_argv[0];
  v_from uuid;
  v_to uuid;
  v_owner uuid;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if v_kind='gift' then
    v_from:=new.from_plant_id;
    v_to:=new.to_plant_id;
  elsif v_kind='message' then
    v_from:=new.sender_plant_id;
    v_to:=new.recipient_plant_id;
  elsif v_kind='comment' then
    v_from:=new.plant_id;
    select p.plant_id into v_to from public.bv_posts p where p.id=new.post_id;
  else
    return new;
  end if;
  select p.owner_id into v_owner from public.bv_plants p where p.id=v_to;
  if exists(select 1 from bloomverse_private.bv_push_subscriptions s
      where s.owner_id=v_owner and bloomverse_private.bv_push_wants(s,v_kind,new.created_at))
    and bloomverse_private.bv_push_friend_pair(v_from,v_to,v_owner,new.created_at) then
    insert into bloomverse_private.bv_push_social_events(kind,event_id,owner_id,from_plant_id,to_plant_id,source_at,queued_at)
      values(v_kind,new.id,v_owner,v_from,v_to,new.created_at,v_now) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger bv_push_gift_enqueued after insert on bloomverse_private.bv_game_decoration_gifts
  for each row execute function bloomverse_private.bv_push_enqueue_social('gift');
create trigger bv_push_message_enqueued after insert on public.bv_messages
  for each row execute function bloomverse_private.bv_push_enqueue_social('message');
create trigger bv_push_comment_enqueued after insert on public.bv_comments
  for each row execute function bloomverse_private.bv_push_enqueue_social('comment');

create function bloomverse_private.bv_push_live_social(p_owner uuid,p_at timestamptz)
returns setof bloomverse_private.bv_push_social_events
language sql stable set search_path = '' as $$
  select e.* from bloomverse_private.bv_push_social_events e
  join bloomverse_private.bv_game_profiles g on g.plant_id=e.to_plant_id
  where e.owner_id=p_owner and e.queued_at>p_at-interval '24 hours'
    and bloomverse_private.bv_push_friend_pair(e.from_plant_id,e.to_plant_id,e.owner_id,e.source_at)
    and case e.kind
      when 'gift' then exists(select 1 from bloomverse_private.bv_game_decoration_gifts d
        where d.id=e.event_id and d.recipient_owner_id=p_owner and d.from_plant_id=e.from_plant_id
          and d.to_plant_id=e.to_plant_id and d.opened_at is null and d.cancelled_at is null)
      when 'message' then (g.notifications_seen_at is null or e.source_at>g.notifications_seen_at)
        and exists(select 1 from public.bv_messages d where d.id=e.event_id and d.sender_plant_id=e.from_plant_id
          and d.recipient_plant_id=e.to_plant_id)
      when 'comment' then (g.notifications_seen_at is null or e.source_at>g.notifications_seen_at)
        and exists(select 1 from public.bv_comments d join public.bv_posts p on p.id=d.post_id
          where d.id=e.event_id and d.plant_id=e.from_plant_id and p.plant_id=e.to_plant_id)
      else false
    end;
$$;

create function bloomverse_private.bv_push_care_photo_due(p_owner uuid,p_kind text,p_at timestamptz)
returns table(plant_id uuid,window_start timestamptz,expires_at timestamptz)
language sql stable set search_path = '' as $$
  select p.id,w.starts_at,w.ends_at
  from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id and g.activated_at is not null
  cross join lateral bloomverse_private.bv_game_window_at(p.id,p_at) w
  where p_kind='care' and p.owner_id=p_owner and w.status='pending'
  union all
  select p.id,w.starts_at,w.starts_at+interval '168 hours'
  from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
  cross join lateral (select g.activated_at + interval '168 hours' * pg_catalog.floor(
    extract(epoch from p_at-g.activated_at)/604800)::double precision as starts_at) w
  where p_kind='photo' and p.owner_id=p_owner and g.activated_at<=p_at-interval '168 hours'
    and bloomverse_private.bv_game_vacation_end(p.id,p_at) is null
    and not exists(select 1 from bloomverse_private.bv_game_photo_refs f where f.plant_id=p.id
      and not f.removed and f.accepted_at>p_at-interval '168 hours' and f.accepted_at<=p_at);
$$;

create function bloomverse_private.bv_push_unclaimed_windows(p_owner uuid,p_kind text,p_at timestamptz)
returns table(plant_id uuid,window_start timestamptz)
language sql stable set search_path = '' as $$
  select d.plant_id,d.window_start from bloomverse_private.bv_push_care_photo_due(p_owner,p_kind,p_at) d
  where not exists(select 1 from bloomverse_private.bv_push_reminders r where r.owner_id=p_owner and r.plant_id=d.plant_id
    and r.kind=p_kind and (r.window_start=d.window_start or (p_kind='photo' and r.claimed_at>p_at-interval '168 hours')));
$$;

create function bloomverse_private.bv_push_pending_social(p_owner uuid,p_at timestamptz)
returns setof bloomverse_private.bv_push_social_events
language sql stable set search_path = '' as $$
  select e.* from bloomverse_private.bv_push_live_social(p_owner,p_at) e
  where e.claim_id is null and not exists(select 1 from bloomverse_private.bv_push_social_events r
    where r.owner_id=p_owner and r.claimed_at>p_at-interval '15 minutes')
    and exists(select 1 from bloomverse_private.bv_push_subscriptions s where s.owner_id=p_owner
      and bloomverse_private.bv_push_daytime(s.timezone,p_at) and bloomverse_private.bv_push_wants(s,e.kind,e.source_at));
$$;

create function bloomverse_private.bv_push_claimed_device_expiry(p_device bloomverse_private.bv_push_subscriptions,p_claim uuid,p_at timestamptz)
returns table(kind text,expires_at timestamptz)
language sql stable set search_path = '' as $$
  select r.kind,max(d.expires_at) from bloomverse_private.bv_push_reminders r
  cross join lateral bloomverse_private.bv_push_care_photo_due(r.owner_id,r.kind,p_at) d
  where r.owner_id=p_device.owner_id and r.claim_id=p_claim and r.plant_id=d.plant_id and r.window_start=d.window_start
    and bloomverse_private.bv_push_wants(p_device,r.kind,null) group by r.kind
  union all
  select e.kind,max(e.queued_at+interval '24 hours') from bloomverse_private.bv_push_live_social(p_device.owner_id,p_at) e
  where e.claim_id=p_claim and bloomverse_private.bv_push_wants(p_device,e.kind,e.source_at) group by e.kind;
$$;

create or replace function public.bv_push_claim_due(p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz:=pg_catalog.clock_timestamp();
  v_candidate record;
  v_claim uuid;
  v_devices jsonb;
  v_jobs jsonb:='[]'::jsonb;
begin
  if p_limit is null or p_limit<1 or p_limit>20 then raise exception using errcode='22023',message='Invalid push batch'; end if;
  delete from bloomverse_private.bv_push_reminders r where r.window_start<v_now-interval '7 days'
    and (r.kind='care' or r.claimed_at<=v_now-interval '168 hours');
  delete from bloomverse_private.bv_push_social_events e where e.queued_at<=v_now-interval '24 hours'
    and (e.claimed_at is null or e.claimed_at<=v_now-interval '15 minutes');
  for v_candidate in
    with daylight_owners as (
      select distinct s.owner_id from bloomverse_private.bv_push_subscriptions s
      where bloomverse_private.bv_push_daytime(s.timezone,v_now) and bloomverse_private.bv_is_accepted(s.owner_id)
    ), eligible as (
      select o.owner_id,k.kind,min(d.window_start) as first_at from daylight_owners o
      cross join (values ('care'::text),('photo'::text)) k(kind)
      cross join lateral bloomverse_private.bv_push_unclaimed_windows(o.owner_id,k.kind,v_now) d
      where exists(select 1 from bloomverse_private.bv_push_subscriptions s where s.owner_id=o.owner_id
        and bloomverse_private.bv_push_daytime(s.timezone,v_now) and bloomverse_private.bv_push_wants(s,k.kind,null))
      group by o.owner_id,k.kind
      union all
      select o.owner_id,e.kind,min(e.queued_at) from daylight_owners o
      cross join lateral bloomverse_private.bv_push_pending_social(o.owner_id,v_now) e
      group by o.owner_id,e.kind
    )
    select x.owner_id,x.kind from eligible x order by x.first_at,x.owner_id,x.kind limit p_limit*3
  loop
    if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(v_candidate.owner_id::text,490031))
      or not bloomverse_private.bv_is_accepted(v_candidate.owner_id) then continue; end if;
    v_claim:=pg_catalog.gen_random_uuid();
    if v_candidate.kind in ('care','photo') then
      if not exists(select 1 from bloomverse_private.bv_push_subscriptions s where s.owner_id=v_candidate.owner_id
        and bloomverse_private.bv_push_daytime(s.timezone,v_now) and bloomverse_private.bv_push_wants(s,v_candidate.kind,null))
      then continue; end if;
      insert into bloomverse_private.bv_push_reminders(owner_id,plant_id,kind,window_start,claim_id,claimed_at)
      select v_candidate.owner_id,d.plant_id,v_candidate.kind,d.window_start,v_claim,v_now
      from bloomverse_private.bv_push_unclaimed_windows(v_candidate.owner_id,v_candidate.kind,v_now) d on conflict do nothing;
    else
      update bloomverse_private.bv_push_social_events e set claim_id=v_claim,claimed_at=v_now
      from bloomverse_private.bv_push_pending_social(v_candidate.owner_id,v_now) p
      where p.kind=v_candidate.kind and e.kind=p.kind and e.event_id=p.event_id and e.claim_id is null;
    end if;
    if not found then continue; end if;
    select pg_catalog.jsonb_agg(s.id order by s.updated_at desc,s.id) into v_devices from bloomverse_private.bv_push_subscriptions s
    where s.owner_id=v_candidate.owner_id and bloomverse_private.bv_push_daytime(s.timezone,v_now)
      and exists(select 1 from bloomverse_private.bv_push_claimed_device_expiry(s,v_claim,v_now));
    if v_devices is not null then
      v_jobs:=v_jobs || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'claimId',v_claim,'deviceIds',v_devices,'kind',v_candidate.kind));
      if pg_catalog.jsonb_array_length(v_jobs)>=p_limit then exit; end if;
    end if;
  end loop;
  return v_jobs;
end;
$$;

create or replace function public.bv_push_due_device(p_device_id uuid,p_claim_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with instant as (select pg_catalog.statement_timestamp() as now_at)
  select bloomverse_private.bv_push_device_json(s) ||
    pg_catalog.jsonb_build_object('kind',d.kind,'expiresAt',d.expires_at)
  from bloomverse_private.bv_push_subscriptions s cross join instant i
  cross join lateral bloomverse_private.bv_push_claimed_device_expiry(s,p_claim_id,i.now_at) d
  where s.id=p_device_id and bloomverse_private.bv_is_accepted(s.owner_id)
    and bloomverse_private.bv_push_daytime(s.timezone,i.now_at);
$$;

revoke all on function bloomverse_private.bv_push_preference_json(bloomverse_private.bv_push_subscriptions),
  bloomverse_private.bv_push_wants(bloomverse_private.bv_push_subscriptions,text,timestamptz),
  bloomverse_private.bv_push_friend_pair(uuid,uuid,uuid,timestamptz),bloomverse_private.bv_push_enqueue_social(),
  bloomverse_private.bv_push_live_social(uuid,timestamptz),bloomverse_private.bv_push_care_photo_due(uuid,text,timestamptz),
  bloomverse_private.bv_push_unclaimed_windows(uuid,text,timestamptz),bloomverse_private.bv_push_pending_social(uuid,timestamptz),
  bloomverse_private.bv_push_claimed_device_expiry(bloomverse_private.bv_push_subscriptions,uuid,timestamptz),
  public.bv_push_preferences(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.bv_push_preferences(uuid,text,jsonb) to service_role;

create or replace function public.bv_push_device(p_user_id uuid,p_action text,p_endpoint text,p_p256dh text,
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
    select * into v_row from bloomverse_private.bv_push_subscriptions s where s.owner_id=p_user_id and s.endpoint=p_endpoint;
    return pg_catalog.jsonb_build_object('enabled',found,'preferences',bloomverse_private.bv_push_preference_json(v_row));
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

create or replace function public.bv_export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  return pg_catalog.jsonb_build_object(
    'exported_at', pg_catalog.statement_timestamp(),
    'game', bloomverse_private.bv_game_export(v_user),
    'push',pg_catalog.jsonb_build_object('devices',coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('timezone',s.timezone,'language',s.language,'updatedAt',s.updated_at,
          'preferences',bloomverse_private.bv_push_preference_json(s))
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

notify pgrst, 'reload schema';
commit;
