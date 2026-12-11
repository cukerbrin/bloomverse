begin;

create or replace function public.bv_export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := bloomverse_private.bv_require_user();
begin
  return pg_catalog.jsonb_build_object(
    'exported_at', pg_catalog.statement_timestamp(),
    'game', bloomverse_private.bv_game_export(v_user),
    'polls', public.bv_poll_export(),
    'plants', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) - 'owner_id' order by p.created_at, p.id) from public.bv_plants p where p.owner_id = v_user), '[]'::jsonb),
    'posts', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.created_at, p.id) from public.bv_posts p where bloomverse_private.bv_owns_plant(p.plant_id, v_user)), '[]'::jsonb),
    'comments', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.created_at, c.id) from public.bv_comments c where bloomverse_private.bv_owns_plant(c.plant_id, v_user)), '[]'::jsonb),
    'follows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f) order by f.created_at, f.from_plant_id, f.to_plant_id) from public.bv_follows f where bloomverse_private.bv_owns_plant(f.from_plant_id, v_user)), '[]'::jsonb),
    'messages', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m) order by m.created_at, m.id) from public.bv_messages m
      where bloomverse_private.bv_owns_plant(m.sender_plant_id, v_user) or bloomverse_private.bv_owns_plant(m.recipient_plant_id, v_user)), '[]'::jsonb),
    'blocks', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('plant_id', b.target_plant_id, 'created_at', b.created_at) order by b.created_at, b.target_plant_id)
      from public.bv_blocks b where b.blocker_id = v_user), '[]'::jsonb),
    'reports', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) - 'author_id' order by r.created_at, r.id) from public.bv_reports r where r.author_id = v_user), '[]'::jsonb)
  );
end;
$$;

notify pgrst, 'reload schema';
commit;
