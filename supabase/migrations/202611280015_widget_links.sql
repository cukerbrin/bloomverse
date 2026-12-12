begin;

-- The browser generates a 256-bit random code. Only SHA-256 digests are stored.
create table bloomverse_private.bv_widgets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  platform text not null check (platform in ('android','ios','windows')),
  issued_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz not null,
  code_digest text unique check (code_digest ~ '^[0-9a-f]{64}$'),
  token_digest text unique check (token_digest ~ '^[0-9a-f]{64}$'),
  check (case when revoked_at is not null then code_digest is null and token_digest is null
    when claimed_at is null then code_digest is not null and token_digest is null
    else code_digest is null and token_digest is not null end)
);
create index bv_widgets_owner on bloomverse_private.bv_widgets(owner_id,issued_at);
create index bv_widgets_plant on bloomverse_private.bv_widgets(plant_id);
alter table bloomverse_private.bv_widgets enable row level security;
revoke all on bloomverse_private.bv_widgets from public, anon, authenticated, service_role;

create function public.bv_widget_issue(p_plant uuid, p_platform text, p_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := bloomverse_private.bv_require_user();
  issued timestamptz;
  link bloomverse_private.bv_widgets;
begin
  if p_platform is null or p_platform not in ('android','ios','windows')
    or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='22023', message='Invalid widget request';
  end if;
  perform bloomverse_private.bv_lock_accounts(u,null);
  if not bloomverse_private.bv_owns_plant(p_plant,u) then
    raise exception using errcode='42501', message='Plant unavailable';
  end if;
  issued := clock_timestamp();
  -- Retain a bounded issuance history for throttling, even if immediately revoked.
  delete from bloomverse_private.bv_widgets where owner_id=u and issued_at < issued-interval '1 day'
    and (revoked_at is not null or expires_at <= issued);
  if (select count(*) from bloomverse_private.bv_widgets where owner_id=u and issued_at > issued-interval '1 day') >= 24 then
    raise exception using errcode='54000', message='Widget daily limit';
  end if;
  update bloomverse_private.bv_widgets set revoked_at=issued, code_digest=null
    where owner_id=u and plant_id=p_plant and platform=p_platform and claimed_at is null and revoked_at is null;
  if (select count(*) from bloomverse_private.bv_widgets where owner_id=u and revoked_at is null and expires_at>issued) >= 12 then
    raise exception using errcode='54000', message='Widget limit';
  end if;
  insert into bloomverse_private.bv_widgets(owner_id,plant_id,platform,issued_at,expires_at,code_digest)
    values(u,p_plant,p_platform,issued,issued+interval '5 minutes',p_digest) returning * into link;
  return jsonb_build_object('id',link.id,'expiresAt',link.expires_at);
end;
$$;

create function public.bv_widget_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'plantId',plant_id,'platform',platform,
    'issuedAt',issued_at,'claimedAt',claimed_at,'expiresAt',expires_at) order by issued_at desc),'[]'::jsonb)
  from bloomverse_private.bv_widgets where owner_id=bloomverse_private.bv_require_user()
    and revoked_at is null and expires_at > statement_timestamp();
$$;

create function public.bv_widget_revoke(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u uuid := bloomverse_private.bv_require_user();
begin
  update bloomverse_private.bv_widgets set revoked_at=clock_timestamp(), code_digest=null, token_digest=null
    where owner_id=u and id=p_id and revoked_at is null;
  return true;
end;
$$;

-- Only the gateway may redeem a code or read the restricted device view.
create function public.bv_widget_device(p_action text,p_digest text,p_new_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link bloomverse_private.bv_widgets;
  projection jsonb;
  t timestamptz;
begin
  if p_action is null or p_action not in ('claim','refresh','unlink') or p_digest is null
    or p_digest !~ '^[0-9a-f]{64}$' then return null; end if;
  if p_action='claim' then
    if p_new_digest is null or p_new_digest !~ '^[0-9a-f]{64}$' or p_new_digest=p_digest then return null; end if;
    select * into link from bloomverse_private.bv_widgets where code_digest=p_digest for update;
  else
    if p_new_digest is not null then return null; end if;
    select * into link from bloomverse_private.bv_widgets where token_digest=p_digest for update;
  end if;
  t := clock_timestamp();
  if link.id is null or link.revoked_at is not null or link.expires_at <= t then return null; end if;
  if p_action='unlink' then
    update bloomverse_private.bv_widgets set revoked_at=t,token_digest=null where id=link.id;
    return jsonb_build_object('ok',true);
  end if;
  select jsonb_build_object('version',1,'plantId',p.id,'avatar',p.avatar,'personality',g.personality)
    into projection from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
    where p.id=link.plant_id and p.owner_id=link.owner_id and bloomverse_private.bv_is_accepted(link.owner_id);
  if projection is null then return null; end if;
  if p_action='claim' then
    update bloomverse_private.bv_widgets set claimed_at=t,expires_at=t+interval '90 days',
      code_digest=null, token_digest=p_new_digest where id=link.id;
  end if;
  return projection;
end;
$$;

revoke all on function public.bv_widget_issue(uuid,text,text), public.bv_widget_list(), public.bv_widget_revoke(uuid),
  public.bv_widget_device(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.bv_widget_issue(uuid,text,text), public.bv_widget_list(), public.bv_widget_revoke(uuid) to authenticated;
grant execute on function public.bv_widget_device(text,text,text) to service_role;
notify pgrst, 'reload schema';
commit;
