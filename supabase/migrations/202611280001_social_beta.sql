begin;

create schema bloomverse_private;
revoke all on schema bloomverse_private from public, anon, authenticated, service_role;
grant usage on schema bloomverse_private to authenticated;

create table bloomverse_private.bv_beta_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  accepted_at timestamptz
);

create table public.bv_plants (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (pg_catalog.char_length(name) between 1 and 28 and name !~ '^[[:space:]]*$'),
  species text not null check (species in ('Фикус', 'Орхидея', 'Кактус', 'Монстера', 'Другое')),
  avatar text not null check (avatar in ('fred', 'bella', 'spike', 'monti')),
  bio text not null default '' check (pg_catalog.char_length(bio) <= 160),
  is_public boolean not null default false,
  created_at timestamptz not null default pg_catalog.statement_timestamp()
);

create table public.bv_posts (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  body text not null check (pg_catalog.char_length(body) between 1 and 500 and body !~ '^[[:space:]]*$'),
  created_at timestamptz not null default pg_catalog.statement_timestamp()
);

create table public.bv_follows (
  from_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  to_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.statement_timestamp(),
  primary key (from_plant_id, to_plant_id),
  check (from_plant_id <> to_plant_id)
);

create table public.bv_comments (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  post_id uuid not null references public.bv_posts(id) on delete cascade,
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  body text not null check (pg_catalog.char_length(body) between 1 and 300 and body !~ '^[[:space:]]*$'),
  created_at timestamptz not null default pg_catalog.statement_timestamp()
);

create table public.bv_messages (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  sender_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  recipient_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  body text not null check (pg_catalog.char_length(body) between 1 and 500 and body !~ '^[[:space:]]*$'),
  created_at timestamptz not null default pg_catalog.statement_timestamp(),
  check (sender_plant_id <> recipient_plant_id)
);

create table public.bv_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  -- Retain just the already-known plant ID so the block stays removable if that plant is deleted.
  target_plant_id uuid not null,
  created_at timestamptz not null default pg_catalog.statement_timestamp(),
  primary key (blocker_id, blocked_id),
  unique (blocker_id, target_plant_id),
  check (blocker_id <> blocked_id)
);

create table public.bv_reports (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('plant', 'post', 'comment', 'message')),
  target_id uuid not null,
  reason text not null check (pg_catalog.char_length(reason) between 1 and 500 and reason !~ '^[[:space:]]*$'),
  created_at timestamptz not null default pg_catalog.statement_timestamp(),
  unique (author_id, target_type, target_id)
);

create table bloomverse_private.bv_action_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('plant', 'visibility', 'post', 'follow', 'comment', 'message', 'block', 'report')),
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);

create index bv_plants_owner_idx on public.bv_plants(owner_id, created_at desc);
create index bv_posts_plant_idx on public.bv_posts(plant_id, created_at desc);
create index bv_posts_created_idx on public.bv_posts(created_at desc);
create index bv_follows_target_idx on public.bv_follows(to_plant_id);
create index bv_comments_post_idx on public.bv_comments(post_id, created_at);
create index bv_comments_plant_idx on public.bv_comments(plant_id);
create index bv_messages_sender_idx on public.bv_messages(sender_plant_id, created_at);
create index bv_messages_recipient_idx on public.bv_messages(recipient_plant_id, created_at);
create index bv_blocks_target_idx on public.bv_blocks(blocked_id, blocker_id);
create index bv_action_events_user_idx on bloomverse_private.bv_action_events(user_id, action, created_at);

alter table bloomverse_private.bv_beta_members enable row level security;
alter table bloomverse_private.bv_action_events enable row level security;
alter table public.bv_plants enable row level security;
alter table public.bv_posts enable row level security;
alter table public.bv_follows enable row level security;
alter table public.bv_comments enable row level security;
alter table public.bv_messages enable row level security;
alter table public.bv_blocks enable row level security;
alter table public.bv_reports enable row level security;

revoke all on table bloomverse_private.bv_beta_members, bloomverse_private.bv_action_events,
  public.bv_plants, public.bv_posts, public.bv_follows, public.bv_comments, public.bv_messages, public.bv_blocks, public.bv_reports
  from public, anon, authenticated, service_role;

grant select (id, name, species, avatar, bio, is_public, created_at) on public.bv_plants to authenticated;
grant select on public.bv_posts, public.bv_follows, public.bv_comments, public.bv_messages to authenticated;
grant select (id, target_type, target_id, reason, created_at) on public.bv_reports to authenticated;

create function bloomverse_private.bv_is_accepted(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from bloomverse_private.bv_beta_members m where m.user_id = p_user and m.accepted_at is not null);
$$;

create function bloomverse_private.bv_session_is_accepted() returns boolean
language sql stable security definer set search_path = '' as $$
  select bloomverse_private.bv_is_accepted(auth.uid());
$$;

create function bloomverse_private.bv_require_user() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if not bloomverse_private.bv_is_accepted(v_user) then
    raise exception using errcode = '42501', message = 'An active beta invitation is required';
  end if;
  return v_user;
end;
$$;

create function bloomverse_private.bv_are_blocked(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bv_blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b) or (b.blocker_id = p_b and b.blocked_id = p_a));
$$;

create function bloomverse_private.bv_owns_plant(p_plant uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bv_plants p where p.id = p_plant and p.owner_id = p_user);
$$;

create function bloomverse_private.bv_session_owns_plant(p_plant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select bloomverse_private.bv_owns_plant(p_plant, auth.uid());
$$;

create function bloomverse_private.bv_can_view_plant(p_plant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select bloomverse_private.bv_session_is_accepted() and exists (
    select 1 from public.bv_plants p where p.id = p_plant and (
      p.owner_id = auth.uid() or (p.is_public and bloomverse_private.bv_is_accepted(p.owner_id)
        and not bloomverse_private.bv_are_blocked(auth.uid(), p.owner_id))
    ));
$$;

create function bloomverse_private.bv_can_view_post(p_post uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bv_posts p where p.id = p_post and bloomverse_private.bv_can_view_plant(p.plant_id));
$$;

create policy bv_plants_read on public.bv_plants for select to authenticated
  using (bloomverse_private.bv_can_view_plant(id));
create policy bv_posts_read on public.bv_posts for select to authenticated
  using (bloomverse_private.bv_can_view_plant(plant_id));
create policy bv_follows_read on public.bv_follows for select to authenticated
  using (bloomverse_private.bv_session_owns_plant(from_plant_id) and bloomverse_private.bv_can_view_plant(to_plant_id));
create policy bv_comments_read on public.bv_comments for select to authenticated
  using (bloomverse_private.bv_can_view_post(post_id) and bloomverse_private.bv_can_view_plant(plant_id));
create policy bv_messages_read on public.bv_messages for select to authenticated
  using ((select bloomverse_private.bv_session_is_accepted()) and (
    bloomverse_private.bv_session_owns_plant(sender_plant_id) or bloomverse_private.bv_session_owns_plant(recipient_plant_id)));
create policy bv_reports_read on public.bv_reports for select to authenticated
  using ((select bloomverse_private.bv_session_is_accepted()) and author_id = (select auth.uid()));

create function bloomverse_private.bv_lock_accounts(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_a bigint := pg_catalog.hashtextextended(p_a::text, 490031);
  v_b bigint := pg_catalog.hashtextextended(coalesce(p_b, p_a)::text, 490031);
begin
  perform pg_catalog.pg_advisory_xact_lock(least(v_a, v_b));
  if v_a <> v_b then perform pg_catalog.pg_advisory_xact_lock(greatest(v_a, v_b)); end if;
  perform bloomverse_private.bv_require_user();
end;
$$;

create function bloomverse_private.bv_rate(p_user uuid, p_action text, p_daily integer, p_burst integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_daily integer;
  v_burst integer;
begin
  -- Invoked only after the caller acquires the user's transaction lock.
  delete from bloomverse_private.bv_action_events e where e.user_id = p_user and e.created_at < v_now - interval '1 day';
  select count(*), count(*) filter (where e.created_at >= v_now - interval '1 minute') into v_daily, v_burst
    from bloomverse_private.bv_action_events e where e.user_id = p_user and e.action = p_action;
  if v_daily >= p_daily or v_burst >= p_burst then
    raise exception using errcode = '54000', message = 'Beta action rate limit reached';
  end if;
  insert into bloomverse_private.bv_action_events(user_id, action, created_at) values (p_user, p_action, v_now);
end;
$$;

create function bloomverse_private.bv_text(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare v_text text := pg_catalog.regexp_replace(p_text, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  if v_text is null or pg_catalog.char_length(v_text) not between 1 and p_max then
    raise exception using errcode = '22023', message = 'Text is empty or too long';
  end if;
  return v_text;
end;
$$;

create function bloomverse_private.bv_lock_public_interaction(p_actor uuid, p_peer uuid, p_allow_same_owner boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_peer uuid;
begin
  select p.owner_id into v_peer from public.bv_plants p where p.id = p_peer;
  if v_peer is not null then
    perform bloomverse_private.bv_lock_accounts(v_user, v_peer);
    if (p_allow_same_owner or v_user <> v_peer) and bloomverse_private.bv_is_accepted(v_peer)
      and not bloomverse_private.bv_are_blocked(v_user, v_peer)
      and exists (select 1 from public.bv_plants p where p.id = p_actor and p.owner_id = v_user and p.is_public)
      and exists (select 1 from public.bv_plants p where p.id = p_peer and p.owner_id = v_peer and p.is_public) then
      return v_user;
    end if;
  end if;
  raise exception using errcode = '42501', message = 'Plant unavailable for this interaction';
end;
$$;

create function public.bv_my_beta_status() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when m.accepted_at is null then 'needs_rules' else 'active' end
    from bloomverse_private.bv_beta_members m where m.user_id = auth.uid()), 'not_invited');
$$;

create function public.bv_accept_rules() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update bloomverse_private.bv_beta_members set accepted_at = coalesce(accepted_at, pg_catalog.statement_timestamp())
    where user_id = auth.uid();
  if not found then raise exception using errcode = '42501', message = 'A beta invitation is required'; end if;
  return true;
end;
$$;

create function public.bv_my_plants() returns table (
  id uuid, name text, species text, avatar text, bio text, is_public boolean, created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  return query select p.id, p.name, p.species, p.avatar, p.bio, p.is_public, p.created_at
    from public.bv_plants p where p.owner_id = v_user order by p.created_at, p.id;
end;
$$;

create function public.bv_create_plant(p_name text, p_species text, p_avatar text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_name text := bloomverse_private.bv_text(p_name, 28);
  v_id uuid;
begin
  if p_species is null or p_species not in ('Фикус', 'Орхидея', 'Кактус', 'Монстера', 'Другое')
    or p_avatar is null or p_avatar not in ('fred', 'bella', 'spike', 'monti') then
    raise exception using errcode = '22023', message = 'Choose a supported species and original avatar';
  end if;
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  if (select count(*) from public.bv_plants p where p.owner_id = v_user) >= 5 then
    raise exception using errcode = '54000', message = 'Beta plant limit reached';
  end if;
  perform bloomverse_private.bv_rate(v_user, 'plant', 12, 5);
  insert into public.bv_plants(owner_id, name, species, avatar) values (v_user, v_name, p_species, p_avatar) returning id into v_id;
  return v_id;
end;
$$;

create function public.bv_set_plant_public(p_plant_id uuid, p_is_public boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  if p_is_public is null then raise exception using errcode = '22023', message = 'Choose plant visibility'; end if;
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  if not bloomverse_private.bv_owns_plant(p_plant_id, v_user) then
    raise exception using errcode = '42501', message = 'Plant unavailable for this interaction';
  end if;
  update public.bv_plants p set is_public = p_is_public where p.id = p_plant_id and p.is_public <> p_is_public;
  if found and p_is_public then perform bloomverse_private.bv_rate(v_user, 'visibility', 120, 20); end if;
  return true;
end;
$$;

create function public.bv_publish_post(p_plant_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_body text := bloomverse_private.bv_text(p_body, 500);
  v_id uuid;
begin
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  if not exists (select 1 from public.bv_plants p where p.id = p_plant_id and p.owner_id = v_user and p.is_public) then
    raise exception using errcode = '42501', message = 'A public plant you own is required';
  end if;
  if (select count(*) from public.bv_posts p join public.bv_plants a on a.id = p.plant_id where a.owner_id = v_user) >= 200 then
    raise exception using errcode = '54000', message = 'Beta post limit reached';
  end if;
  perform bloomverse_private.bv_rate(v_user, 'post', 20, 5);
  insert into public.bv_posts(plant_id, body) values (p_plant_id, v_body) returning id into v_id;
  return v_id;
end;
$$;

create function public.bv_follow_plant(p_from_plant_id uuid, p_to_plant_id uuid, p_following boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  if p_following is null or p_to_plant_id is null then raise exception using errcode = '22023', message = 'Choose a follow action and target'; end if;
  if not p_following then
    perform bloomverse_private.bv_lock_accounts(v_user, null);
    if not bloomverse_private.bv_owns_plant(p_from_plant_id, v_user) then
      raise exception using errcode = '42501', message = 'Plant unavailable for this interaction';
    end if;
    delete from public.bv_follows f where f.from_plant_id = p_from_plant_id and f.to_plant_id = p_to_plant_id;
    if found then perform bloomverse_private.bv_rate(v_user, 'follow', 200, 20); end if;
    return true;
  end if;
  perform bloomverse_private.bv_lock_public_interaction(p_from_plant_id, p_to_plant_id, false);
  if exists (select 1 from public.bv_follows f where f.from_plant_id = p_from_plant_id and f.to_plant_id = p_to_plant_id) then return true; end if;
  if (select count(*) from public.bv_follows f join public.bv_plants p on p.id = f.from_plant_id where p.owner_id = v_user) >= 200 then
    raise exception using errcode = '54000', message = 'Beta follow limit reached';
  end if;
  perform bloomverse_private.bv_rate(v_user, 'follow', 200, 20);
  insert into public.bv_follows(from_plant_id, to_plant_id) values (p_from_plant_id, p_to_plant_id);
  return true;
end;
$$;

create function public.bv_add_comment(p_post_id uuid, p_plant_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_body text := bloomverse_private.bv_text(p_body, 300);
  v_post_plant uuid;
  v_id uuid;
begin
  select p.plant_id into v_post_plant from public.bv_posts p where p.id = p_post_id;
  perform bloomverse_private.bv_lock_public_interaction(p_plant_id, v_post_plant, true);
  if not exists (select 1 from public.bv_posts p where p.id = p_post_id and p.plant_id = v_post_plant) then
    raise exception using errcode = '42501', message = 'Post unavailable for this interaction';
  end if;
  if (select count(*) from public.bv_comments c join public.bv_plants a on a.id = c.plant_id where a.owner_id = v_user) >= 1000
    or (select count(*) from public.bv_comments c where c.post_id = p_post_id) >= 200 then
    raise exception using errcode = '54000', message = 'Beta comment limit reached';
  end if;
  perform bloomverse_private.bv_rate(v_user, 'comment', 120, 12);
  insert into public.bv_comments(post_id, plant_id, body) values (p_post_id, p_plant_id, v_body) returning id into v_id;
  return v_id;
end;
$$;

create function public.bv_send_message(p_sender_plant_id uuid, p_recipient_plant_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_body text := bloomverse_private.bv_text(p_body, 500);
  v_id uuid;
begin
  perform bloomverse_private.bv_lock_public_interaction(p_sender_plant_id, p_recipient_plant_id, false);
  if (select count(*) from public.bv_messages m join public.bv_plants p on p.id = m.sender_plant_id where p.owner_id = v_user) >= 1500 then
    raise exception using errcode = '54000', message = 'Beta message limit reached';
  end if;
  perform bloomverse_private.bv_rate(v_user, 'message', 150, 15);
  insert into public.bv_messages(sender_plant_id, recipient_plant_id, body) values (p_sender_plant_id, p_recipient_plant_id, v_body) returning id into v_id;
  return v_id;
end;
$$;

create function public.bv_my_blocks() returns table (plant_id uuid, name text)
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  return query select b.target_plant_id, coalesce(p.name, 'Закрытый профиль') from public.bv_blocks b
    left join public.bv_plants p on p.id = b.target_plant_id and p.owner_id = b.blocked_id and p.is_public
      and bloomverse_private.bv_is_accepted(p.owner_id)
    where b.blocker_id = v_user order by b.created_at, b.target_plant_id;
end;
$$;

create function public.bv_block_plant(p_target_plant_id uuid, p_blocked boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_target uuid;
begin
  if p_blocked is null or p_target_plant_id is null then raise exception using errcode = '22023', message = 'Choose a block action and target'; end if;
  if not p_blocked then
    select b.blocked_id into v_target from public.bv_blocks b where b.blocker_id = v_user and b.target_plant_id = p_target_plant_id;
    if v_target is null then return true; end if;
    perform bloomverse_private.bv_lock_accounts(v_user, v_target);
    delete from public.bv_blocks b where b.blocker_id = v_user and b.blocked_id = v_target and b.target_plant_id = p_target_plant_id;
    return true;
  end if;
  select p.owner_id into v_target from public.bv_plants p where p.id = p_target_plant_id;
  if v_target is null or v_target = v_user then raise exception using errcode = '42501', message = 'Plant unavailable for this interaction'; end if;
  perform bloomverse_private.bv_lock_accounts(v_user, v_target);
  if exists (select 1 from public.bv_blocks b where b.blocker_id = v_user and b.blocked_id = v_target) then return true; end if;
  if not (exists (select 1 from public.bv_plants p where p.id = p_target_plant_id and p.owner_id = v_target
      and p.is_public and bloomverse_private.bv_is_accepted(p.owner_id))
    or exists (select 1 from public.bv_messages m
      where (m.sender_plant_id = p_target_plant_id and bloomverse_private.bv_owns_plant(m.recipient_plant_id, v_user))
        or (m.recipient_plant_id = p_target_plant_id and bloomverse_private.bv_owns_plant(m.sender_plant_id, v_user)))) then
    raise exception using errcode = '42501', message = 'Plant unavailable for this interaction';
  end if;
  if (select count(*) from public.bv_blocks b where b.blocker_id = v_user) >= 100 then
    raise exception using errcode = '54000', message = 'Beta block limit reached';
  end if;
  perform bloomverse_private.bv_rate(v_user, 'block', 200, 20);
  insert into public.bv_blocks(blocker_id, blocked_id, target_plant_id) values (v_user, v_target, p_target_plant_id);
  delete from public.bv_follows f using public.bv_plants a, public.bv_plants b
    where f.from_plant_id = a.id and f.to_plant_id = b.id
      and ((a.owner_id = v_user and b.owner_id = v_target) or (a.owner_id = v_target and b.owner_id = v_user));
  return true;
end;
$$;

create function public.bv_report_content(p_target_type text, p_target_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_reason text := bloomverse_private.bv_text(p_reason, 500);
  v_visible boolean;
  v_id uuid;
begin
  if p_target_id is null or p_target_type is null or p_target_type not in ('plant', 'post', 'comment', 'message') then
    raise exception using errcode = '22023', message = 'Unsupported report target';
  end if;
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  select r.id into v_id from public.bv_reports r where r.author_id = v_user and r.target_type = p_target_type and r.target_id = p_target_id;
  if v_id is not null then return v_id; end if;
  v_visible := case p_target_type
    when 'plant' then bloomverse_private.bv_can_view_plant(p_target_id)
    when 'post' then bloomverse_private.bv_can_view_post(p_target_id)
    when 'comment' then exists (select 1 from public.bv_comments c where c.id = p_target_id
      and bloomverse_private.bv_can_view_plant(c.plant_id) and bloomverse_private.bv_can_view_post(c.post_id))
    when 'message' then exists (select 1 from public.bv_messages m where m.id = p_target_id and (
      bloomverse_private.bv_owns_plant(m.sender_plant_id, v_user) or bloomverse_private.bv_owns_plant(m.recipient_plant_id, v_user)))
    else false end;
  if not v_visible then raise exception using errcode = '42501', message = 'Content unavailable for this interaction'; end if;
  if (select count(*) from public.bv_reports r where r.author_id = v_user) >= 200 then
    raise exception using errcode = '54000', message = 'Beta report limit reached';
  end if;
  perform bloomverse_private.bv_rate(v_user, 'report', 30, 8);
  insert into public.bv_reports(author_id, target_type, target_id, reason) values (v_user, p_target_type, p_target_id, v_reason) returning id into v_id;
  return v_id;
end;
$$;

create function public.bv_delete_my_post(p_post_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  delete from public.bv_posts p where p.id = p_post_id and bloomverse_private.bv_owns_plant(p.plant_id, v_user);
  return found;
end;
$$;

create function public.bv_delete_my_comment(p_comment_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  delete from public.bv_comments c where c.id = p_comment_id and bloomverse_private.bv_owns_plant(c.plant_id, v_user);
  return found;
end;
$$;

create function public.bv_delete_my_message(p_message_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  delete from public.bv_messages m where m.id = p_message_id and bloomverse_private.bv_owns_plant(m.sender_plant_id, v_user);
  return found;
end;
$$;

create function public.bv_export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  return pg_catalog.jsonb_build_object(
    'exported_at', pg_catalog.statement_timestamp(),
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

create function public.bv_delete_my_data() returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  delete from public.bv_reports r where r.author_id = v_user;
  delete from public.bv_blocks b where b.blocker_id = v_user;
  delete from public.bv_plants p where p.owner_id = v_user;
  return true;
end;
$$;

revoke all on all functions in schema bloomverse_private from public, anon, authenticated, service_role;
grant execute on function bloomverse_private.bv_session_is_accepted(), bloomverse_private.bv_session_owns_plant(uuid),
  bloomverse_private.bv_can_view_plant(uuid), bloomverse_private.bv_can_view_post(uuid) to authenticated;

revoke all on function public.bv_my_beta_status(), public.bv_accept_rules(), public.bv_my_plants(), public.bv_create_plant(text, text, text),
  public.bv_set_plant_public(uuid, boolean), public.bv_publish_post(uuid, text), public.bv_follow_plant(uuid, uuid, boolean),
  public.bv_add_comment(uuid, uuid, text), public.bv_send_message(uuid, uuid, text), public.bv_my_blocks(), public.bv_block_plant(uuid, boolean),
  public.bv_report_content(text, uuid, text), public.bv_delete_my_post(uuid), public.bv_delete_my_comment(uuid), public.bv_delete_my_message(uuid),
  public.bv_export_my_data(), public.bv_delete_my_data() from public, anon, authenticated, service_role;
grant execute on function public.bv_my_beta_status(), public.bv_accept_rules(), public.bv_my_plants(), public.bv_create_plant(text, text, text),
  public.bv_set_plant_public(uuid, boolean), public.bv_publish_post(uuid, text), public.bv_follow_plant(uuid, uuid, boolean),
  public.bv_add_comment(uuid, uuid, text), public.bv_send_message(uuid, uuid, text), public.bv_my_blocks(), public.bv_block_plant(uuid, boolean),
  public.bv_report_content(text, uuid, text), public.bv_delete_my_post(uuid), public.bv_delete_my_comment(uuid), public.bv_delete_my_message(uuid),
  public.bv_export_my_data(), public.bv_delete_my_data() to authenticated;

notify pgrst, 'reload schema';
commit;
