-- Expand the set of species and avatars without changing existing plant rows.
begin;

alter table public.bv_plants
  drop constraint bv_plants_species_check,
  drop constraint bv_plants_avatar_check,
  add constraint bv_plants_species_check check (species in (
    'Фикус','Орхидея','Кактус','Монстера','Сансевиерия','Эпипремнум',
    'Замиокулькас','Спатифиллум','Алоэ','Хлорофитум','Герань','Другое'
  )),
  add constraint bv_plants_avatar_check check (avatar in (
    'fred','bella','spike','monti','sana','ivy','zizi','lily','arlo','curly','gera'
  ));

alter table bloomverse_private.bv_game_contests
  drop constraint bv_game_contests_species_check,
  add constraint bv_game_contests_species_check check (species in (
    'Фикус','Орхидея','Кактус','Монстера','Сансевиерия','Эпипремнум',
    'Замиокулькас','Спатифиллум','Алоэ','Хлорофитум','Герань','Другое'
  ));

create or replace function public.bv_create_plant(p_name text, p_species text, p_avatar text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_name text := bloomverse_private.bv_text(p_name, 28);
  v_id uuid;
begin
  if p_species is null or p_species not in ('Фикус','Орхидея','Кактус','Монстера','Сансевиерия','Эпипремнум',
    'Замиокулькас','Спатифиллум','Алоэ','Хлорофитум','Герань','Другое')
    or p_avatar is null or p_avatar not in ('fred','bella','spike','monti','sana','ivy','zizi','lily','arlo','curly','gera') then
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

create or replace function public.bv_game_create_contest(p_title text,p_rules text,p_species text,p_submission_starts_at timestamptz,
  p_submission_ends_at timestamptz,p_vote_ends_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_submission_starts_at is null or p_submission_ends_at is null or p_vote_ends_at is null
    or p_submission_starts_at>=p_submission_ends_at or p_submission_ends_at>=p_vote_ends_at
    or p_vote_ends_at>p_submission_starts_at+interval '720 hours' or p_vote_ends_at<=pg_catalog.clock_timestamp()
    or (p_species is not null and p_species not in ('Фикус','Орхидея','Кактус','Монстера','Сансевиерия','Эпипремнум',
    'Замиокулькас','Спатифиллум','Алоэ','Хлорофитум','Герань','Другое')) then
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

-- The profile trigger uses this for future plants. Preserve already chosen profiles.
create or replace function bloomverse_private.bv_game_personality(p_avatar text) returns text
language sql immutable set search_path = '' as $$
  select case p_avatar
    when 'fred' then 'philosopher'
    when 'bella' then 'artist'
    when 'spike' then 'grumpy'
    when 'sana' then 'philosopher'
    when 'zizi' then 'philosopher'
    when 'lily' then 'artist'
    when 'gera' then 'artist'
    else 'restless'
  end;
$$;

alter table bloomverse_private.bv_action_events
  drop constraint bv_action_events_action_check,
  add constraint bv_action_events_action_check check (action in (
    'plant','visibility','post','follow','comment','message','block','report','push_test','plant-name'
  ));

create function public.bv_rename_plant(p_plant_id uuid, p_name text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := bloomverse_private.bv_require_user();
  v_name text := bloomverse_private.bv_text(p_name, 28);
begin
  perform bloomverse_private.bv_lock_accounts(v_user, null);
  if not bloomverse_private.bv_owns_plant(p_plant_id, v_user) then
    raise exception using errcode = '42501', message = 'Plant unavailable for this interaction';
  end if;

  update public.bv_plants
    set name = v_name
    where id = p_plant_id and owner_id = v_user and name is distinct from v_name;
  if found then
    perform bloomverse_private.bv_rate(v_user, 'plant-name', 60, 10);
  end if;
  return true;
end;
$$;

revoke all on function public.bv_rename_plant(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.bv_rename_plant(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
