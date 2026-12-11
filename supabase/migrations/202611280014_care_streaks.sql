begin;

insert into bloomverse_private.bv_game_medals(id,title,description) values
  ('care_streak_3','Steady Sprout','Complete 3 consecutive planned soil checks.'),
  ('care_streak_7','Rooted Routine','Complete 7 consecutive planned soil checks.'),
  ('care_streak_14','Flourishing Care','Complete 14 consecutive planned soil checks.');

create function bloomverse_private.bv_game_care_milestones() returns table(threshold integer,medal_id text)
language sql immutable set search_path = '' as $$
  values (3,'care_streak_3'::text),(7,'care_streak_7'::text),(14,'care_streak_14'::text);
$$;

create function bloomverse_private.bv_game_care_streak_counts(p_plant_id uuid,p_at timestamptz)
returns table(current_length integer,best_length integer)
language sql stable set search_path = '' as $$
  -- The first completion is the earliest point that can contribute to any run.
  with origin as (
    select min(c.window_start) as first_start
    from bloomverse_private.bv_game_completed_care c
    where c.plant_id=p_plant_id and c.completed_at<=p_at
  ), epochs as (
    select s.starts_at,s.days,lead(s.starts_at) over(order by s.starts_at) as next_epoch
    from bloomverse_private.bv_game_schedules s where s.plant_id=p_plant_id
  ), slots as (
    select e.days,e.next_epoch,e.starts_at+interval '24 hours'*(e.days*slot.n)::double precision as starts_at
    from epochs e cross join origin o
    cross join lateral pg_catalog.generate_series(
      greatest(0,pg_catalog.ceil(extract(epoch from o.first_start-e.starts_at)/(e.days*86400))::bigint),
      pg_catalog.floor(extract(epoch from least(p_at,e.next_epoch)-e.starts_at)/(e.days*86400))::bigint
    ) slot(n)
    where o.first_start is not null and e.starts_at<=p_at and (e.next_epoch is null or e.next_epoch>o.first_start)
  ), windows as (
    select s.starts_at,least(s.next_epoch,s.starts_at+interval '24 hours'*least(s.days,2)) as ends_at
    from slots s where s.next_epoch is null or s.starts_at<s.next_epoch
  ), resolved as (
    select w.starts_at,c.window_start is not null as completed
    from windows w left join bloomverse_private.bv_game_completed_care c
      on c.plant_id=p_plant_id and c.window_start=w.starts_at and c.completed_at<=p_at
    where c.window_start is not null or (
      w.ends_at<=p_at and not exists(select 1 from bloomverse_private.bv_game_vacations v
        where v.plant_id=p_plant_id and v.starts_at<w.ends_at and v.ends_at>w.starts_at)
    )
  ), segments as (
    select r.completed,count(*) filter(where not r.completed) over(order by r.starts_at) as segment
    from resolved r
  ), runs as (
    select s.segment,count(*) filter(where s.completed) as length from segments s group by s.segment
  )
  select coalesce((select r.length from runs r order by r.segment desc limit 1),0)::integer,
    coalesce((select max(r.length) from runs r),0)::integer;
$$;

create function bloomverse_private.bv_game_care_streak_json(p_plant_id uuid,p_at timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'current',s.current_length,'best',s.best_length,
    'paused',exists(select 1 from bloomverse_private.bv_game_profiles g where g.plant_id=p_plant_id and g.activated_at<=p_at)
      and bloomverse_private.bv_game_vacation_end(p_plant_id,p_at) is not null,
    'nextMilestone',min(m.threshold) filter(where a.medal_id is null),
    'earnedMilestones',coalesce(pg_catalog.jsonb_agg(m.threshold order by m.threshold)
      filter(where a.medal_id is not null),'[]'::jsonb))
  from bloomverse_private.bv_game_care_streak_counts(p_plant_id,p_at) s
  cross join bloomverse_private.bv_game_care_milestones() m
  left join bloomverse_private.bv_game_achievements a on a.plant_id=p_plant_id and a.medal_id=m.medal_id
  group by s.current_length,s.best_length;
$$;

create function bloomverse_private.bv_game_award_care_streak() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from bloomverse_private.bv_game_achievements a
    where a.plant_id=new.plant_id and a.medal_id='care_streak_14') then
    insert into bloomverse_private.bv_game_achievements(plant_id,medal_id)
    select new.plant_id,m.medal_id from bloomverse_private.bv_game_care_milestones() m
    cross join bloomverse_private.bv_game_care_streak_counts(new.plant_id,pg_catalog.clock_timestamp()) s
    where m.threshold<=s.best_length on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger bv_game_care_streak_awards after insert on bloomverse_private.bv_game_completed_care
  for each row execute function bloomverse_private.bv_game_award_care_streak();

-- Grant the new cosmetic medals to existing qualifying runs without changing XP or wallets.
insert into bloomverse_private.bv_game_achievements(plant_id,medal_id)
select p.plant_id,m.medal_id
from (select distinct c.plant_id from bloomverse_private.bv_game_completed_care c) p
cross join lateral bloomverse_private.bv_game_care_streak_counts(p.plant_id,pg_catalog.statement_timestamp()) s
join bloomverse_private.bv_game_care_milestones() m on m.threshold<=s.best_length
on conflict do nothing;

revoke all on function bloomverse_private.bv_game_care_milestones(),
  bloomverse_private.bv_game_care_streak_counts(uuid,timestamptz),bloomverse_private.bv_game_care_streak_json(uuid,timestamptz),
  bloomverse_private.bv_game_award_care_streak() from public,anon,authenticated,service_role;

create or replace function public.bv_game_snapshot(p_plant_id uuid) returns jsonb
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
    'care',pg_catalog.jsonb_build_object('careDays',v_profile.care_days,'vacationUntil',bloomverse_private.bv_game_vacation_end(p_plant_id,v_now),'window',v_window,
      'streak',bloomverse_private.bv_game_care_streak_json(p_plant_id,v_now)),
    'journal',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',j.id,'kind',j.kind,'body',j.body,
      'outcome',j.outcome,'createdAt',j.created_at,'xp',j.xp) order by j.created_at desc,j.id) from bloomverse_private.bv_game_journal j where j.plant_id = p_plant_id),'[]'::jsonb),
    'wallet',pg_catalog.jsonb_build_object('coins',v_coins,'equipped',bloomverse_private.bv_game_equipped_json(p_plant_id),
      'owned',(select pg_catalog.jsonb_agg(c.id order by c.id) from bloomverse_private.bv_game_catalog c where (c.price = 0 and not c.package_only)
        or exists (select 1 from bloomverse_private.bv_game_inventory i where i.owner_id = v_user and i.item_id = c.id)),
      'catalog',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.id,'slot',c.slot,'title',c.title,'price',c.price,'packageOnly',c.package_only,'giftable',c.giftable)
        order by c.slot,c.price,c.id) from bloomverse_private.bv_game_catalog c),
      'packageOpened',exists(select 1 from bloomverse_private.bv_game_package_claims p where p.owner_id=v_user),
      'allowPostcards',v_profile.allow_postcards,'allowGifts',v_profile.allow_gifts,'heartsRemaining',5-coalesce((select d.used from bloomverse_private.bv_game_daily_budgets d
        where d.owner_id=v_user and d.kind='heart' and d.day=bloomverse_private.bv_game_day(v_now)),0)),
    'achievements',bloomverse_private.bv_game_achievements_json(p_plant_id,true),
    'notifications',bloomverse_private.bv_game_notifications(p_plant_id,v_profile.notifications_seen_at,v_now),
    'gifts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',g.id,'itemId',g.item_id,'caption',g.caption,
      'fromPlantId',g.from_plant_id,'fromName',case when bloomverse_private.bv_can_view_plant(p.id) then p.name else 'Закрытый профиль' end,
      'openedAt',g.opened_at,'createdAt',g.created_at) order by (g.opened_at is not null),g.created_at desc,g.id)
      from (select d.* from bloomverse_private.bv_game_decoration_gifts d
        where d.recipient_owner_id=v_user and d.to_plant_id=p_plant_id and d.cancelled_at is null
          and not bloomverse_private.bv_are_blocked(v_user,d.sender_owner_id)
        order by (d.opened_at is not null),d.created_at desc,d.id limit 100) g
      join public.bv_plants p on p.id=g.from_plant_id),'[]'::jsonb),
    'mail',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',m.id,'template',m.template,'caption',m.caption,
      'fromPlantId',m.from_plant_id,'fromName',case when bloomverse_private.bv_can_view_plant(p.id) then p.name else 'Закрытый профиль' end,
      'readAt',m.read_at,'createdAt',m.created_at) order by m.created_at desc,m.id)
      from (select pc.* from bloomverse_private.bv_game_postcards pc where pc.to_plant_id=p_plant_id and pc.recipient_owner_id=v_user
        and v_profile.allow_postcards and not bloomverse_private.bv_are_blocked(v_user,pc.sender_owner_id) order by pc.created_at desc,pc.id limit 100) m
      join public.bv_plants p on p.id=m.from_plant_id),'[]'::jsonb)
  );
end;
$$;

create or replace function bloomverse_private.bv_game_export(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with owned as (select p.id from public.bv_plants p where p.owner_id=p_user)
  select pg_catalog.jsonb_build_object(
    'profiles',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g)) from bloomverse_private.bv_game_profiles g join owned p on p.id=g.plant_id),'[]'::jsonb),
    'journal',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(j)-'source_key' order by j.created_at,j.id) from bloomverse_private.bv_game_journal j join owned p on p.id=j.plant_id),'[]'::jsonb),
    'vacations',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)) from bloomverse_private.bv_game_vacations v join owned p on p.id=v.plant_id),'[]'::jsonb),
    'careStreaks',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('plantId',p.id)
      || bloomverse_private.bv_game_care_streak_json(p.id,pg_catalog.statement_timestamp()) order by p.id) from owned p),'[]'::jsonb),
    'careWindows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c)) from bloomverse_private.bv_game_completed_care c join owned p on p.id=c.plant_id),'[]'::jsonb),
    'xp',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)) from bloomverse_private.bv_game_xp x join owned p on p.id=x.plant_id),'[]'::jsonb),
    'achievements',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a)) from bloomverse_private.bv_game_achievements a join owned p on p.id=a.plant_id),'[]'::jsonb),
    'coins',coalesce((select w.coins from bloomverse_private.bv_game_wallets w where w.owner_id=p_user),0),
    'inventory',coalesce((select pg_catalog.jsonb_agg(i.item_id order by i.item_id) from bloomverse_private.bv_game_inventory i where i.owner_id=p_user),'[]'::jsonb),
    'equipped',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e)) from bloomverse_private.bv_game_equipped e join owned p on p.id=e.plant_id),'[]'::jsonb),
    'hearts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(h)-'sender_owner_id') from bloomverse_private.bv_game_hearts h where h.sender_owner_id=p_user),'[]'::jsonb),
    'postcards',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c)-array['sender_owner_id','recipient_owner_id']) from bloomverse_private.bv_game_postcards c
      where (c.sender_owner_id=p_user or c.recipient_owner_id=p_user) and not bloomverse_private.bv_are_blocked(c.sender_owner_id,c.recipient_owner_id)),'[]'::jsonb),
    'gifts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g)-array['sender_owner_id','recipient_owner_id'] order by g.created_at,g.id)
      from bloomverse_private.bv_game_decoration_gifts g where (g.sender_owner_id=p_user or g.recipient_owner_id=p_user)
        and not bloomverse_private.bv_are_blocked(g.sender_owner_id,g.recipient_owner_id)),'[]'::jsonb),
    'competitionEntries',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e)-'owner_id') from bloomverse_private.bv_game_entries e where e.owner_id=p_user),'[]'::jsonb),
    'competitionVotes',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)-'voter_id') from bloomverse_private.bv_game_votes v where v.voter_id=p_user),'[]'::jsonb));
$$;

notify pgrst, 'reload schema';
commit;
