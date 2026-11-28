begin;

create table bloomverse_private.bv_photo_uploads (
  owner_id uuid not null references auth.users(id) on delete cascade,
  uploaded_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index bv_photo_uploads_owner_idx on bloomverse_private.bv_photo_uploads(owner_id, uploaded_at desc);
alter table bloomverse_private.bv_photo_uploads enable row level security;
revoke all on bloomverse_private.bv_photo_uploads from public, anon, authenticated, service_role;

insert into bloomverse_private.bv_photo_uploads(owner_id, uploaded_at)
select p.owner_id, f.created_at from bloomverse_private.bv_photos f join public.bv_plants p on p.id = f.plant_id
where f.accepted_at is not null and f.created_at >= pg_catalog.clock_timestamp() - interval '30 days';

create or replace function public.bv_photo_add(p_user_id uuid, p_plant_id uuid, p_date date, p_caption text, p_jpeg text,
  p_width integer, p_height integer, p_source_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_bytes bytea := pg_catalog.decode(p_jpeg, 'base64');
  v_hash bytea := pg_catalog.sha256(v_bytes);
  v_source bytea := pg_catalog.decode(p_source_hash, 'hex');
  v_row bloomverse_private.bv_photos%rowtype;
  v_now timestamptz;
  v_accepted timestamptz;
begin
  perform bloomverse_private.bv_photo_lock(p_user_id);
  perform bloomverse_private.bv_photo_require_owner(p_user_id, p_plant_id);
  select * into v_row from bloomverse_private.bv_photos f where f.plant_id = p_plant_id and f.capture_date = p_date
    and f.caption = p_caption and f.content_hash = v_hash;
  if found then return bloomverse_private.bv_photo_meta(v_row); end if;

  v_now := pg_catalog.clock_timestamp();
  delete from bloomverse_private.bv_photo_uploads u where u.owner_id = p_user_id and u.uploaded_at < v_now - interval '30 days';
  if (select count(*) from bloomverse_private.bv_photo_uploads u where u.owner_id = p_user_id) >= 30 then
    raise exception using errcode = '54000', message = 'Photo upload limit reached';
  end if;

  perform bloomverse_private.bv_photo_capacity(p_user_id);
  insert into bloomverse_private.bv_photo_fingerprints(plant_id, content_hash) values (p_plant_id, v_hash) on conflict do nothing;
  if found then v_accepted := v_now; end if;
  insert into bloomverse_private.bv_photos(plant_id, capture_date, caption, jpeg, width, height, source_hash, accepted_at)
    values (p_plant_id, p_date, p_caption, v_bytes, p_width, p_height, v_source, v_accepted) returning * into v_row;
  insert into bloomverse_private.bv_photo_uploads(owner_id, uploaded_at) values (p_user_id, v_now);
  return bloomverse_private.bv_photo_meta(v_row);
end;
$$;

commit;
