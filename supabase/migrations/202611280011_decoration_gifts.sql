begin;

alter table bloomverse_private.bv_game_profiles add column allow_gifts boolean not null default false;
alter table bloomverse_private.bv_game_catalog add column giftable boolean generated always as (
  slot in ('pot','room','badge') and ((price>0 and not package_only) or id='badge_friendship')
) stored;
insert into bloomverse_private.bv_game_catalog(id,slot,title,price,package_only)
  values('badge_friendship','badge','Friendship badge',0,true);

alter table bloomverse_private.bv_game_daily_budgets drop constraint bv_game_daily_budgets_kind_check;
alter table bloomverse_private.bv_game_daily_budgets add constraint bv_game_daily_budgets_kind_check
  check (kind in ('heart','postcard','options','care','journal','vacation','shop','contest','mail','decoration_gift'));
alter table bloomverse_private.bv_game_directed_budgets drop constraint bv_game_directed_budgets_kind_check;
alter table bloomverse_private.bv_game_directed_budgets add constraint bv_game_directed_budgets_kind_check
  check (kind in ('heart','postcard','decoration_gift'));

create table bloomverse_private.bv_game_decoration_gifts (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  sender_owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_owner_id uuid not null references auth.users(id) on delete cascade,
  from_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  to_plant_id uuid not null references public.bv_plants(id) on delete cascade,
  item_id text not null references bloomverse_private.bv_game_catalog(id),
  price_paid integer not null check (price_paid>=0),
  caption text not null check (pg_catalog.char_length(caption)<=120),
  opened_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  check (sender_owner_id<>recipient_owner_id and from_plant_id<>to_plant_id),
  check (opened_at is null or cancelled_at is null)
);
create unique index bv_game_gifts_one_pending_item_idx on bloomverse_private.bv_game_decoration_gifts(recipient_owner_id,item_id)
  where opened_at is null and cancelled_at is null;
create index bv_game_gifts_inbox_idx on bloomverse_private.bv_game_decoration_gifts(recipient_owner_id,to_plant_id,created_at desc,id);
create index bv_game_gifts_export_sender_idx on bloomverse_private.bv_game_decoration_gifts(sender_owner_id,created_at);
create index bv_game_gifts_from_plant_idx on bloomverse_private.bv_game_decoration_gifts(from_plant_id);
create index bv_game_gifts_to_plant_idx on bloomverse_private.bv_game_decoration_gifts(to_plant_id);
alter table bloomverse_private.bv_game_decoration_gifts enable row level security;
revoke all on table bloomverse_private.bv_game_decoration_gifts from public,anon,authenticated,service_role;

create function bloomverse_private.bv_game_gift_budget(p_sender uuid,p_recipient uuid,p_day date) returns void
language plpgsql set search_path = '' as $$
begin
  -- Persist the pair limit independently of gift rows and plant lifetimes.
  insert into bloomverse_private.bv_game_directed_budgets(owner_id,target_id,day,kind)
    values(p_sender,p_recipient,p_day,'decoration_gift') on conflict do nothing;
  if not found then raise exception using errcode='BVG04',message='Daily decoration gift limit reached'; end if;
  insert into bloomverse_private.bv_game_daily_budgets as d(owner_id,day,kind,used)
    values(p_sender,p_day,'decoration_gift',1)
    on conflict(owner_id,day,kind) do update set used=d.used+1 where d.used<3;
  if not found then raise exception using errcode='BVG04',message='Daily decoration gift limit reached'; end if;
  delete from bloomverse_private.bv_game_daily_budgets d where d.owner_id=p_sender and d.day<p_day-3;
  delete from bloomverse_private.bv_game_directed_budgets d where d.owner_id=p_sender and d.day<p_day-3;
end;
$$;

-- Preserve the existing gameplay dispatcher, including its transaction lock order.
alter function public.bv_game_action(text,uuid,uuid,jsonb) set schema bloomverse_private;
alter function bloomverse_private.bv_game_action(text,uuid,uuid,jsonb) rename to bv_game_action_base;
revoke all on function bloomverse_private.bv_game_action_base(text,uuid,uuid,jsonb) from public,anon,authenticated,service_role;

create function public.bv_game_action(p_action text,p_plant_id uuid,p_request_id uuid,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_peer uuid;
  v_target uuid;
  v_id uuid;
  v_now timestamptz;
  v_keys text[];
  v_fingerprint bytea;
  v_receipt bloomverse_private.bv_game_receipts%rowtype;
  v_item bloomverse_private.bv_game_catalog%rowtype;
  v_gift bloomverse_private.bv_game_decoration_gifts%rowtype;
  v_caption text;
  v_result jsonb := '{"ok":true}'::jsonb;
begin
  if p_action is null or p_action not in ('gift_send','gift_open','gift_preferences') then
    if p_action='buy' and bloomverse_private.bv_owns_plant(p_plant_id,v_user) then
      perform bloomverse_private.bv_lock_accounts(v_user,null);
      -- A recipient can open an accessible paid gift instead of spending again.
      if exists(select 1 from bloomverse_private.bv_game_decoration_gifts g
        where g.recipient_owner_id=v_user and g.opened_at is null and g.cancelled_at is null and g.item_id=p_payload->>'itemId'
          and not bloomverse_private.bv_are_blocked(v_user,g.sender_owner_id)) then
        raise exception using errcode='BVG06',message='This decoration is waiting in your inbox';
      end if;
    end if;
    return bloomverse_private.bv_game_action_base(p_action,p_plant_id,p_request_id,p_payload);
  end if;

  v_keys := case p_action when 'gift_send' then array['targetId','itemId','caption']
    when 'gift_open' then array['giftId'] else array['allowGifts'] end;
  if p_plant_id is null or p_request_id is null or pg_catalog.jsonb_typeof(p_payload) is distinct from 'object'
    or pg_catalog.octet_length(p_payload::text)>4096 or p_payload-v_keys<>'{}'::jsonb then
    raise exception using errcode='22023',message='Invalid gift action';
  end if;
  if not bloomverse_private.bv_owns_plant(p_plant_id,v_user) then raise exception using errcode='42501',message='Plant unavailable'; end if;

  if p_action='gift_send' then
    v_target:=bloomverse_private.bv_game_uuid(p_payload,'targetId');
    select p.owner_id into v_peer from public.bv_plants p where p.id=v_target;
    if v_peer is null or v_peer=v_user then raise exception using errcode='BVG07',message='Gift unavailable'; end if;
  elsif p_action='gift_open' then
    v_id:=bloomverse_private.bv_game_uuid(p_payload,'giftId');
    select g.sender_owner_id into v_peer from bloomverse_private.bv_game_decoration_gifts g
      where g.id=v_id and g.recipient_owner_id=v_user and g.to_plant_id=p_plant_id and g.cancelled_at is null;
    if not found then raise exception using errcode='BVG07',message='Gift unavailable'; end if;
  end if;

  perform bloomverse_private.bv_lock_accounts(v_user,v_peer);
  if not bloomverse_private.bv_owns_plant(p_plant_id,v_user) then raise exception using errcode='42501',message='Plant unavailable'; end if;
  if v_peer is not null and bloomverse_private.bv_are_blocked(v_user,v_peer) then
    raise exception using errcode='BVG07',message='Gift unavailable';
  end if;

  v_now:=pg_catalog.clock_timestamp();
  v_fingerprint:=pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(p_action,p_plant_id,p_payload)::text,'UTF8'));
  select * into v_receipt from bloomverse_private.bv_game_receipts r where r.owner_id=v_user and r.request_id=p_request_id;
  if found then
    if v_receipt.fingerprint<>v_fingerprint then raise exception using errcode='22023',message='Request identifier already used'; end if;
    if p_action='gift_send' and not exists(select 1 from bloomverse_private.bv_game_decoration_gifts g
      where g.id=(v_receipt.result->>'id')::uuid and g.sender_owner_id=v_user and g.from_plant_id=p_plant_id
        and g.to_plant_id=v_target and g.recipient_owner_id=v_peer and g.cancelled_at is null) then
      raise exception using errcode='BVG07',message='Gift unavailable';
    elsif p_action='gift_open' and not exists(select 1 from bloomverse_private.bv_game_decoration_gifts g
      where g.id=v_id and g.recipient_owner_id=v_user and g.to_plant_id=p_plant_id and g.sender_owner_id=v_peer
        and g.opened_at is not null and g.cancelled_at is null) then
      raise exception using errcode='BVG07',message='Gift unavailable';
    end if;
    return v_receipt.result;
  end if;

  delete from bloomverse_private.bv_game_receipts r where r.owner_id=v_user and r.created_at<v_now-interval '720 hours';
  if (select count(*) from bloomverse_private.bv_game_receipts r where r.owner_id=v_user)>=12000 then
    raise exception using errcode='54000',message='Game action history capacity reached';
  end if;

  if p_action='gift_preferences' then
    if pg_catalog.jsonb_typeof(p_payload->'allowGifts') is distinct from 'boolean' then
      raise exception using errcode='22023',message='Invalid gift preference';
    end if;
    perform bloomverse_private.bv_game_budget(v_user,'options',30);
    update bloomverse_private.bv_game_profiles p set allow_gifts=(p_payload->>'allowGifts')::boolean where p.plant_id=p_plant_id;
  elsif p_action='gift_send' then
    if not (
      bloomverse_private.bv_is_accepted(v_peer)
      and exists(select 1 from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
        where p.id=p_plant_id and p.owner_id=v_user and p.is_public and g.activated_at is not null)
      and exists(select 1 from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
        where p.id=v_target and p.owner_id=v_peer and p.is_public and g.activated_at is not null)
    ) then raise exception using errcode='BVG07',message='Gift unavailable'; end if;
    if not (
      exists(select 1 from public.bv_follows f where f.from_plant_id=p_plant_id and f.to_plant_id=v_target)
      and exists(select 1 from public.bv_follows f where f.from_plant_id=v_target and f.to_plant_id=p_plant_id)
    ) then raise exception using errcode='BVG01',message='Mutual follow required'; end if;
    if not exists(select 1 from bloomverse_private.bv_game_profiles p where p.plant_id=v_target and p.allow_gifts) then
      raise exception using errcode='BVG02',message='Recipient is not accepting gifts';
    end if;
    if pg_catalog.jsonb_typeof(p_payload->'itemId') is distinct from 'string'
      or (p_payload?'caption' and pg_catalog.jsonb_typeof(p_payload->'caption') is distinct from 'string') then
      raise exception using errcode='22023',message='Invalid gift item or caption';
    end if;
    select * into v_item from bloomverse_private.bv_game_catalog c where c.id=p_payload->>'itemId' and c.giftable;
    if not found then raise exception using errcode='22023',message='Item cannot be sent as a gift'; end if;
    v_caption:=bloomverse_private.bv_game_optional_text(p_payload->>'caption',120);
    -- A hidden reservation must not keep a different, accepted friend from gifting the item.
    update bloomverse_private.bv_game_decoration_gifts g set cancelled_at=v_now
      where g.recipient_owner_id=v_peer and g.item_id=v_item.id and g.opened_at is null and g.cancelled_at is null
        and bloomverse_private.bv_are_blocked(v_peer,g.sender_owner_id);
    if exists(select 1 from bloomverse_private.bv_game_inventory i where i.owner_id=v_peer and i.item_id=v_item.id)
      or exists(select 1 from bloomverse_private.bv_game_decoration_gifts g
        where g.recipient_owner_id=v_peer and g.item_id=v_item.id and g.opened_at is null and g.cancelled_at is null) then
      raise exception using errcode='BVG03',message='Recipient already owns this decoration or has a pending gift';
    end if;
    perform bloomverse_private.bv_game_gift_budget(v_user,v_peer,bloomverse_private.bv_game_day(v_now));
    if v_item.price>0 then
      update bloomverse_private.bv_game_wallets w set coins=w.coins-v_item.price where w.owner_id=v_user and w.coins>=v_item.price;
      if not found then raise exception using errcode='BVG05',message='Insufficient cosmetic coins'; end if;
    end if;
    insert into bloomverse_private.bv_game_decoration_gifts(sender_owner_id,recipient_owner_id,from_plant_id,to_plant_id,item_id,price_paid,caption,created_at)
      values(v_user,v_peer,p_plant_id,v_target,v_item.id,v_item.price,v_caption,v_now) returning id into v_id;
    v_result:=pg_catalog.jsonb_build_object('ok',true,'id',v_id);
  else
    select * into v_gift from bloomverse_private.bv_game_decoration_gifts g
      where g.id=v_id and g.recipient_owner_id=v_user and g.to_plant_id=p_plant_id and g.sender_owner_id=v_peer and g.cancelled_at is null;
    if not found then raise exception using errcode='BVG07',message='Gift unavailable'; end if;
    if v_gift.opened_at is null then
      perform bloomverse_private.bv_game_budget(v_user,'mail',120);
      insert into bloomverse_private.bv_game_inventory(owner_id,item_id) values(v_user,v_gift.item_id) on conflict do nothing;
      update bloomverse_private.bv_game_decoration_gifts g set opened_at=v_now where g.id=v_id;
    end if;
    v_result:=pg_catalog.jsonb_build_object('ok',true,'id',v_id);
  end if;
  insert into bloomverse_private.bv_game_receipts(owner_id,request_id,fingerprint,result) values(v_user,p_request_id,v_fingerprint,v_result);
  return v_result;
end;
$$;

revoke all on function bloomverse_private.bv_game_gift_budget(uuid,uuid,date),
  public.bv_game_action(text,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.bv_game_action(text,uuid,uuid,jsonb) to authenticated;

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
    'care',pg_catalog.jsonb_build_object('careDays',v_profile.care_days,'vacationUntil',bloomverse_private.bv_game_vacation_end(p_plant_id,v_now),'window',v_window),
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

create or replace function bloomverse_private.bv_game_network(p_plant uuid) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'followers',(select count(*) from public.bv_follows f where f.to_plant_id=p_plant and bloomverse_private.bv_can_view_plant(f.from_plant_id)),
    'following',(select count(*) from public.bv_follows f where f.from_plant_id=p_plant and bloomverse_private.bv_can_view_plant(f.to_plant_id)),
    'mutualFriends',(select count(*) from public.bv_follows f join public.bv_follows b on b.from_plant_id=f.to_plant_id and b.to_plant_id=f.from_plant_id
      where f.from_plant_id=p_plant and bloomverse_private.bv_can_view_plant(f.to_plant_id)),
    'mutualPlantIds',coalesce((select pg_catalog.jsonb_agg(p.id order by p.id)
      from public.bv_follows f
      join public.bv_follows b on b.from_plant_id=f.to_plant_id and b.to_plant_id=f.from_plant_id
      join public.bv_plants p on p.id=f.to_plant_id
      where f.from_plant_id=p_plant and p.owner_id=auth.uid()),'[]'::jsonb));
$$;

create or replace function bloomverse_private.bv_game_export(p_user uuid) returns jsonb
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
    'gifts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g)-array['sender_owner_id','recipient_owner_id'] order by g.created_at,g.id)
      from bloomverse_private.bv_game_decoration_gifts g where (g.sender_owner_id=p_user or g.recipient_owner_id=p_user)
        and not bloomverse_private.bv_are_blocked(g.sender_owner_id,g.recipient_owner_id)),'[]'::jsonb),
    'competitionEntries',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e)-'owner_id') from bloomverse_private.bv_game_entries e where e.owner_id=p_user),'[]'::jsonb),
    'competitionVotes',coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v)-'voter_id') from bloomverse_private.bv_game_votes v where v.voter_id=p_user),'[]'::jsonb));
$$;

notify pgrst, 'reload schema';
commit;


