begin;

create table bloomverse_private.bv_beta_invites (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at timestamptz not null,
  claim_nonce uuid unique,
  claimed_at timestamptz,
  completed_at timestamptz,
  completed_user_id uuid unique references auth.users(id) on delete set null,
  check ((claim_nonce is null) = (claimed_at is null)),
  check (completed_at is null or claim_nonce is not null),
  check (completed_user_id is null or completed_at is not null)
);

alter table bloomverse_private.bv_beta_invites enable row level security;
revoke all on table bloomverse_private.bv_beta_invites from public, anon, authenticated, service_role;

create function public.bv_issue_invite(p_token_hash text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_expires timestamptz := pg_catalog.clock_timestamp() + interval '168 hours';
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid invite identifier';
  end if;
  insert into bloomverse_private.bv_beta_invites(token_hash, expires_at) values (p_token_hash, v_expires);
  return v_expires;
end;
$$;

create function public.bv_claim_invite(p_token_hash text, p_nonce uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_nonce is null then return false; end if;
  update bloomverse_private.bv_beta_invites i set claim_nonce = p_nonce, claimed_at = v_now
    where i.token_hash = p_token_hash and i.expires_at > v_now and i.claim_nonce is null and i.completed_at is null;
  return found;
end;
$$;

create function public.bv_complete_invite(p_token_hash text, p_nonce uuid, p_user_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_invite bloomverse_private.bv_beta_invites%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_nonce is null or p_user_id is distinct from p_nonce then return false; end if;
  select * into v_invite from bloomverse_private.bv_beta_invites i
    where i.token_hash = p_token_hash and i.claim_nonce = p_nonce for update;
  if not found then return false; end if;
  if v_invite.completed_at is not null then return v_invite.completed_user_id is not distinct from p_user_id; end if;
  if not exists (
    select 1 from auth.users u where u.id = p_user_id and u.created_at >= v_invite.claimed_at
      and u.email is not null and u.email_confirmed_at is not null and u.role = 'authenticated'
      and u.deleted_at is null and not coalesce(u.is_anonymous, false)
      and (u.raw_app_meta_data ->> 'bloomverse_invite_claim') = p_nonce::text
  ) then return false; end if;

  insert into bloomverse_private.bv_beta_members(user_id, accepted_at) values (p_user_id, v_now)
    on conflict (user_id) do nothing;
  if not found then return false; end if;
  update bloomverse_private.bv_beta_invites set completed_at = v_now, completed_user_id = p_user_id where token_hash = p_token_hash;
  return true;
end;
$$;

create function public.bv_release_invite(p_token_hash text, p_nonce uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update bloomverse_private.bv_beta_invites i set claim_nonce = null, claimed_at = null
    where i.token_hash = p_token_hash and i.claim_nonce = p_nonce and i.completed_at is null
      and not exists (select 1 from auth.users u where u.id = p_nonce);
  return found;
end;
$$;

revoke all on function public.bv_issue_invite(text), public.bv_claim_invite(text, uuid),
  public.bv_complete_invite(text, uuid, uuid), public.bv_release_invite(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.bv_issue_invite(text), public.bv_claim_invite(text, uuid),
  public.bv_complete_invite(text, uuid, uuid), public.bv_release_invite(text, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
