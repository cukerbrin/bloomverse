begin;

alter table public.bv_posts add column has_poll boolean not null default false;

create table bloomverse_private.bv_polls (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  post_id uuid not null unique references public.bv_posts(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 160),
  created_at timestamptz not null default statement_timestamp(),
  closes_at timestamptz not null,
  request_id uuid not null,
  request_payload jsonb not null,
  unique(owner_id, request_id)
);
create table bloomverse_private.bv_poll_options (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  poll_id uuid not null references bloomverse_private.bv_polls(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  position integer not null check (position between 1 and 4),
  unique(poll_id, position), unique(poll_id, id)
);
create table bloomverse_private.bv_poll_votes (
  poll_id uuid not null references bloomverse_private.bv_polls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_id uuid not null,
  request_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  primary key(poll_id,user_id), unique(user_id,request_id),
  foreign key(poll_id,option_id) references bloomverse_private.bv_poll_options(poll_id,id) on delete cascade
);
create index bv_polls_owner_time on bloomverse_private.bv_polls(owner_id,created_at);
create index bv_poll_votes_user on bloomverse_private.bv_poll_votes(user_id,created_at);
alter table bloomverse_private.bv_polls enable row level security;
alter table bloomverse_private.bv_poll_options enable row level security;
alter table bloomverse_private.bv_poll_votes enable row level security;
revoke all on bloomverse_private.bv_polls,bloomverse_private.bv_poll_options,bloomverse_private.bv_poll_votes from public,anon,authenticated,service_role;

create function public.bv_create_poll(p_plant_id uuid,p_question text,p_options text[],p_duration text,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_payload jsonb := jsonb_build_object('plant',p_plant_id,'question',p_question,'options',p_options,'duration',p_duration);
  v_existing bloomverse_private.bv_polls;
  v_post uuid; v_poll uuid; v_option text; v_n integer := 0; v_duration interval;
begin
  if p_request_id is null or p_question is null or char_length(btrim(p_question)) not between 1 and 160
    or p_options is null or array_ndims(p_options) <> 1 or cardinality(p_options) not between 2 and 4 then
    raise exception using errcode='22023',message='Invalid poll';
  end if;
  v_duration := case p_duration when '24h' then interval '1 day' when '3d' then interval '3 days' when '7d' then interval '7 days' end;
  if v_duration is null then raise exception using errcode='22023',message='Invalid duration'; end if;
  foreach v_option in array p_options loop
    if v_option is null or char_length(btrim(v_option)) not between 1 and 80 then
      raise exception using errcode='22023',message='Invalid option';
    end if;
  end loop;
  if (select count(distinct lower(btrim(o))) from unnest(p_options) o) <> cardinality(p_options) then
    raise exception using errcode='22023',message='Options must differ';
  end if;
  perform bloomverse_private.bv_lock_accounts(v_user,null);
  select * into v_existing from bloomverse_private.bv_polls where owner_id=v_user and request_id=p_request_id;
  if found then
    if v_existing.request_payload <> v_payload then raise exception using errcode='22023',message='Request conflict'; end if;
    return v_existing.post_id;
  end if;
  if (select count(*) from bloomverse_private.bv_polls where owner_id=v_user and created_at >= statement_timestamp()-interval '1 day') >= 3 then
    raise exception using errcode='54000',message='Poll limit';
  end if;
  v_post := public.bv_publish_post(p_plant_id,btrim(p_question));
  insert into bloomverse_private.bv_polls(post_id,owner_id,question,closes_at,request_id,request_payload)
    values(v_post,v_user,btrim(p_question),statement_timestamp()+v_duration,p_request_id,v_payload) returning id into v_poll;
  foreach v_option in array p_options loop
    v_n := v_n+1;
    insert into bloomverse_private.bv_poll_options(poll_id,label,position) values(v_poll,btrim(v_option),v_n);
  end loop;
  update public.bv_posts set has_poll=true where id=v_post;
  return v_post;
end; $$;

create function public.bv_poll_for_post(p_post_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_user uuid := bloomverse_private.bv_require_user(); v_poll bloomverse_private.bv_polls;
  v_voted boolean; v_closed boolean; v_results boolean;
begin
  if not bloomverse_private.bv_can_view_post(p_post_id) then return null; end if;
  select * into v_poll from bloomverse_private.bv_polls where post_id=p_post_id;
  if not found then return null; end if;
  v_voted := exists(select 1 from bloomverse_private.bv_poll_votes where poll_id=v_poll.id and user_id=v_user);
  v_closed := statement_timestamp() >= v_poll.closes_at;
  v_results := v_voted or v_closed;
  return jsonb_build_object('id',v_poll.id,'question',v_poll.question,'closes_at',v_poll.closes_at,
    'closed',v_closed,'has_voted',v_voted,'can_vote',not v_closed and not v_voted and v_user<>v_poll.owner_id,
    'total_votes',case when v_results then (select count(*) from bloomverse_private.bv_poll_votes where poll_id=v_poll.id) end,
    'options',(select jsonb_agg(jsonb_build_object('id',o.id,'text',o.label,'votes',case when v_results then
      (select count(*) from bloomverse_private.bv_poll_votes v where v.poll_id=v_poll.id and v.option_id=o.id) end) order by o.position)
      from bloomverse_private.bv_poll_options o where o.poll_id=v_poll.id));
end; $$;

create function public.bv_vote_poll(p_poll_id uuid,p_option_id uuid,p_request_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare v_user uuid := bloomverse_private.bv_require_user(); v_poll bloomverse_private.bv_polls; v_vote bloomverse_private.bv_poll_votes;
begin
  if p_request_id is null then raise exception using errcode='22023',message='Request required'; end if;
  select * into v_poll from bloomverse_private.bv_polls where id=p_poll_id;
  if not found then raise exception using errcode='42501',message='Poll unavailable'; end if;
  perform bloomverse_private.bv_lock_accounts(v_user,v_poll.owner_id);
  if not bloomverse_private.bv_can_view_post(v_poll.post_id) or v_user=v_poll.owner_id then
    raise exception using errcode='42501',message='Poll unavailable';
  end if;
  select * into v_vote from bloomverse_private.bv_poll_votes where user_id=v_user and request_id=p_request_id;
  if found then
    if v_vote.poll_id<>p_poll_id or v_vote.option_id<>p_option_id then raise exception using errcode='22023',message='Request conflict'; end if;
    return true;
  end if;
  if statement_timestamp()>=v_poll.closes_at or exists(select 1 from bloomverse_private.bv_poll_votes where poll_id=p_poll_id and user_id=v_user) then
    raise exception using errcode='22023',message='Voting closed or already voted';
  end if;
  if not exists(select 1 from bloomverse_private.bv_poll_options where poll_id=p_poll_id and id=p_option_id) then
    raise exception using errcode='22023',message='Invalid option';
  end if;
  if (select count(*) from bloomverse_private.bv_poll_votes where user_id=v_user and created_at>=statement_timestamp()-interval '1 day') >= 100 then
    raise exception using errcode='54000',message='Vote limit';
  end if;
  insert into bloomverse_private.bv_poll_votes(poll_id,user_id,option_id,request_id) values(p_poll_id,v_user,p_option_id,p_request_id);
  return true;
end; $$;

create function public.bv_poll_export() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  return jsonb_build_object('polls',coalesce((select jsonb_agg(jsonb_build_object('post_id',p.post_id,'question',p.question,'closes_at',p.closes_at,
    'options',(select jsonb_agg(jsonb_build_object('id',o.id,'text',o.label) order by o.position) from bloomverse_private.bv_poll_options o where o.poll_id=p.id)))
    from bloomverse_private.bv_polls p where p.owner_id=v_user),'[]'::jsonb),
    'votes',coalesce((select jsonb_agg(jsonb_build_object('poll_id',v.poll_id,'option_id',v.option_id,'created_at',v.created_at))
    from bloomverse_private.bv_poll_votes v where v.user_id=v_user),'[]'::jsonb));
end; $$;

revoke all on function public.bv_create_poll(uuid,text,text[],text,uuid),public.bv_poll_for_post(uuid),public.bv_vote_poll(uuid,uuid,uuid),public.bv_poll_export() from public,anon,authenticated,service_role;
grant execute on function public.bv_create_poll(uuid,text,text[],text,uuid),public.bv_poll_for_post(uuid),public.bv_vote_poll(uuid,uuid,uuid),public.bv_poll_export() to authenticated;
notify pgrst,'reload schema';
commit;
