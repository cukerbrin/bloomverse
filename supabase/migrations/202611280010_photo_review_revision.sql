begin;

create function bloomverse_private.bv_photo_review_revision(p_photo bloomverse_private.bv_photos) returns text
language sql stable set search_path = '' as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
    p_photo.id,p_photo.plant_id,p_photo.content_hash,p_photo.capture_date,p_photo.caption,
    extract(epoch from p_photo.requested_at),extract(epoch from p_photo.approved_at)
  )::text,'UTF8')),'hex');
$$;

create function bloomverse_private.bv_photo_review_checked(p_photo_id uuid,p_revision text,p_approved boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_photo bloomverse_private.bv_photos%rowtype;
begin
  if p_revision is null or p_revision !~ '^[0-9a-f]{64}$' or p_approved is null then return false; end if;
  select p.owner_id into v_owner from bloomverse_private.bv_photos f join public.bv_plants p on p.id=f.plant_id where f.id=p_photo_id;
  if not found then return false; end if;
  perform bloomverse_private.bv_photo_lock(v_owner);

  select f.* into v_photo from bloomverse_private.bv_photos f where f.id=p_photo_id for update;
  if not found or v_photo.requested_at is null or v_photo.approved_at is not null or v_photo.accepted_at is null
    or bloomverse_private.bv_photo_review_revision(v_photo) is distinct from p_revision then return false; end if;

  update bloomverse_private.bv_photos f set
    approved_at=case when p_approved then pg_catalog.clock_timestamp() else null end,
    requested_at=case when p_approved then f.requested_at else null end
  where f.id=p_photo_id;
  insert into bloomverse_private.bv_photo_reviews(photo_id,approved) values(p_photo_id,p_approved);
  return true;
end;
$$;

revoke all on function bloomverse_private.bv_photo_review_revision(bloomverse_private.bv_photos),
  bloomverse_private.bv_photo_review_checked(uuid,text,boolean) from public,anon,authenticated,service_role;

commit;
