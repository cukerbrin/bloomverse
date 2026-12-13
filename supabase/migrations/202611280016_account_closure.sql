begin;

-- Only a cursor is part of the recoverable database. The deletion decisions live
-- outside its backups. A restored transaction either includes both effects and
-- the cursor, or neither, so replay cannot clear a garden rebuilt later.
create table bloomverse_private.bv_privacy_checkpoint (
  singleton boolean primary key default true check (singleton),
  position bigint not null check (position >= 0),
  digest text not null check (digest ~ '^[0-9a-f]{64}$')
);
alter table bloomverse_private.bv_privacy_checkpoint enable row level security;
revoke all on bloomverse_private.bv_privacy_checkpoint from public, anon, authenticated, service_role;

create function public.bv_privacy_head(p_genesis text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  -- Refuse a stack whose function owner cannot complete hard deletion.
  if not has_table_privilege(current_user,'auth.users','DELETE')
    or not has_table_privilege(current_user,'auth.users','SELECT')
    or exists (
      select 1 from unnest(array['auth.refresh_tokens','auth.flow_state','auth.audit_log_entries']) as t(name)
      where to_regclass(name) is not null and (
        not has_table_privilege(current_user,to_regclass(name),'SELECT') or
        not has_table_privilege(current_user,to_regclass(name),'DELETE'))
    ) then raise exception 'Auth cleanup privileges missing'; end if;
  if p_genesis is not null then
    insert into bloomverse_private.bv_privacy_checkpoint(position,digest)
      values (0,p_genesis) on conflict do nothing;
  end if;
  return coalesce((select jsonb_build_object('position',position,'digest',digest)
    from bloomverse_private.bv_privacy_checkpoint),'{}'::jsonb);
end;
$$;

create function bloomverse_private.bv_hash_uuid(p_id uuid)
returns text language sql immutable strict set search_path='' as $$
  select encode(sha256(convert_to(p_id::text,'UTF8')),'hex');
$$;

-- The gateway resolves the subject through GoTrue, never from a browser ID.
create function public.bv_privacy_plan(p_user uuid,p_kind text,p_target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  invitation text;
  plant uuid;
begin
  if p_kind is null or p_user is null or not bloomverse_private.bv_is_accepted(p_user) then return null; end if;
  if p_kind in ('close','clear') then
    if p_target is not null then return null; end if;
    if p_kind='close' then
      select token_hash into invitation from bloomverse_private.bv_beta_invites
        where completed_user_id=p_user;
    end if;
  elsif p_kind='widget' then
    select plant_id into plant from bloomverse_private.bv_widgets where id=p_target and owner_id=p_user;
  elsif p_kind='photo' then
    select plant_id into plant from bloomverse_private.bv_photos where id=p_target;
  elsif p_kind='post' then
    select plant_id into plant from public.bv_posts where id=p_target;
  elsif p_kind='comment' then
    select plant_id into plant from public.bv_comments where id=p_target;
  elsif p_kind='message' then
    select sender_plant_id into plant from public.bv_messages where id=p_target;
  else return null;
  end if;
  if p_kind not in ('close','clear') and
    (plant is null or not bloomverse_private.bv_owns_plant(plant,p_user)) then return null; end if;
  return jsonb_build_object('subject',bloomverse_private.bv_hash_uuid(p_user),
    'target',bloomverse_private.bv_hash_uuid(p_target),'invite',invitation,'kind',p_kind);
end;
$$;

-- Preserve exactly the existing garden-only reset, including anti-abuse limits.
create function bloomverse_private.bv_clear_garden(v_user uuid)
returns void language plpgsql set search_path='' as $$
begin
  delete from public.bv_reports r where r.author_id=v_user;
  delete from public.bv_blocks b where b.blocker_id=v_user;
  delete from bloomverse_private.bv_push_subscriptions s where s.owner_id=v_user;
  delete from public.bv_plants p where p.owner_id=v_user;
  delete from bloomverse_private.bv_game_wallets w where w.owner_id=v_user;
  delete from bloomverse_private.bv_game_inventory i where i.owner_id=v_user;
  delete from bloomverse_private.bv_game_receipts r where r.owner_id=v_user;
  update bloomverse_private.bv_game_votes v set entry_id=null where v.voter_id=v_user;
end;
$$;

create or replace function public.bv_delete_my_data() returns boolean
language plpgsql security definer set search_path='' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  perform bloomverse_private.bv_lock_accounts(v_user,null);
  perform bloomverse_private.bv_clear_garden(v_user);
  return true;
end;
$$;

-- Self-hosted GoTrue and the game share one database. Do not split a hard
-- deletion into an application commit and a best-effort Auth HTTP request.
create function bloomverse_private.bv_erase_identity(u uuid)
returns void language plpgsql set search_path='' as $$
begin
  delete from bloomverse_private.bv_game_directed_budgets
    where (kind='heart' and target_id in (select id from public.bv_plants where owner_id=u))
       or (kind in ('postcard','decoration_gift') and target_id=u);
  delete from bloomverse_private.bv_beta_invites where completed_user_id=u or claim_nonce=u;
  -- Some Auth revisions do not cascade these historical rows. Support
  -- migrations on both the real stack and the lightweight SQL test fixture.
  if to_regclass('auth.refresh_tokens') is not null then
    delete from auth.refresh_tokens where user_id::text=u::text;
  end if;
  if to_regclass('auth.flow_state') is not null then
    delete from auth.flow_state where user_id=u;
  end if;
  if to_regclass('auth.audit_log_entries') is not null then
    delete from auth.audit_log_entries where payload->>'actor_id'=u::text
      or payload->'traits'->>'user_id'=u::text;
  end if;
  delete from auth.users where id=u;
  if not found or exists(select 1 from public.bv_plants where owner_id=u)
    or exists(select 1 from bloomverse_private.bv_beta_members where user_id=u) then
    raise exception 'Account removal incomplete';
  end if;
end;
$$;

create function public.bv_privacy_apply(p_position bigint,p_previous text,p_digest text,p_event jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  head bloomverse_private.bv_privacy_checkpoint;
  u uuid;
  kind text:=p_event->>'kind';
  target text:=p_event->>'target';
  subject text:=p_event->>'subject';
begin
  select * into strict head from bloomverse_private.bv_privacy_checkpoint for update;
  if head.position=p_position and head.digest=p_digest then return true; end if;
  if p_position is distinct from head.position+1 or head.digest is distinct from p_previous
    or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or subject is null or subject !~ '^[0-9a-f]{64}$'
    or kind is null or kind not in ('clear','close','post','comment','message','photo','widget')
    or (kind not in ('clear','close') and (target is null or target !~ '^[0-9a-f]{64}$')) then
    raise exception 'Invalid privacy cursor';
  end if;

  -- Even an older snapshot from BEFORE registration may contain the unused invite.
  if kind='close' then
    delete from bloomverse_private.bv_beta_invites where token_hash=p_event->>'invite';
  end if;
  select id into u from auth.users where bloomverse_private.bv_hash_uuid(id)=subject;
  if u is not null then
    perform pg_advisory_xact_lock(hashtextextended(u::text,490031));
    if kind='close' then
      perform bloomverse_private.bv_erase_identity(u);
    elsif kind='clear' then
      perform bloomverse_private.bv_clear_garden(u);
    elsif kind='post' then
      delete from public.bv_posts where bloomverse_private.bv_hash_uuid(id)=target
        and bloomverse_private.bv_owns_plant(plant_id,u);
    elsif kind='comment' then
      delete from public.bv_comments where bloomverse_private.bv_hash_uuid(id)=target
        and bloomverse_private.bv_owns_plant(plant_id,u);
    elsif kind='message' then
      delete from public.bv_messages where bloomverse_private.bv_hash_uuid(id)=target
        and bloomverse_private.bv_owns_plant(sender_plant_id,u);
    elsif kind='photo' then
      delete from bloomverse_private.bv_photos where bloomverse_private.bv_hash_uuid(id)=target
        and bloomverse_private.bv_owns_plant(plant_id,u);
    elsif kind='widget' then
      update bloomverse_private.bv_widgets set revoked_at=clock_timestamp(),code_digest=null,token_digest=null
        where owner_id=u and bloomverse_private.bv_hash_uuid(id)=target and revoked_at is null;
    end if;
  end if;
  update bloomverse_private.bv_privacy_checkpoint set position=p_position,digest=p_digest;
  return true;
end;
$$;

-- A recovered copy must not send old push jobs or re-enable previously
-- revoked device credentials or unreviewed visibility grants.
create function public.bv_privacy_quarantine() returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update bloomverse_private.bv_widgets set revoked_at=clock_timestamp(),code_digest=null,token_digest=null
    where revoked_at is null;
  delete from bloomverse_private.bv_push_subscriptions;
  update bloomverse_private.bv_photos set approved_at=null,requested_at=null
    where requested_at is not null or approved_at is not null;
  update public.bv_plants set is_public=false where is_public;
  return true;
end;
$$;

revoke all on function bloomverse_private.bv_hash_uuid(uuid),bloomverse_private.bv_clear_garden(uuid),
  bloomverse_private.bv_erase_identity(uuid),public.bv_privacy_head(text),public.bv_privacy_quarantine(),
  public.bv_privacy_plan(uuid,text,uuid),public.bv_privacy_apply(bigint,text,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.bv_privacy_head(text),public.bv_privacy_quarantine(),
  public.bv_privacy_plan(uuid,text,uuid),public.bv_privacy_apply(bigint,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
