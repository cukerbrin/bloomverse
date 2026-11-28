begin;

create table bloomverse_private.bv_photos (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  capture_date date not null check (capture_date between date '1900-01-01' and date '9999-12-31'),
  caption text not null check (pg_catalog.char_length(caption) <= 100),
  jpeg bytea not null check (pg_catalog.octet_length(jpeg) between 20 and 120000 and substring(jpeg from 1 for 2) = '\xffd8'::bytea),
  width integer not null check (width between 1 and 1280),
  height integer not null check (height between 1 and 1280),
  content_hash bytea generated always as (pg_catalog.sha256(jpeg)) stored,
  source_hash bytea not null check (pg_catalog.octet_length(source_hash) = 32),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  accepted_at timestamptz,
  requested_at timestamptz,
  approved_at timestamptz check (approved_at is null or requested_at is not null)
);

create index bv_photos_plant_capture_idx on bloomverse_private.bv_photos(plant_id, capture_date desc, created_at desc);

create table bloomverse_private.bv_photo_attempts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default pg_catalog.clock_timestamp(),
  restore boolean not null
);
create index bv_photo_attempts_owner_idx on bloomverse_private.bv_photo_attempts(owner_id, attempted_at desc);

create table bloomverse_private.bv_photo_fingerprints (
  plant_id uuid not null references public.bv_plants(id) on delete cascade,
  content_hash bytea not null,
  primary key (plant_id, content_hash)
);

create table bloomverse_private.bv_photo_reviews (
  photo_id uuid not null references bloomverse_private.bv_photos(id) on delete cascade,
  approved boolean not null,
  reviewed_at timestamptz not null default pg_catalog.clock_timestamp()
);

alter table bloomverse_private.bv_photos enable row level security;
alter table bloomverse_private.bv_photo_attempts enable row level security;
alter table bloomverse_private.bv_photo_fingerprints enable row level security;
alter table bloomverse_private.bv_photo_reviews enable row level security;
revoke all on bloomverse_private.bv_photos, bloomverse_private.bv_photo_attempts, bloomverse_private.bv_photo_fingerprints, bloomverse_private.bv_photo_reviews from public, anon, authenticated, service_role;

create function bloomverse_private.bv_photo_meta(p bloomverse_private.bv_photos) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('id', p.id, 'plantId', p.plant_id, 'date', p.capture_date, 'caption', p.caption,
    'width', p.width, 'height', p.height, 'createdAt', p.created_at, 'shareRequested', p.requested_at is not null,
    'publicReady', p.approved_at is not null, 'canShare', p.accepted_at is not null);
$$;

create function bloomverse_private.bv_photo_lock(p_user_id uuid) returns void
language sql set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 490031));
$$;

create function bloomverse_private.bv_photo_require_owner(p_user_id uuid, p_plant_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not bloomverse_private.bv_is_accepted(p_user_id) or not bloomverse_private.bv_owns_plant(p_plant_id, p_user_id) then
    raise exception using errcode = '42501', message = 'Photo album unavailable';
  end if;
end;
$$;

create function bloomverse_private.bv_photo_capacity(p_user_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bloomverse.photo.capacity', 0));
  if (select count(*) from bloomverse_private.bv_photos f join public.bv_plants p on p.id = f.plant_id where p.owner_id = p_user_id) >= 30
    or (select count(*) from bloomverse_private.bv_photos) >= 3000 then
    raise exception using errcode = '54000', message = 'Photo album capacity reached';
  end if;
end;
$$;

create function bloomverse_private.bv_photo_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.accepted_at is not null and exists (select 1 from public.bv_plants p where p.id = old.plant_id) then
      perform bloomverse_private.bv_game_sync_photo(old.id, old.plant_id, old.accepted_at, false, true);
    end if;
  elsif new.accepted_at is not null and (tg_op = 'INSERT' or old.approved_at is distinct from new.approved_at) then
    perform bloomverse_private.bv_game_sync_photo(new.id, new.plant_id, new.accepted_at, new.approved_at is not null, false);
  end if;
  return null;
end;
$$;

create trigger bv_photo_sync_game after insert or update or delete on bloomverse_private.bv_photos
for each row execute function bloomverse_private.bv_photo_sync();

create function public.bv_photo_preflight(p_user_id uuid, p_plant_id uuid, p_restore boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform bloomverse_private.bv_photo_lock(p_user_id);
  perform bloomverse_private.bv_photo_require_owner(p_user_id, p_plant_id);
  delete from bloomverse_private.bv_photo_attempts a
    where a.owner_id = p_user_id and a.attempted_at < pg_catalog.clock_timestamp() - interval '10 minutes';
  if (select count(*) from bloomverse_private.bv_photo_attempts a where a.owner_id = p_user_id and not a.restore) >= 5 and not p_restore
    or (select count(*) from bloomverse_private.bv_photo_attempts a where a.owner_id = p_user_id and a.restore) >= 2 and p_restore then
    raise exception using errcode = '54000', message = 'Photo attempt limit reached';
  end if;
  insert into bloomverse_private.bv_photo_attempts(owner_id, restore) values (p_user_id, p_restore);
  return true;
end;
$$;

create function public.bv_photo_list(p_user_id uuid, p_plant_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bloomverse_private.bv_photo_require_owner(p_user_id, p_plant_id);
  return coalesce((select pg_catalog.jsonb_agg(bloomverse_private.bv_photo_meta(f) order by f.capture_date desc, f.created_at desc, f.id)
    from bloomverse_private.bv_photos f where f.plant_id = p_plant_id), '[]'::jsonb);
end;
$$;

create function public.bv_photo_read(p_user_id uuid, p_photo_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select pg_catalog.replace(pg_catalog.encode(f.jpeg, 'base64'), E'\n', '')
  from bloomverse_private.bv_photos f join public.bv_plants p on p.id = f.plant_id
  where f.id = p_photo_id and bloomverse_private.bv_is_accepted(p_user_id)
    and (p.owner_id = p_user_id or (f.approved_at is not null and p.is_public
      and bloomverse_private.bv_is_accepted(p.owner_id) and not bloomverse_private.bv_are_blocked(p_user_id, p.owner_id)));
$$;

create function public.bv_photo_add(p_user_id uuid, p_plant_id uuid, p_date date, p_caption text, p_jpeg text,
  p_width integer, p_height integer, p_source_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_bytes bytea := pg_catalog.decode(p_jpeg, 'base64');
  v_hash bytea := pg_catalog.sha256(v_bytes);
  v_source bytea := pg_catalog.decode(p_source_hash, 'hex');
  v_row bloomverse_private.bv_photos%rowtype;
  v_accepted timestamptz;
begin
  perform bloomverse_private.bv_photo_lock(p_user_id);
  perform bloomverse_private.bv_photo_require_owner(p_user_id, p_plant_id);
  select * into v_row from bloomverse_private.bv_photos f where f.plant_id = p_plant_id and f.capture_date = p_date
    and f.caption = p_caption and f.content_hash = v_hash;
  if found then return bloomverse_private.bv_photo_meta(v_row); end if;
  perform bloomverse_private.bv_photo_capacity(p_user_id);
  insert into bloomverse_private.bv_photo_fingerprints(plant_id, content_hash) values (p_plant_id, v_hash) on conflict do nothing;
  if found then v_accepted := pg_catalog.clock_timestamp(); end if;
  insert into bloomverse_private.bv_photos(plant_id, capture_date, caption, jpeg, width, height, source_hash, accepted_at)
    values (p_plant_id, p_date, p_caption, v_bytes, p_width, p_height, v_source, v_accepted) returning * into v_row;
  return bloomverse_private.bv_photo_meta(v_row);
end;
$$;

create function public.bv_photo_edit(p_user_id uuid, p_photo_id uuid, p_date date, p_caption text, p_share boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_row bloomverse_private.bv_photos%rowtype;
begin
  perform bloomverse_private.bv_photo_lock(p_user_id);
  update bloomverse_private.bv_photos f set capture_date = coalesce(p_date, f.capture_date), caption = coalesce(p_caption, f.caption),
    requested_at = case when p_share is false then null when p_share is true then coalesce(f.requested_at, pg_catalog.clock_timestamp()) else f.requested_at end,
    approved_at = case when p_share is not false and coalesce(p_date, f.capture_date) = f.capture_date
      and coalesce(p_caption, f.caption) = f.caption then f.approved_at else null end
  where f.id = p_photo_id and bloomverse_private.bv_is_accepted(p_user_id) and bloomverse_private.bv_owns_plant(f.plant_id, p_user_id)
    and (p_share is not true or f.accepted_at is not null)
  returning * into v_row;
  return case when found then bloomverse_private.bv_photo_meta(v_row) else null end;
end;
$$;

create function public.bv_photo_remove(p_user_id uuid, p_photo_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform bloomverse_private.bv_photo_lock(p_user_id);
  delete from bloomverse_private.bv_photos f where f.id = p_photo_id
    and bloomverse_private.bv_is_accepted(p_user_id) and bloomverse_private.bv_owns_plant(f.plant_id, p_user_id);
  return found;
end;
$$;

-- DB operator only. The owner can withdraw consent at any time through bv_photo_edit.
create function bloomverse_private.bv_photo_review(p_photo_id uuid, p_approved boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  select p.owner_id into v_owner from bloomverse_private.bv_photos f join public.bv_plants p on p.id = f.plant_id where f.id = p_photo_id;
  if not found then return false; end if;
  perform bloomverse_private.bv_photo_lock(v_owner);
  update bloomverse_private.bv_photos f set approved_at = case when p_approved then pg_catalog.clock_timestamp() else null end
    where f.id = p_photo_id and f.requested_at is not null and f.accepted_at is not null;
  if not found then return false; end if;
  insert into bloomverse_private.bv_photo_reviews(photo_id, approved) values (p_photo_id, p_approved);
  return true;
end;
$$;

create function public.bv_album_export(p_user_id uuid, p_plant_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bloomverse_private.bv_photo_require_owner(p_user_id, p_plant_id);
  return pg_catalog.jsonb_build_object('photos', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'date', f.capture_date, 'caption', f.caption, 'inputBase64', pg_catalog.replace(pg_catalog.encode(f.jpeg, 'base64'), E'\n', ''))
      order by f.capture_date, f.id) from bloomverse_private.bv_photos f where f.plant_id = p_plant_id), '[]'::jsonb),
    'notes', bloomverse_private.bv_game_export_notes(p_user_id, p_plant_id));
end;
$$;

create function public.bv_album_restore(p_user_id uuid, p_plant_id uuid, p_photos jsonb, p_notes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_photo jsonb;
  v_added integer := 0;
  v_notes integer;
  v_bytes bytea;
  v_source bytea;
  v_date date;
  v_caption text;
begin
  perform bloomverse_private.bv_photo_lock(p_user_id);
  perform bloomverse_private.bv_photo_require_owner(p_user_id, p_plant_id);
  if pg_catalog.jsonb_typeof(p_photos) is distinct from 'array' or pg_catalog.jsonb_array_length(p_photos) > 30 then
    raise exception using errcode = '22023', message = 'Invalid photo album';
  end if;
  for v_photo in select value from pg_catalog.jsonb_array_elements(p_photos) loop
    v_bytes := pg_catalog.decode(v_photo ->> 'jpeg', 'base64');
    v_source := pg_catalog.decode(v_photo ->> 'sourceHash', 'hex');
    v_date := (v_photo ->> 'date')::date;
    v_caption := v_photo ->> 'caption';
    if exists (select 1 from bloomverse_private.bv_photos f where f.plant_id = p_plant_id and f.capture_date = v_date and f.caption = v_caption
      and (f.source_hash = v_source or f.content_hash in (v_source, pg_catalog.sha256(v_bytes)))) then continue; end if;
    perform bloomverse_private.bv_photo_capacity(p_user_id);
    insert into bloomverse_private.bv_photos(plant_id, capture_date, caption, jpeg, width, height, source_hash)
      values (p_plant_id, v_date, v_caption, v_bytes, (v_photo ->> 'width')::integer, (v_photo ->> 'height')::integer, v_source);
    v_added := v_added + 1;
  end loop;
  v_notes := bloomverse_private.bv_game_merge_notes(p_user_id, p_plant_id, p_notes);
  return pg_catalog.jsonb_build_object('photosAdded', v_added, 'notesAdded', v_notes);
end;
$$;

revoke all on function bloomverse_private.bv_photo_meta(bloomverse_private.bv_photos),
  bloomverse_private.bv_photo_lock(uuid), bloomverse_private.bv_photo_require_owner(uuid, uuid), bloomverse_private.bv_photo_capacity(uuid),
  bloomverse_private.bv_photo_sync(), bloomverse_private.bv_photo_review(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.bv_photo_preflight(uuid, uuid, boolean), public.bv_photo_list(uuid, uuid), public.bv_photo_read(uuid, uuid),
  public.bv_photo_add(uuid, uuid, date, text, text, integer, integer, text), public.bv_photo_edit(uuid, uuid, date, text, boolean),
  public.bv_photo_remove(uuid, uuid), public.bv_album_export(uuid, uuid), public.bv_album_restore(uuid, uuid, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.bv_photo_preflight(uuid, uuid, boolean), public.bv_photo_list(uuid, uuid), public.bv_photo_read(uuid, uuid),
  public.bv_photo_add(uuid, uuid, date, text, text, integer, integer, text), public.bv_photo_edit(uuid, uuid, date, text, boolean),
  public.bv_photo_remove(uuid, uuid), public.bv_album_export(uuid, uuid), public.bv_album_restore(uuid, uuid, jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
