begin;

create table bloomverse_private.bv_game_profiles (
  plant_id uuid primary key references public.bv_plants(id) on delete cascade,
  personality text not null check (personality in ('philosopher', 'restless', 'sleepy', 'grumpy', 'artist')),
  activated_at timestamptz,
  care_days integer not null default 7 check (care_days between 1 and 30),
  allow_postcards boolean not null default false,
  notifications_seen_at timestamptz
);

create table bloomverse_private.bv_game_schedules (
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  starts_at timestamptz not null,
  days integer not null check (days between 1 and 30),
  primary key (plant_id, starts_at)
);

create table bloomverse_private.bv_game_vacations (
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at and ends_at <= starts_at + interval '720 hours'),
  primary key (plant_id, starts_at)
);

create table bloomverse_private.bv_game_journal (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  kind text not null check (kind in ('care', 'note', 'leaf', 'bloom', 'light', 'leaves', 'repot', 'fertilize', 'watering')),
  body text not null check (pg_catalog.char_length(body) <= 240),
  outcome text check (outcome in ('no_action', 'watered', 'checked')),
  xp integer not null default 0 check (xp between 0 and 20),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  source_key text,
  unique (plant_id, source_key)
);

create table bloomverse_private.bv_game_completed_care (
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  window_start timestamptz not null,
  completed_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (plant_id, window_start)
);

create table bloomverse_private.bv_game_photo_refs (
  photo_id uuid primary key,
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  accepted_at timestamptz not null,
  public_ready boolean not null default false,
  removed boolean not null default false
);

create table bloomverse_private.bv_game_xp (
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  source_key text not null,
  amount integer not null check (amount between 1 and 100),
  is_care boolean not null default false,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (plant_id, source_key)
);

create table bloomverse_private.bv_game_wallets (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  coins integer not null default 0 check (coins >= 0)
);
create table bloomverse_private.bv_game_package_claims (
  owner_id uuid primary key references auth.users(id) on delete cascade
);

create table bloomverse_private.bv_game_catalog (
  id text primary key,
  slot text not null check (slot in ('pot', 'room', 'postcard', 'badge')),
  title text not null,
  price integer not null check (price >= 0),
  package_only boolean not null default false
);
insert into bloomverse_private.bv_game_catalog(id, slot, title, price, package_only) values
  ('pot_clay','pot','Clay pot',0,false), ('pot_sage','pot','Sage pot',50,false), ('pot_sun','pot','Sun pot',100,false),
  ('room_sun','room','Sunny nook',0,false), ('room_rose','room','Rose room',40,false), ('room_jungle','room','Jungle room',80,false),
  ('card_thanks','postcard','Thank you',0,false), ('card_leaf','postcard','New leaf',20,false), ('card_bloom','postcard','Happy bloom',40,false),
  ('badge_star','badge','Gold star',0,false), ('badge_moon','badge','Moon badge',0,true);

create table bloomverse_private.bv_game_inventory (
  owner_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null references bloomverse_private.bv_game_catalog(id),
  primary key (owner_id, item_id)
);
create table bloomverse_private.bv_game_equipped (
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  slot text not null,
  item_id text not null references bloomverse_private.bv_game_catalog(id),
  primary key (plant_id, slot)
);

create table bloomverse_private.bv_game_medals (
  id text primary key, title text not null, description text not null
);
insert into bloomverse_private.bv_game_medals values
  ('first_leaf','First leaf','Record a new leaf in the diary.'),
  ('first_bloom','First bloom','Record a bloom in the diary.'),
  ('first_photo','First photo','Complete the first photo check-in.'),
  ('weekly_photo','Weekly photo','Complete a later weekly photo window.'),
  ('care_rhythm','Care rhythm','Complete three planned checks.'),
  ('level_2','Level 2','Reach level 2.'), ('level_5','Level 5','Reach level 5.'),
  ('level_10','Level 10','Reach level 10.'), ('level_20','Level 20','Reach level 20.'),
  ('contest_winner','Contest winner','Share or win first place in an official competition.');
create table bloomverse_private.bv_game_achievements (
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  medal_id text not null references bloomverse_private.bv_game_medals(id),
  earned_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (plant_id, medal_id)
);

create table bloomverse_private.bv_game_daily_budgets (
  owner_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('heart', 'postcard', 'options', 'care', 'journal', 'vacation', 'shop', 'contest', 'mail')),
  used integer not null check (used > 0),
  primary key (owner_id, day, kind)
);
create table bloomverse_private.bv_game_directed_budgets (
  owner_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null,
  day date not null,
  kind text not null check (kind in ('heart','postcard')),
  primary key (owner_id, target_id, day, kind)
);
create table bloomverse_private.bv_game_hearts (
  sender_owner_id uuid not null references auth.users(id) on delete cascade,
  from_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  to_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  day date not null,
  primary key (sender_owner_id, to_plant_id, day)
);
create table bloomverse_private.bv_game_postcards (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  sender_owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_owner_id uuid not null references auth.users(id) on delete cascade,
  from_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  to_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  template text not null check (template in ('thanks', 'leaf', 'bloom', 'sunshine', 'birthday')),
  caption text not null check (pg_catalog.char_length(caption) <= 120),
  day date not null,
  read_at timestamptz,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  unique (sender_owner_id, recipient_owner_id, day)
);

create table bloomverse_private.bv_game_contests (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  title text not null check (pg_catalog.char_length(title) between 1 and 100),
  rules text not null check (pg_catalog.char_length(rules) between 1 and 500),
  species text check (species in ('Фикус','Орхидея','Кактус','Монстера','Другое')),
  submission_starts_at timestamptz not null,
  submission_ends_at timestamptz not null,
  vote_ends_at timestamptz not null,
  finalized_at timestamptz,
  check (submission_starts_at < submission_ends_at and submission_ends_at < vote_ends_at)
);
create table bloomverse_private.bv_game_entries (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  contest_id uuid not null references bloomverse_private.bv_game_contests(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  photo_id uuid not null references bloomverse_private.bv_game_photo_refs(photo_id) on delete cascade,
  caption text not null check (pg_catalog.char_length(caption) <= 120),
  state text not null default 'pending' check (state in ('pending','approved','rejected','hidden')),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  unique (contest_id, owner_id),
  unique (contest_id, id)
);
create table bloomverse_private.bv_game_entry_claims (
  contest_id uuid not null references bloomverse_private.bv_game_contests(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  primary key (contest_id, owner_id)
);
create table bloomverse_private.bv_game_votes (
  contest_id uuid not null references bloomverse_private.bv_game_contests(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid references bloomverse_private.bv_game_entries(id) on delete set null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (contest_id, voter_id)
);
create table bloomverse_private.bv_game_results (
  entry_id uuid primary key references bloomverse_private.bv_game_entries(id) on delete cascade,
  votes integer not null check (votes >= 0),
  rank integer not null check (rank > 0)
);
create table bloomverse_private.bv_game_entry_moderation (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  entry_id uuid not null references bloomverse_private.bv_game_entries(id) on delete cascade,
  decision text not null check (decision in ('approved','rejected','hidden')),
  reason text not null check (pg_catalog.char_length(reason) between 1 and 300),
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);

create table bloomverse_private.bv_game_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  fingerprint bytea not null,
  result jsonb not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (owner_id, request_id)
);

create index bv_game_journal_recent_idx on bloomverse_private.bv_game_journal(plant_id, created_at desc);
create index bv_game_photo_refs_plant_idx on bloomverse_private.bv_game_photo_refs(plant_id, accepted_at desc) where not removed;
create index bv_game_hearts_target_idx on bloomverse_private.bv_game_hearts(to_plant_id, day);
create index bv_game_cards_recipient_idx on bloomverse_private.bv_game_postcards(recipient_owner_id, to_plant_id, created_at desc);
create index bv_game_entries_plant_idx on bloomverse_private.bv_game_entries(plant_id);
create index bv_game_entries_photo_idx on bloomverse_private.bv_game_entries(photo_id);
create index bv_game_votes_entry_idx on bloomverse_private.bv_game_votes(contest_id, entry_id);
create index bv_game_votes_owner_idx on bloomverse_private.bv_game_votes(voter_id);
create index bv_game_moderation_entry_idx on bloomverse_private.bv_game_entry_moderation(entry_id);

do $$
declare v_table name;
begin
  for v_table in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'bloomverse_private' and c.relkind = 'r' and pg_catalog.left(c.relname::text, 8) = 'bv_game_'
  loop
    execute pg_catalog.format('alter table bloomverse_private.%I enable row level security', v_table);
    execute pg_catalog.format('revoke all on table bloomverse_private.%I from public, anon, authenticated, service_role', v_table);
  end loop;
end;
$$;

create function bloomverse_private.bv_game_personality(p_avatar text) returns text
language sql immutable set search_path = '' as $$
  select case p_avatar when 'fred' then 'philosopher' when 'bella' then 'artist' when 'spike' then 'grumpy' else 'restless' end;
$$;

insert into bloomverse_private.bv_game_profiles(plant_id, personality)
select p.id, bloomverse_private.bv_game_personality(p.avatar) from public.bv_plants p;

create function bloomverse_private.bv_game_new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into bloomverse_private.bv_game_profiles(plant_id, personality) values (new.id, bloomverse_private.bv_game_personality(new.avatar));
  return new;
end;
$$;
create trigger bv_game_create_profile after insert on public.bv_plants for each row execute function bloomverse_private.bv_game_new_profile();

create function bloomverse_private.bv_game_owner_lock(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 490031));
$$;

create function bloomverse_private.bv_game_day(p_at timestamptz) returns date
language sql immutable set search_path = '' as $$
  select pg_catalog.timezone('UTC', p_at)::date;
$$;

create function bloomverse_private.bv_game_budget(p_user uuid, p_kind text, p_max integer) returns void
language plpgsql set search_path = '' as $$
declare v_day date := bloomverse_private.bv_game_day(pg_catalog.clock_timestamp());
begin
  insert into bloomverse_private.bv_game_daily_budgets as d(owner_id, day, kind, used) values (p_user, v_day, p_kind, 1)
    on conflict (owner_id, day, kind) do update set used = d.used + 1 where d.used < p_max;
  if not found then raise exception using errcode = '54000', message = 'Game action quota reached'; end if;
  delete from bloomverse_private.bv_game_daily_budgets d where d.owner_id = p_user and d.day < v_day - 3;
end;
$$;

create function bloomverse_private.bv_game_medal(p_plant uuid, p_medal text) returns void
language sql set search_path = '' as $$
  insert into bloomverse_private.bv_game_achievements(plant_id, medal_id) values (p_plant, p_medal) on conflict do nothing;
$$;

create function bloomverse_private.bv_game_credit(p_plant uuid, p_owner uuid, p_key text, p_xp integer, p_coins integer, p_is_care boolean) returns integer
language plpgsql set search_path = '' as $$
declare
  v_total integer;
  v_award integer := p_xp;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_level integer;
begin
  if p_is_care then
    select greatest(0, least(p_xp, 40 - coalesce(sum(x.amount), 0)))::integer into v_award
      from bloomverse_private.bv_game_xp x where x.plant_id = p_plant and x.is_care
        and x.created_at >= (bloomverse_private.bv_game_day(v_now)::timestamp at time zone 'UTC');
  end if;
  if v_award = 0 then return 0; end if;

  insert into bloomverse_private.bv_game_xp(plant_id, source_key, amount, is_care) values (p_plant, p_key, v_award, p_is_care)
    on conflict do nothing;
  if not found then return 0; end if;
  if p_coins > 0 then
    insert into bloomverse_private.bv_game_wallets as w(owner_id, coins) values (p_owner, p_coins)
      on conflict (owner_id) do update set coins = w.coins + excluded.coins;
  end if;
  select coalesce(sum(x.amount), 0)::integer into v_total from bloomverse_private.bv_game_xp x where x.plant_id = p_plant;
  foreach v_level in array array[2,5,10,20] loop
    if 1 + v_total / 100 >= v_level then perform bloomverse_private.bv_game_medal(p_plant, 'level_' || v_level::text); end if;
  end loop;
  return v_award;
end;
$$;

create function bloomverse_private.bv_game_vacation_end(p_plant uuid, p_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select max(v.ends_at) from bloomverse_private.bv_game_vacations v where v.plant_id = p_plant and p_at >= v.starts_at and p_at < v.ends_at;
$$;

create function bloomverse_private.bv_game_sync_photo(p_photo_id uuid, p_plant_id uuid, p_accepted_at timestamptz, p_public_ready boolean, p_removed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_profile bloomverse_private.bv_game_profiles%rowtype;
  v_window integer;
begin
  select p.owner_id into v_owner from public.bv_plants p where p.id = p_plant_id;
  if v_owner is null then return; end if;
  perform bloomverse_private.bv_game_owner_lock(v_owner);
  if p_removed then
    update bloomverse_private.bv_game_photo_refs f set public_ready = false, removed = true where f.photo_id = p_photo_id and f.plant_id = p_plant_id;
    return;
  end if;
  if p_accepted_at is null or p_accepted_at > pg_catalog.clock_timestamp() then return; end if;
  insert into bloomverse_private.bv_game_photo_refs(photo_id, plant_id, accepted_at, public_ready)
    values (p_photo_id, p_plant_id, p_accepted_at, coalesce(p_public_ready, false)) on conflict do nothing;
  if not found then
    update bloomverse_private.bv_game_photo_refs f set public_ready = coalesce(p_public_ready, false)
      where f.photo_id = p_photo_id and f.plant_id = p_plant_id and not f.removed;
    return;
  end if;

  select * into v_profile from bloomverse_private.bv_game_profiles g where g.plant_id = p_plant_id;
  if v_profile.activated_at is null then
    update bloomverse_private.bv_game_profiles g set activated_at = p_accepted_at where g.plant_id = p_plant_id;
    insert into bloomverse_private.bv_game_schedules(plant_id, starts_at, days) values (p_plant_id, p_accepted_at, v_profile.care_days);
    perform bloomverse_private.bv_game_credit(p_plant_id, v_owner, 'activation', 20, 0, false);
    perform bloomverse_private.bv_game_medal(p_plant_id, 'first_photo');
  elsif p_accepted_at >= v_profile.activated_at and bloomverse_private.bv_game_vacation_end(p_plant_id, p_accepted_at) is null then
    v_window := floor(extract(epoch from p_accepted_at - v_profile.activated_at) / 604800)::integer;
    if v_window > 0 and bloomverse_private.bv_game_credit(p_plant_id, v_owner, 'photo:' || v_window, 50, 10, false) > 0 then
      perform bloomverse_private.bv_game_medal(p_plant_id, 'weekly_photo');
    end if;
  end if;
end;
$$;

create function bloomverse_private.bv_game_window_at(p_plant uuid, p_at timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz, next_at timestamptz, status text)
language sql stable set search_path = '' as $$
  with schedule as (
    select s.starts_at, s.days from bloomverse_private.bv_game_schedules s
    where s.plant_id = p_plant and s.starts_at <= p_at order by s.starts_at desc limit 1
  ), starts as (
    select s.starts_at + interval '24 hours' * (s.days * floor(extract(epoch from p_at - s.starts_at) / (s.days * 86400)))::double precision as starts_at,
      s.days from schedule s
  ), ends as (
    select s.starts_at, least(s.starts_at + interval '24 hours' * s.days, (select min(n.starts_at) from bloomverse_private.bv_game_schedules n
      where n.plant_id = p_plant and n.starts_at > p_at)) as next_at, s.days from starts s
  ), effective_window as (
    select e.starts_at, least(e.next_at, e.starts_at + interval '24 hours' * least(e.days,2)) as ends_at, e.next_at from ends e
  )
  select w.starts_at, w.ends_at, w.next_at,
    case when bloomverse_private.bv_game_vacation_end(p_plant, p_at) is not null then 'vacation'
      when exists (select 1 from bloomverse_private.bv_game_completed_care c where c.plant_id = p_plant and c.window_start = w.starts_at) then 'completed'
      when p_at >= w.ends_at then 'expired' else 'pending' end
  from effective_window w;
$$;

create function bloomverse_private.bv_game_schedule_from(p_plant uuid, p_starts timestamptz, p_days integer, p_now timestamptz) returns void
language plpgsql set search_path = '' as $$
begin
  delete from bloomverse_private.bv_game_schedules s where s.plant_id = p_plant and s.starts_at > p_now;
  insert into bloomverse_private.bv_game_schedules(plant_id, starts_at, days) values (p_plant, p_starts, p_days)
    on conflict (plant_id, starts_at) do update set days = excluded.days;
end;
$$;

create function bloomverse_private.bv_game_progress(p_plant uuid, p_at timestamptz) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_activation timestamptz;
  v_xp integer;
  v_hearts integer;
  v_vacation timestamptz := bloomverse_private.bv_game_vacation_end(p_plant, p_at);
  v_care_total integer := 0;
  v_care_finished integer := 0;
  v_care_done integer := 0;
  v_photo_total integer := 0;
  v_photo_done integer := 0;
  v_photo_fresh boolean := false;
  v_score integer;
begin
  select g.activated_at into v_activation from bloomverse_private.bv_game_profiles g where g.plant_id = p_plant;
  select coalesce(sum(x.amount),0)::integer into v_xp from bloomverse_private.bv_game_xp x where x.plant_id = p_plant;
  select count(*) into v_hearts from bloomverse_private.bv_game_hearts h where h.to_plant_id = p_plant;

  if v_activation is not null then
    with epochs as (
      select s.starts_at, s.days, lead(s.starts_at) over (order by s.starts_at) as next_epoch
      from bloomverse_private.bv_game_schedules s where s.plant_id = p_plant and s.starts_at <= p_at
    ), slots as (
      select e.next_epoch, e.days, e.starts_at + interval '24 hours' * (e.days * slot.n) as starts_at
      from epochs e cross join lateral pg_catalog.generate_series(
        greatest(0, floor(extract(epoch from (p_at - interval '720 hours') - e.starts_at) / (e.days * 86400))::integer),
        floor(extract(epoch from least(p_at, e.next_epoch) - e.starts_at) / (e.days * 86400))::integer
      ) slot(n)
    ), windows as (
      select s.starts_at, least(s.starts_at + interval '24 hours' * least(s.days,2), s.next_epoch) as ends_at
      from slots s where s.next_epoch is null or s.starts_at < s.next_epoch
    )
    select count(*), count(*) filter (where c.window_start is not null), count(*) filter (where w.ends_at <= p_at)
      into v_care_total, v_care_done, v_care_finished
    from windows w left join bloomverse_private.bv_game_completed_care c on c.plant_id = p_plant and c.window_start = w.starts_at
    where w.ends_at > p_at - interval '672 hours' and (w.ends_at <= p_at or c.window_start is not null)
      and (c.window_start is not null or not exists (select 1 from bloomverse_private.bv_game_vacations v
        where v.plant_id = p_plant and v.starts_at < w.ends_at and v.ends_at > w.starts_at));

    with windows as (
      select v_activation + interval '168 hours' * w.n as starts_at,
        v_activation + interval '168 hours' * (w.n + 1) as ends_at
      from pg_catalog.generate_series(greatest(0, floor(extract(epoch from (p_at - interval '672 hours') - v_activation) / 604800)::integer),
        floor(extract(epoch from p_at - v_activation) / 604800)::integer - 1) w(n)
    )
    select count(*), count(*) filter (where exists (select 1 from bloomverse_private.bv_game_photo_refs f
      where f.plant_id = p_plant and not f.removed and f.accepted_at >= w.starts_at and f.accepted_at < w.ends_at))
      into v_photo_total, v_photo_done
    from windows w where not exists (select 1 from bloomverse_private.bv_game_vacations v
      where v.plant_id = p_plant and v.starts_at < w.ends_at and v.ends_at > w.starts_at);

    select exists (select 1 from bloomverse_private.bv_game_photo_refs f where f.plant_id = p_plant and not f.removed
      and f.accepted_at >= p_at - interval '336 hours' and f.accepted_at <= p_at) into v_photo_fresh;

    if v_care_total + v_photo_total > 0 then
      v_score := round((coalesce(70.0 * v_care_done / nullif(v_care_total,0),0) + coalesce(30.0 * v_photo_done / nullif(v_photo_total,0),0))
        * 100 / ((case when v_care_total > 0 then 70 else 0 end) + (case when v_photo_total > 0 then 30 else 0 end)))::integer;
    end if;
  end if;
  return pg_catalog.jsonb_build_object('xp',v_xp,'level',1+v_xp/100,'levelXp',v_xp%100,'happiness',v_score,'heartCount',v_hearts,
    'photoFresh',v_photo_fresh,'happinessEligible',v_score is not null and v_care_finished >= 2 and v_photo_total > 0
      and v_photo_fresh and v_activation <= p_at - interval '336 hours' and v_vacation is null,
    'mood',case when v_vacation is not null then 'resting' when v_score is null or not v_photo_fresh then 'curious'
      when v_score >= 80 then 'happy' else 'calm' end);
end;
$$;

create function bloomverse_private.bv_game_plant_json(p_plant uuid) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('id',p.id,'name',p.name,'species',p.species,'avatar',p.avatar,'bio',p.bio,
    'isPublic',p.is_public,'createdAt',p.created_at,'personality',g.personality,'activatedAt',g.activated_at)
  from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id = p.id where p.id = p_plant;
$$;

create function bloomverse_private.bv_game_achievements_json(p_plant uuid, p_all boolean) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',m.id,'title',m.title,'description',m.description,'earnedAt',a.earned_at)
    order by a.earned_at desc nulls last,m.id),'[]'::jsonb)
  from bloomverse_private.bv_game_medals m left join bloomverse_private.bv_game_achievements a on a.medal_id = m.id and a.plant_id = p_plant
  where p_all or a.earned_at is not null;
$$;

create function bloomverse_private.bv_game_equipped_json(p_plant uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_object_agg(e.slot,e.item_id),'{}'::jsonb) from bloomverse_private.bv_game_equipped e where e.plant_id = p_plant;
$$;

create function public.bv_game_snapshot(p_plant_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_profile bloomverse_private.bv_game_profiles%rowtype;
  v_window jsonb;
  v_coins integer;
begin
  if not bloomverse_private.bv_owns_plant(p_plant_id,v_user) then raise exception using errcode='42501',message='Plant unavailable'; end if;
  select * into v_profile from bloomverse_private.bv_game_profiles g where g.plant_id = p_plant_id;
  select pg_catalog.jsonb_build_object('id',w.starts_at,'startsAt',w.starts_at,'dueAt',w.starts_at,'endsAt',w.ends_at,
    'nextDueAt',w.next_at,'status',w.status) into v_window from bloomverse_private.bv_game_window_at(p_plant_id,v_now) w;
  select coalesce((select w.coins from bloomverse_private.bv_game_wallets w where w.owner_id = v_user),0) into v_coins;
  return pg_catalog.jsonb_build_object(
    'plant',bloomverse_private.bv_game_plant_json(p_plant_id), 'progress',bloomverse_private.bv_game_progress(p_plant_id,v_now),
    'care',pg_catalog.jsonb_build_object('careDays',v_profile.care_days,'vacationUntil',bloomverse_private.bv_game_vacation_end(p_plant_id,v_now),'window',v_window),
    'journal',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',j.id,'kind',j.kind,'body',j.body,
      'outcome',j.outcome,'createdAt',j.created_at,'xp',j.xp) order by j.created_at desc,j.id) from bloomverse_private.bv_game_journal j where j.plant_id = p_plant_id),'[]'::jsonb),
    'wallet',pg_catalog.jsonb_build_object('coins',v_coins,'equipped',bloomverse_private.bv_game_equipped_json(p_plant_id),
      'owned',(select pg_catalog.jsonb_agg(c.id order by c.id) from bloomverse_private.bv_game_catalog c where (c.price = 0 and not c.package_only)
        or exists (select 1 from bloomverse_private.bv_game_inventory i where i.owner_id = v_user and i.item_id = c.id)),
      'catalog',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.id,'slot',c.slot,'title',c.title,'price',c.price,'packageOnly',c.package_only)
        order by c.slot,c.price,c.id) from bloomverse_private.bv_game_catalog c),
      'packageOpened',exists(select 1 from bloomverse_private.bv_game_package_claims p where p.owner_id=v_user),
      'allowPostcards',v_profile.allow_postcards,'heartsRemaining',5-coalesce((select d.used from bloomverse_private.bv_game_daily_budgets d
        where d.owner_id=v_user and d.kind='heart' and d.day=bloomverse_private.bv_game_day(v_now)),0)),
    'achievements',bloomverse_private.bv_game_achievements_json(p_plant_id,true),
    'notifications',bloomverse_private.bv_game_notifications(p_plant_id,v_profile.notifications_seen_at,v_now),
    'mail',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',m.id,'template',m.template,'caption',m.caption,
      'fromPlantId',m.from_plant_id,'fromName',case when bloomverse_private.bv_can_view_plant(p.id) then p.name else 'Закрытый профиль' end,
      'readAt',m.read_at,'createdAt',m.created_at) order by m.created_at desc,m.id)
      from (select pc.* from bloomverse_private.bv_game_postcards pc where pc.to_plant_id=p_plant_id and pc.recipient_owner_id=v_user
        and v_profile.allow_postcards and not bloomverse_private.bv_are_blocked(v_user,pc.sender_owner_id) order by pc.created_at desc,pc.id limit 100) m
      join public.bv_plants p on p.id=m.from_plant_id),'[]'::jsonb)
  );
end;
$$;

create function public.bv_game_public_profile(p_plant_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not bloomverse_private.bv_can_view_plant(p_plant_id) then raise exception using errcode='42501',message='Plant unavailable'; end if;
  return pg_catalog.jsonb_build_object('plant',bloomverse_private.bv_game_plant_json(p_plant_id),
    'progress',bloomverse_private.bv_game_progress(p_plant_id,pg_catalog.statement_timestamp()),
    'achievements',bloomverse_private.bv_game_achievements_json(p_plant_id,false),'equipped',bloomverse_private.bv_game_equipped_json(p_plant_id),
    'network',bloomverse_private.bv_game_network(p_plant_id));
end;
$$;

create function public.bv_game_leaderboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_season timestamptz := pg_catalog.date_trunc('week',pg_catalog.timezone('UTC',v_now)) at time zone 'UTC';
  v_happiest jsonb;
  v_loved jsonb;
begin
  perform bloomverse_private.bv_require_user();
  with participants as materialized (
    select p.id as "plantId",p.name,p.species,p.avatar,bloomverse_private.bv_game_progress(p.id,v_now) as stats,
      (select count(*)::integer from bloomverse_private.bv_game_hearts h where h.to_plant_id=p.id and h.day>=bloomverse_private.bv_game_day(v_season)) as loves,
      bloomverse_private.bv_game_vacation_end(p.id,v_now) is null and g.activated_at<=v_now-interval '336 hours' as popularity_ready
    from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
    where p.is_public and g.activated_at is not null and bloomverse_private.bv_can_view_plant(p.id)
  ), happiness as (
    select p."plantId",p.name,p.species,p.avatar,(p.stats->>'happiness')::integer as score,(p.stats->>'level')::integer as level,
      dense_rank() over (order by (p.stats->>'happiness')::integer desc) as rank
    from participants p where (p.stats->>'happinessEligible')::boolean order by score desc,p."plantId" limit 100
  ), popularity as (
    select p."plantId",p.name,p.species,p.avatar,p.loves as score,(p.stats->>'level')::integer as level,
      dense_rank() over (order by p.loves desc) as rank
    from participants p where p.popularity_ready and (p.stats->>'photoFresh')::boolean and p.loves>0 order by score desc,p."plantId" limit 100
  )
  select (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(h) order by h.rank,h."plantId"),'[]'::jsonb) from happiness h),
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l) order by l.rank,l."plantId"),'[]'::jsonb) from popularity l)
    into v_happiest,v_loved;
  return pg_catalog.jsonb_build_object('seasonStart',v_season,'seasonEnd',v_season+interval '168 hours','happiness',v_happiest,'popularity',v_loved);
end;
$$;

create function bloomverse_private.bv_game_uuid(p_payload jsonb, p_key text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare v_text text := p_payload->>p_key;
begin
  if v_text is null or v_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception using errcode='22023',message='Invalid game identifier';
  end if;
  return v_text::uuid;
end;
$$;

create function bloomverse_private.bv_game_optional_text(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare v_text text := pg_catalog.regexp_replace(coalesce(p_text,''),'^[[:space:]]+|[[:space:]]+$','','g');
begin
  if pg_catalog.char_length(v_text)>p_max then raise exception using errcode='22023',message='Game text is too long'; end if;
  return v_text;
end;
$$;

create function bloomverse_private.bv_game_contest_lock(p_contest uuid) returns void
language sql set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_contest::text,490032));
$$;

create function bloomverse_private.bv_game_entry_is_eligible(p_entry uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from bloomverse_private.bv_game_entries e join public.bv_plants p on p.id=e.plant_id
    join bloomverse_private.bv_game_photo_refs f on f.photo_id=e.photo_id and f.plant_id=p.id
    where e.id=p_entry and e.state='approved' and p.is_public and f.public_ready and not f.removed
     and bloomverse_private.bv_is_accepted(p.owner_id));
$$;

create function public.bv_game_action(p_action text, p_plant_id uuid, p_request_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_now timestamptz;
  v_day date;
  v_profile bloomverse_private.bv_game_profiles%rowtype;
  v_window record;
  v_days integer;
  v_vacation bloomverse_private.bv_game_vacations%rowtype;
  v_next timestamptz;
  v_target uuid;
  v_peer uuid;
  v_contest_id uuid;
  v_contest bloomverse_private.bv_game_contests%rowtype;
  v_entry bloomverse_private.bv_game_entries%rowtype;
  v_photo bloomverse_private.bv_game_photo_refs%rowtype;
  v_catalog bloomverse_private.bv_game_catalog%rowtype;
  v_receipt bloomverse_private.bv_game_receipts%rowtype;
  v_fingerprint bytea;
  v_result jsonb := '{"ok":true}'::jsonb;
  v_fields text[];
  v_key text;
  v_body text;
  v_xp integer := 0;
  v_id uuid;
begin
  v_fields := case p_action
    when 'options' then array['personality','careDays','bio'] when 'care' then array['outcome','note']
    when 'journal' then array['kind','body'] when 'vacation' then array['days']
    when 'heart' then array['targetId'] when 'package' then array[]::text[] when 'buy' then array['itemId']
    when 'equip' then array['itemId','slot'] when 'postcard' then array['targetId','template','caption']
    when 'mail_read' then array['mailId'] when 'mail_preferences' then array['allowPostcards']
    when 'notifications_read' then array[]::text[]
    when 'contest_enter' then array['contestId','photoId','caption'] when 'contest_vote' then array['contestId','entryId'] else null end;
  if p_plant_id is null or p_request_id is null or v_fields is null or p_payload is null or pg_catalog.jsonb_typeof(p_payload)<>'object'
    or pg_catalog.octet_length(p_payload::text)>4096 or p_payload-v_fields <> '{}'::jsonb then
    raise exception using errcode='22023',message='Invalid game action';
  end if;
  if not bloomverse_private.bv_owns_plant(p_plant_id,v_user) then raise exception using errcode='42501',message='Plant unavailable'; end if;

  if p_action in ('heart','postcard') then
    v_target := bloomverse_private.bv_game_uuid(p_payload,'targetId');
    select p.owner_id into v_peer from public.bv_plants p where p.id=v_target;
  elsif p_action in ('contest_enter','contest_vote') then
    v_contest_id := bloomverse_private.bv_game_uuid(p_payload,'contestId');
    perform bloomverse_private.bv_game_contest_lock(v_contest_id);
    if p_action='contest_vote' then
      select * into v_entry from bloomverse_private.bv_game_entries e where e.id=bloomverse_private.bv_game_uuid(p_payload,'entryId') and e.contest_id=v_contest_id;
      v_peer := v_entry.owner_id;
    end if;
  end if;
  perform bloomverse_private.bv_lock_accounts(v_user,v_peer);
  if not bloomverse_private.bv_owns_plant(p_plant_id,v_user) then raise exception using errcode='42501',message='Plant unavailable'; end if;
  v_now := pg_catalog.clock_timestamp();
  v_day := bloomverse_private.bv_game_day(v_now);
  v_fingerprint := pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(p_action,p_plant_id,p_payload)::text,'UTF8'));
  select * into v_receipt from bloomverse_private.bv_game_receipts r where r.owner_id=v_user and r.request_id=p_request_id;
  if found then
    if v_receipt.fingerprint<>v_fingerprint then raise exception using errcode='22023',message='Request identifier already used'; end if;
    return v_receipt.result;
  end if;
  -- A bounded receipt history covers normal retries without retaining user text.
  delete from bloomverse_private.bv_game_receipts r where r.owner_id=v_user and r.created_at<v_now-interval '720 hours';
  if (select count(*) from bloomverse_private.bv_game_receipts r where r.owner_id=v_user)>=12000 then
    raise exception using errcode='54000',message='Game action history capacity reached';
  end if;
  select * into v_profile from bloomverse_private.bv_game_profiles g where g.plant_id=p_plant_id;

  if p_action='options' then
    if coalesce(p_payload->>'personality','') not in ('philosopher','restless','sleepy','grumpy','artist')
      or coalesce(p_payload->>'careDays','') !~ '^(?:[1-9]|[12][0-9]|30)$' then
      raise exception using errcode='22023',message='Invalid profile options';
    end if;
    v_body := bloomverse_private.bv_game_optional_text(p_payload->>'bio',160);
    v_days := (p_payload->>'careDays')::integer;
    perform bloomverse_private.bv_game_budget(v_user,'options',30);
    if v_days<>v_profile.care_days and v_profile.activated_at is not null then
      select * into v_window from bloomverse_private.bv_game_window_at(p_plant_id,v_now);
      v_next := greatest(bloomverse_private.bv_game_vacation_end(p_plant_id,v_now),v_window.next_at);
      perform bloomverse_private.bv_game_schedule_from(p_plant_id,v_next,v_days,v_now);
    end if;
    update bloomverse_private.bv_game_profiles g set personality=p_payload->>'personality',care_days=v_days where g.plant_id=p_plant_id;
    update public.bv_plants p set bio=v_body where p.id=p_plant_id;

  elsif p_action in ('care','journal') then
    v_key := p_payload->>'kind';
    if p_action='care' then
      if coalesce(p_payload->>'outcome','') not in ('no_action','watered','checked') then raise exception using errcode='22023',message='Invalid care outcome'; end if;
      v_body := bloomverse_private.bv_game_optional_text(p_payload->>'note',240);
      v_key := 'care';
    else
      if coalesce(v_key,'') not in ('note','leaf','bloom','light','leaves','repot','fertilize','watering') then raise exception using errcode='22023',message='Invalid journal kind'; end if;
      v_body := bloomverse_private.bv_text(p_payload->>'body',240);
    end if;
    if (select count(*) from bloomverse_private.bv_game_journal j where j.plant_id=p_plant_id)>=1000 then raise exception using errcode='54000',message='Journal capacity reached'; end if;
    perform bloomverse_private.bv_game_budget(v_user,p_action,30);
    if v_profile.activated_at is not null and bloomverse_private.bv_game_vacation_end(p_plant_id,v_now) is null then
      if p_action='care' then
        select * into v_window from bloomverse_private.bv_game_window_at(p_plant_id,v_now);
        if v_window.status='pending' and not exists(select 1 from bloomverse_private.bv_game_completed_care c
          where c.plant_id=p_plant_id and c.completed_at>v_now-interval '24 hours') then
          insert into bloomverse_private.bv_game_completed_care(plant_id,window_start) values (p_plant_id,v_window.starts_at) on conflict do nothing;
          if found then
            v_xp := bloomverse_private.bv_game_credit(p_plant_id,v_user,'care:'||extract(epoch from v_window.starts_at)::text,20,0,true);
            if (select count(*) from bloomverse_private.bv_game_completed_care c where c.plant_id=p_plant_id)>=3 then
              perform bloomverse_private.bv_game_medal(p_plant_id,'care_rhythm');
            end if;
          end if;
        end if;
      elsif v_key in ('light','leaves') then
        v_xp := bloomverse_private.bv_game_credit(p_plant_id,v_user,v_key||':'||v_day::text,10,0,true);
      end if;
    end if;
    insert into bloomverse_private.bv_game_journal(plant_id,kind,body,outcome,xp)
      values (p_plant_id,v_key,v_body,p_payload->>'outcome',v_xp) returning id into v_id;
    if v_key='leaf' then perform bloomverse_private.bv_game_medal(p_plant_id,'first_leaf'); end if;
    if v_key='bloom' then perform bloomverse_private.bv_game_medal(p_plant_id,'first_bloom'); end if;
    v_result := pg_catalog.jsonb_build_object('ok',true,'id',v_id,'xp',v_xp,'coins',0);

  elsif p_action='vacation' then
    if coalesce(p_payload->>'days','') !~ '^(?:[0-9]|[12][0-9]|30)$' then raise exception using errcode='22023',message='Invalid vacation length'; end if;
    v_days := (p_payload->>'days')::integer;
    select * into v_vacation from bloomverse_private.bv_game_vacations v where v.plant_id=p_plant_id and v.starts_at<=v_now and v.ends_at>v_now
      order by v.starts_at desc limit 1;
    perform bloomverse_private.bv_game_budget(v_user,'vacation',10);
    if v_vacation.starts_at is not null then
      v_next := greatest(v_now,v_vacation.starts_at+interval '24 hours'*v_days);
      update bloomverse_private.bv_game_vacations v set ends_at=v_next where v.plant_id=p_plant_id and v.starts_at=v_vacation.starts_at;
    elsif v_days>0 then
      v_next := v_now+interval '24 hours'*v_days;
      insert into bloomverse_private.bv_game_vacations(plant_id,starts_at,ends_at) values(p_plant_id,v_now,v_next);
    end if;
    if v_next is not null and v_profile.activated_at is not null then
      select * into v_window from bloomverse_private.bv_game_window_at(p_plant_id,v_now);
      perform bloomverse_private.bv_game_schedule_from(p_plant_id,greatest(v_next,v_window.next_at),v_profile.care_days,v_now);
    end if;

  elsif p_action in ('heart','postcard') then
    perform bloomverse_private.bv_lock_public_interaction(p_plant_id,v_target,false);
    if v_profile.activated_at is null or not exists(select 1 from bloomverse_private.bv_game_profiles g where g.plant_id=v_target and g.activated_at is not null) then
      raise exception using errcode='42501',message='A completed photo check-in is required';
    end if;
    if p_action='heart' then
      delete from bloomverse_private.bv_game_directed_budgets d where d.owner_id=v_user and d.day<v_day-3;
      insert into bloomverse_private.bv_game_directed_budgets(owner_id,target_id,day,kind) values(v_user,v_target,v_day,'heart') on conflict do nothing;
      if not found then raise exception using errcode='54000',message='This plant already received a heart today'; end if;
      perform bloomverse_private.bv_game_budget(v_user,'heart',5);
      insert into bloomverse_private.bv_game_hearts(sender_owner_id,from_plant_id,to_plant_id,day) values(v_user,p_plant_id,v_target,v_day);
    else
      v_key := p_payload->>'template';
      v_body := bloomverse_private.bv_game_optional_text(p_payload->>'caption',120);
      if coalesce(v_key,'') not in ('thanks','leaf','bloom','sunshine','birthday') then raise exception using errcode='22023',message='Invalid postcard template'; end if;
      if not exists(select 1 from bloomverse_private.bv_game_profiles g where g.plant_id=v_target and g.allow_postcards) then
        raise exception using errcode='42501',message='Recipient is not accepting postcards';
      end if;
      delete from bloomverse_private.bv_game_directed_budgets d where d.owner_id=v_user and d.day<v_day-3;
      insert into bloomverse_private.bv_game_directed_budgets(owner_id,target_id,day,kind) values(v_user,v_peer,v_day,'postcard') on conflict do nothing;
      if not found then raise exception using errcode='54000',message='This recipient already received a postcard today'; end if;
      if (select count(*) from bloomverse_private.bv_game_postcards c where c.recipient_owner_id=v_peer)>=2000 then
        raise exception using errcode='54000',message='Recipient inbox is full';
      end if;
      perform bloomverse_private.bv_game_budget(v_user,'postcard',3);
      insert into bloomverse_private.bv_game_postcards(sender_owner_id,recipient_owner_id,from_plant_id,to_plant_id,template,caption,day)
        values(v_user,v_peer,p_plant_id,v_target,v_key,v_body,v_day) returning id into v_id;
      v_result := pg_catalog.jsonb_build_object('ok',true,'id',v_id);
    end if;

  elsif p_action in ('package','buy','equip') then
    perform bloomverse_private.bv_game_budget(v_user,'shop',60);
    if p_action='package' then
      insert into bloomverse_private.bv_game_package_claims(owner_id) values(v_user) on conflict do nothing;
      if found then insert into bloomverse_private.bv_game_inventory(owner_id,item_id) values(v_user,'badge_moon') on conflict do nothing; end if;
    elsif p_action='equip' and p_payload ? 'itemId' and pg_catalog.jsonb_typeof(p_payload->'itemId')='null' then
      if coalesce(p_payload->>'slot','') not in ('pot','room','postcard','badge') then raise exception using errcode='22023',message='Invalid cosmetic slot'; end if;
      delete from bloomverse_private.bv_game_equipped e where e.plant_id=p_plant_id and e.slot=p_payload->>'slot';
    else
      select * into v_catalog from bloomverse_private.bv_game_catalog c where c.id=p_payload->>'itemId';
      if not found then raise exception using errcode='22023',message='Invalid cosmetic item'; end if;
      if p_action='buy' then
        if v_catalog.package_only then raise exception using errcode='42501',message='This item is a gift'; end if;
        if v_catalog.price>0 and not exists(select 1 from bloomverse_private.bv_game_inventory i where i.owner_id=v_user and i.item_id=v_catalog.id) then
          update bloomverse_private.bv_game_wallets w set coins=w.coins-v_catalog.price where w.owner_id=v_user and w.coins>=v_catalog.price;
          if not found then raise exception using errcode='54000',message='Insufficient cosmetic coins'; end if;
          insert into bloomverse_private.bv_game_inventory(owner_id,item_id) values(v_user,v_catalog.id);
        end if;
      else
        if (v_catalog.price>0 or v_catalog.package_only) and not exists(select 1 from bloomverse_private.bv_game_inventory i where i.owner_id=v_user and i.item_id=v_catalog.id) then
          raise exception using errcode='42501',message='Cosmetic item is not owned';
        end if;
        insert into bloomverse_private.bv_game_equipped(plant_id,slot,item_id) values(p_plant_id,v_catalog.slot,v_catalog.id)
          on conflict(plant_id,slot) do update set item_id=excluded.item_id;
      end if;
    end if;

  elsif p_action='mail_preferences' then
    if pg_catalog.jsonb_typeof(p_payload->'allowPostcards') is distinct from 'boolean' then raise exception using errcode='22023',message='Invalid inbox setting'; end if;
    perform bloomverse_private.bv_game_budget(v_user,'options',30);
    update bloomverse_private.bv_game_profiles g set allow_postcards=(p_payload->>'allowPostcards')::boolean where g.plant_id=p_plant_id;
  elsif p_action='mail_read' then
    perform bloomverse_private.bv_game_budget(v_user,'mail',120);
    update bloomverse_private.bv_game_postcards c set read_at=coalesce(c.read_at,v_now) where c.id=bloomverse_private.bv_game_uuid(p_payload,'mailId')
      and c.recipient_owner_id=v_user and c.to_plant_id=p_plant_id and v_profile.allow_postcards
      and not bloomverse_private.bv_are_blocked(v_user,c.sender_owner_id);
    if not found then raise exception using errcode='42501',message='Postcard unavailable'; end if;
  elsif p_action='notifications_read' then
    perform bloomverse_private.bv_game_budget(v_user,'mail',120);
    update bloomverse_private.bv_game_profiles g set notifications_seen_at=v_now where g.plant_id=p_plant_id;

  elsif p_action in ('contest_enter','contest_vote') then
    select * into v_contest from bloomverse_private.bv_game_contests c where c.id=v_contest_id;
    if not found or v_contest.finalized_at is not null then raise exception using errcode='42501',message='Competition unavailable'; end if;
    if v_profile.activated_at is null or not exists(select 1 from public.bv_plants p where p.id=p_plant_id and p.is_public) then
      raise exception using errcode='42501',message='An open plant with a photo check-in is required';
    end if;
    if p_action='contest_enter' then
      if v_now<v_contest.submission_starts_at or v_now>=v_contest.submission_ends_at then raise exception using errcode='42501',message='Submissions are closed'; end if;
      if v_contest.species is not null and not exists(select 1 from public.bv_plants p where p.id=p_plant_id and p.species=v_contest.species) then
        raise exception using errcode='42501',message='This species is not eligible';
      end if;
      select * into v_photo from bloomverse_private.bv_game_photo_refs f where f.photo_id=bloomverse_private.bv_game_uuid(p_payload,'photoId')
        and f.plant_id=p_plant_id and not f.removed and f.public_ready and f.accepted_at>=v_contest.submission_starts_at and f.accepted_at<v_contest.submission_ends_at;
      if not found then raise exception using errcode='42501',message='A moderated contest-window photo is required'; end if;
      insert into bloomverse_private.bv_game_entry_claims(contest_id,owner_id) values(v_contest_id,v_user) on conflict do nothing;
      if not found then raise exception using errcode='54000',message='Competition entry already entered'; end if;
      v_body := bloomverse_private.bv_game_optional_text(p_payload->>'caption',120);
      perform bloomverse_private.bv_game_budget(v_user,'contest',50);
      insert into bloomverse_private.bv_game_entries(contest_id,owner_id,plant_id,photo_id,caption)
        values(v_contest_id,v_user,p_plant_id,v_photo.photo_id,v_body) returning id into v_id;
      v_result := pg_catalog.jsonb_build_object('ok',true,'id',v_id);
    else
      if v_now<v_contest.submission_ends_at or v_now>=v_contest.vote_ends_at or v_entry.id is null or v_entry.owner_id=v_user
        or bloomverse_private.bv_are_blocked(v_user,v_entry.owner_id) or not bloomverse_private.bv_game_entry_is_eligible(v_entry.id) then
        raise exception using errcode='42501',message='This ballot is unavailable';
      end if;
      if exists(select 1 from bloomverse_private.bv_game_votes v where v.contest_id=v_contest_id and v.voter_id=v_user) then raise exception using errcode='54000',message='Competition ballot already used'; end if;
      perform bloomverse_private.bv_game_budget(v_user,'contest',50);
      insert into bloomverse_private.bv_game_votes(contest_id,voter_id,entry_id) values(v_contest_id,v_user,v_entry.id);
    end if;
  end if;

  insert into bloomverse_private.bv_game_receipts(owner_id,request_id,fingerprint,result) values(v_user,p_request_id,v_fingerprint,v_result);
  return v_result;
end;
$$;

create function public.bv_game_contests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_contests jsonb;
begin
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.id,'title',c.title,'rules',c.rules,'species',c.species,
    'submissionStartsAt',c.submission_starts_at,'submissionEndsAt',c.submission_ends_at,'voteEndsAt',c.vote_ends_at,
    'phase',case when v_now<c.submission_starts_at then 'upcoming' when v_now<c.submission_ends_at then 'submissions'
      when v_now<c.vote_ends_at then 'voting' else 'finished' end,
    'myEntryId',(select e.id from bloomverse_private.bv_game_entries e where e.contest_id=c.id and e.owner_id=v_user),
    'myEntryState',(select e.state from bloomverse_private.bv_game_entries e where e.contest_id=c.id and e.owner_id=v_user),
    'hasVoted',exists(select 1 from bloomverse_private.bv_game_votes v where v.contest_id=c.id and v.voter_id=v_user),
    'entries',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',e.id,'plantId',e.plant_id,
      'name',p.name,'avatar',p.avatar,'species',p.species,'photoId',e.photo_id,'caption',e.caption,'votes',r.votes,'rank',r.rank)
      order by r.rank nulls last,e.created_at,e.id) from bloomverse_private.bv_game_entries e
      join public.bv_plants p on p.id=e.plant_id left join bloomverse_private.bv_game_results r on r.entry_id=e.id
      where e.contest_id=c.id and bloomverse_private.bv_game_entry_is_eligible(e.id) and bloomverse_private.bv_can_view_plant(e.plant_id)),'[]'::jsonb),
    'finalizedAt',c.finalized_at) order by c.submission_starts_at desc,c.id),'[]'::jsonb) into v_contests
  from (select q.* from bloomverse_private.bv_game_contests q order by q.submission_starts_at desc,q.id limit 15) c;
  return pg_catalog.jsonb_build_object('contests',v_contests);
end;
$$;

create function public.bv_game_create_contest(p_title text,p_rules text,p_species text,p_submission_starts_at timestamptz,
  p_submission_ends_at timestamptz,p_vote_ends_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_submission_starts_at is null or p_submission_ends_at is null or p_vote_ends_at is null
    or p_submission_starts_at>=p_submission_ends_at or p_submission_ends_at>=p_vote_ends_at
    or p_vote_ends_at>p_submission_starts_at+interval '720 hours' or p_vote_ends_at<=pg_catalog.clock_timestamp()
    or (p_species is not null and p_species not in ('Фикус','Орхидея','Кактус','Монстера','Другое')) then
    raise exception using errcode='22023',message='Invalid competition dates or species';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(490032,1);
  if exists(select 1 from bloomverse_private.bv_game_contests c where c.submission_starts_at<p_vote_ends_at and c.vote_ends_at>p_submission_starts_at) then
    raise exception using errcode='54000',message='Another official competition overlaps this period';
  end if;
  insert into bloomverse_private.bv_game_contests(title,rules,species,submission_starts_at,submission_ends_at,vote_ends_at)
    values(bloomverse_private.bv_text(p_title,100),bloomverse_private.bv_text(p_rules,500),p_species,p_submission_starts_at,p_submission_ends_at,p_vote_ends_at)
    returning id into v_id;
  return v_id;
end;
$$;

create function public.bv_game_moderate_entry(p_entry_id uuid,p_decision text,p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_entry bloomverse_private.bv_game_entries%rowtype;
  v_contest bloomverse_private.bv_game_contests%rowtype;
begin
  if p_decision is null or p_decision not in ('approved','rejected','hidden') then raise exception using errcode='22023',message='Invalid moderation decision'; end if;
  select * into v_entry from bloomverse_private.bv_game_entries e where e.id=p_entry_id;
  if not found then return false; end if;
  perform bloomverse_private.bv_game_contest_lock(v_entry.contest_id);
  select * into v_contest from bloomverse_private.bv_game_contests c where c.id=v_entry.contest_id;
  if p_decision='approved' and (pg_catalog.clock_timestamp()>=v_contest.submission_ends_at or v_contest.finalized_at is not null
    or not exists(select 1 from bloomverse_private.bv_game_photo_refs f join public.bv_plants p on p.id=f.plant_id
      where f.photo_id=v_entry.photo_id and f.public_ready and not f.removed and p.is_public and bloomverse_private.bv_is_accepted(p.owner_id))) then
    raise exception using errcode='42501',message='Approval requires a public moderated photo before voting';
  end if;
  update bloomverse_private.bv_game_entries e set state=p_decision where e.id=p_entry_id;
  if not found then return false; end if;
  insert into bloomverse_private.bv_game_entry_moderation(entry_id,decision,reason) values(p_entry_id,p_decision,bloomverse_private.bv_text(p_reason,300));
  return true;
end;
$$;

create function public.bv_game_finalize_contest(p_contest_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_contest bloomverse_private.bv_game_contests%rowtype;
  v_winner uuid;
begin
  perform bloomverse_private.bv_game_contest_lock(p_contest_id);
  select * into v_contest from bloomverse_private.bv_game_contests c where c.id=p_contest_id;
  if not found then return false; end if;
  if v_contest.finalized_at is not null then return true; end if;
  if pg_catalog.clock_timestamp()<v_contest.vote_ends_at then raise exception using errcode='42501',message='Voting is still open'; end if;
  with counts as (
    select e.id,count(v.voter_id) filter (where bloomverse_private.bv_is_accepted(v.voter_id)
      and not bloomverse_private.bv_are_blocked(v.voter_id,e.owner_id))::integer as votes
    from bloomverse_private.bv_game_entries e left join bloomverse_private.bv_game_votes v on v.contest_id=p_contest_id and v.entry_id=e.id
    where e.contest_id=p_contest_id and bloomverse_private.bv_game_entry_is_eligible(e.id) group by e.id
  )
  insert into bloomverse_private.bv_game_results(entry_id,votes,rank)
  select c.id,c.votes,dense_rank() over(order by c.votes desc)::integer from counts c where (select max(a.votes) from counts a)>0;
  for v_winner in select e.plant_id from bloomverse_private.bv_game_entries e join bloomverse_private.bv_game_results r on r.entry_id=e.id
    where e.contest_id=p_contest_id and r.rank=1 loop
    perform bloomverse_private.bv_game_medal(v_winner,'contest_winner');
  end loop;
  update bloomverse_private.bv_game_contests c set finalized_at=pg_catalog.clock_timestamp() where c.id=p_contest_id;
  return true;
end;
$$;

create function bloomverse_private.bv_game_export_notes(p_user_id uuid,p_plant_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not bloomverse_private.bv_is_accepted(p_user_id) or not bloomverse_private.bv_owns_plant(p_plant_id,p_user_id) then
    raise exception using errcode='42501',message='Plant unavailable';
  end if;
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',j.kind,'text',j.body,
    'createdAt',floor(extract(epoch from j.created_at)*1000)::bigint) order by j.created_at,j.id)
    from bloomverse_private.bv_game_journal j where j.plant_id=p_plant_id and j.kind in ('note','leaf','bloom')),'[]'::jsonb);
end;
$$;

create function bloomverse_private.bv_game_merge_notes(p_user_id uuid,p_plant_id uuid,p_notes jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_note jsonb;
  v_kind text;
  v_text text;
  v_ms bigint;
  v_key text;
  v_count integer := 0;
begin
  if p_notes is null or pg_catalog.jsonb_typeof(p_notes)<>'array' or pg_catalog.jsonb_array_length(p_notes)>1000 then
    raise exception using errcode='22023',message='Invalid diary notes';
  end if;
  perform bloomverse_private.bv_game_owner_lock(p_user_id);
  if not bloomverse_private.bv_is_accepted(p_user_id) or not bloomverse_private.bv_owns_plant(p_plant_id,p_user_id) then
    raise exception using errcode='42501',message='Plant unavailable';
  end if;
  for v_note in select n.value from pg_catalog.jsonb_array_elements(p_notes) n loop
    v_kind := v_note->>'kind';
    if pg_catalog.jsonb_typeof(v_note)<>'object' or coalesce(v_kind,'') not in ('note','leaf','bloom')
      or coalesce(v_note->>'createdAt','') !~ '^[0-9]{1,13}$' then raise exception using errcode='22023',message='Invalid diary note'; end if;
    v_text := bloomverse_private.bv_text(v_note->>'text',240);
    v_ms := (v_note->>'createdAt')::bigint;
    v_key := 'restore:'||pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(v_kind,v_text,v_ms)::text,'UTF8')),'hex');
    if exists(select 1 from bloomverse_private.bv_game_journal j where j.plant_id=p_plant_id and j.kind=v_kind and j.body=v_text
      and floor(extract(epoch from j.created_at)*1000)::bigint=v_ms) then continue; end if;
    if (select count(*) from bloomverse_private.bv_game_journal j where j.plant_id=p_plant_id)>=1000 then raise exception using errcode='54000',message='Journal capacity reached'; end if;
    insert into bloomverse_private.bv_game_journal(plant_id,kind,body,created_at,source_key)
      values(p_plant_id,v_kind,v_text,pg_catalog.to_timestamp(v_ms/1000.0),v_key) on conflict do nothing;
    if found then v_count := v_count+1; end if;
  end loop;
  return v_count;
end;
$$;

create function bloomverse_private.bv_game_export(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with owned as (select p.id from public.bv_plants p where p.owner_id=p_user)
  select pg_catalog.jsonb_build_object(
    'profiles',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g)) from bloomverse_private.bv_game_profiles g join owned p on p.id=g.plant_id),'[]'::jsonb),
    'journal',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(j)-'source_key' order by j.created_at,j.id) from bloomverse_private.bv_game_journal j join owned p on p.id=j.plant_id),'[]'::jsonb),
    'vacations',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)) from bloomverse_private.bv_game_vacations v join owned p on p.id=v.plant_id),'[]'::jsonb),
    'careWindows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c)) from bloomverse_private.bv_game_completed_care c join owned p on p.id=c.plant_id),'[]'::jsonb),
    'xp',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)) from bloomverse_private.bv_game_xp x join owned p on p.id=x.plant_id),'[]'::jsonb),
    'achievements',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)) from bloomverse_private.bv_game_achievements a join owned p on p.id=a.plant_id),'[]'::jsonb),
    'coins',coalesce((select w.coins from bloomverse_private.bv_game_wallets w where w.owner_id=p_user),0),
    'inventory',coalesce((select pg_catalog.jsonb_agg(i.item_id order by i.item_id) from bloomverse_private.bv_game_inventory i where i.owner_id=p_user),'[]'::jsonb),
    'equipped',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e)) from bloomverse_private.bv_game_equipped e join owned p on p.id=e.plant_id),'[]'::jsonb),
    'hearts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(h)-'sender_owner_id') from bloomverse_private.bv_game_hearts h where h.sender_owner_id=p_user),'[]'::jsonb),
    'postcards',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c)-array['sender_owner_id','recipient_owner_id']) from bloomverse_private.bv_game_postcards c
      where (c.sender_owner_id=p_user or c.recipient_owner_id=p_user) and not bloomverse_private.bv_are_blocked(c.sender_owner_id,c.recipient_owner_id)),'[]'::jsonb),
    'competitionEntries',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e)-'owner_id') from bloomverse_private.bv_game_entries e where e.owner_id=p_user),'[]'::jsonb),
    'competitionVotes',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)-'voter_id') from bloomverse_private.bv_game_votes v where v.voter_id=p_user),'[]'::jsonb));
$$;

create or replace function public.bv_delete_my_data() returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  perform bloomverse_private.bv_lock_accounts(v_user,null);
  delete from public.bv_reports r where r.author_id=v_user;
  delete from public.bv_blocks b where b.blocker_id=v_user;
  delete from public.bv_plants p where p.owner_id=v_user;
  delete from bloomverse_private.bv_game_wallets w where w.owner_id=v_user;
  delete from bloomverse_private.bv_game_inventory i where i.owner_id=v_user;
  delete from bloomverse_private.bv_game_receipts r where r.owner_id=v_user;
  update bloomverse_private.bv_game_votes v set entry_id=null where v.voter_id=v_user;
  return true;
end;
$$;

create function bloomverse_private.bv_game_notifications(p_plant uuid,p_seen_at timestamptz,p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  with events as (
    select 'follow:'||f.from_plant_id as id,'follow'::text as kind,f.from_plant_id as sender,f.created_at
      from public.bv_follows f where f.to_plant_id=p_plant and f.created_at>=p_now-interval '720 hours'
    union all
    select 'comment:'||c.id,'comment',c.plant_id,c.created_at
      from public.bv_comments c join public.bv_posts p on p.id=c.post_id where p.plant_id=p_plant and c.created_at>=p_now-interval '720 hours'
    union all
    select 'message:'||m.id,'message',m.sender_plant_id,m.created_at
      from public.bv_messages m where m.recipient_plant_id=p_plant and m.created_at>=p_now-interval '720 hours'
  ), visible as (
    select e.*,p.name from events e join public.bv_plants p on p.id=e.sender
    where p.owner_id<>auth.uid() and bloomverse_private.bv_can_view_plant(p.id) order by e.created_at desc,e.id limit 40
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',v.id,'kind',v.kind,'fromPlantId',v.sender,
    'fromName',v.name,'createdAt',v.created_at,'isRead',coalesce(v.created_at<=p_seen_at,false)) order by v.created_at desc,v.id),'[]'::jsonb)
  from visible v;
$$;

create function bloomverse_private.bv_game_network(p_plant uuid) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'followers',(select count(*) from public.bv_follows f where f.to_plant_id=p_plant and bloomverse_private.bv_can_view_plant(f.from_plant_id)),
    'following',(select count(*) from public.bv_follows f where f.from_plant_id=p_plant and bloomverse_private.bv_can_view_plant(f.to_plant_id)),
    'mutualFriends',(select count(*) from public.bv_follows f join public.bv_follows b on b.from_plant_id=f.to_plant_id and b.to_plant_id=f.from_plant_id
      where f.from_plant_id=p_plant and bloomverse_private.bv_can_view_plant(f.to_plant_id)));
$$;

alter table public.bv_reports drop constraint bv_reports_target_type_check;
alter table public.bv_reports add constraint bv_reports_target_type_check check (target_type in ('plant','post','comment','message','contest_entry'));
create or replace function public.bv_report_content(p_target_type text, p_target_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_reason text := bloomverse_private.bv_text(p_reason, 500);
  v_visible boolean;
  v_id uuid;
begin
  if p_target_id is null or p_target_type is null or p_target_type not in ('plant','post','comment','message','contest_entry') then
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
    when 'contest_entry' then exists (select 1 from bloomverse_private.bv_game_entries e where e.id=p_target_id
      and bloomverse_private.bv_game_entry_is_eligible(e.id) and bloomverse_private.bv_can_view_plant(e.plant_id))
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

do $$
declare v_function record;
begin
  for v_function in select p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid) as args
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='bloomverse_private' and pg_catalog.left(p.proname::text,8)='bv_game_'
  loop
    execute pg_catalog.format('revoke all on function bloomverse_private.%I(%s) from public, anon, authenticated, service_role',v_function.proname,v_function.args);
  end loop;
end;
$$;

revoke all on function public.bv_game_snapshot(uuid),public.bv_game_public_profile(uuid),public.bv_game_leaderboard(),
  public.bv_game_action(text,uuid,uuid,jsonb),public.bv_game_contests() from public,anon,authenticated,service_role;
grant execute on function public.bv_game_snapshot(uuid),public.bv_game_public_profile(uuid),public.bv_game_leaderboard(),
  public.bv_game_action(text,uuid,uuid,jsonb),public.bv_game_contests() to authenticated;

revoke all on function public.bv_game_create_contest(text,text,text,timestamptz,timestamptz,timestamptz),
  public.bv_game_moderate_entry(uuid,text,text),public.bv_game_finalize_contest(uuid) from public,anon,authenticated,service_role;
grant execute on function public.bv_game_create_contest(text,text,text,timestamptz,timestamptz,timestamptz),
  public.bv_game_moderate_entry(uuid,text,text),public.bv_game_finalize_contest(uuid) to service_role;

notify pgrst,'reload schema';
commit;
