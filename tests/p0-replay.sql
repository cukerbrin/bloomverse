-- Fixture-only verification after a synthetic pg_restore. No persistent mutations.
begin;
set local plpgsql.check_asserts = on;
do $verify$
declare
  f record;
  receipt uuid := gen_random_uuid();
  result jsonb;
  payload jsonb := '{"kind":"bloom","body":"Synthetic flower"}';
begin
  if current_database() <> 'bloomverse_restore_probe'
    or current_setting('bloomverse.restore_probe',true) is distinct from 'yes' then
    raise exception 'Expected an isolated P0 database';
  end if;
  select * into strict f from bloomverse_private.bv_restore_probe_fixture;
  assert (select count(*)=3 and bool_and(email like 'bloomverse-restore-fixture-%@example.test') from auth.users);
  -- Fixture foreign keys must not hold the test owner's rows alive.
  delete from bloomverse_private.bv_restore_probe_fixture;
  perform set_config('request.jwt.claim.sub', f.owner_id::text, true);
  execute 'set local role authenticated';
  result := public.bv_game_action('journal', f.plant_id, receipt, payload);
  assert result->>'ok' = 'true';
  assert result = public.bv_game_action('journal', f.plant_id, receipt, payload), 'Retry changed result';
  assert public.bv_block_plant(f.peer_plant_id, true);
  assert not exists(select 1 from public.bv_plants where id=f.peer_plant_id);
  perform set_config('request.jwt.claim.sub', f.peer_id::text, true);
  assert not exists(select 1 from public.bv_plants where id=f.plant_id);
  assert exists(select 1 from public.bv_plants where id=f.peer_plant_id);
  execute 'reset role';
  assert (select count(*)=1 from bloomverse_private.bv_game_journal where plant_id=f.plant_id and body='Synthetic flower');
  perform set_config('request.jwt.claim.sub', f.owner_id::text, true);
  execute 'set local role authenticated';
  assert public.bv_delete_my_data();
  assert public.bv_delete_my_data();
  assert public.bv_export_my_data()->'plants' = '[]'::jsonb;
  execute 'reset role';
  assert exists(select 1 from auth.users where id=f.owner_id);
  assert exists(select 1 from bloomverse_private.bv_beta_members where user_id=f.owner_id);
  assert not exists(select 1 from bloomverse_private.bv_photos where id=f.photo_id);
  assert not exists(select 1 from bloomverse_private.bv_game_journal where plant_id=f.plant_id);
  assert exists(select 1 from public.bv_plants where id=f.peer_plant_id and owner_id=f.peer_id);
end
$verify$;
rollback;
