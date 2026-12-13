-- Synthetic Postgres only. Run after all migrations and roll everything back.
begin;
set local plpgsql.check_asserts = on;
do $probe$
declare
  owner_id uuid;
  plant uuid;
  other_plant uuid;
  before_rename jsonb;
  i integer := 0;
  entry record;
begin
  if current_database() <> 'bloomverse_restore_probe' or current_setting('bloomverse.restore_probe', true) is distinct from 'yes' then
    raise exception 'Only the disposable P0 database is supported';
  end if;
  for entry in select * from (values
    ('fred', 'Фикус', 'philosopher'),
    ('bella', 'Орхидея', 'artist'),
    ('spike', 'Кактус', 'grumpy'),
    ('monti', 'Монстера', 'restless'),
    ('sana', 'Сансевиерия', 'philosopher'),
    ('ivy', 'Эпипремнум', 'restless'),
    ('zizi', 'Замиокулькас', 'philosopher'),
    ('lily', 'Спатифиллум', 'artist'),
    ('arlo', 'Алоэ', 'restless'),
    ('curly', 'Хлорофитум', 'restless'),
    ('gera', 'Герань', 'artist')
  ) as roster(avatar, species, personality)
  loop
    if i % 5 = 0 then
      other_plant := plant;
      owner_id := gen_random_uuid();
      insert into auth.users(id,email) values(owner_id,owner_id::text || '@example.invalid');
      insert into bloomverse_private.bv_beta_members(user_id,accepted_at) values(owner_id,now());
      perform set_config('request.jwt.claim.sub',owner_id::text,true);
    end if;
    plant := public.bv_create_plant('Test '||entry.avatar,entry.species,entry.avatar);
    assert exists (select 1 from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
      where p.id=plant and not p.is_public and p.species=entry.species and p.avatar=entry.avatar and g.personality=entry.personality);
    i := i + 1;
    if i = 5 then
      begin
        perform public.bv_create_plant('One too many','Алоэ','arlo');
        raise exception 'Owner limit lost';
      exception when sqlstate '54000' then null;
      end;
    end if;
  end loop;
  assert i = 11;
  assert has_function_privilege('authenticated','public.bv_rename_plant(uuid,text)','EXECUTE');
  assert not has_function_privilege('anon','public.bv_rename_plant(uuid,text)','EXECUTE');
  select (to_jsonb(p) - 'name' - 'updated_at') || to_jsonb(g) into strict before_rename
    from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id where p.id=plant;
  perform public.bv_rename_plant(plant, '   Пелагея   ');
  assert exists (select 1 from public.bv_plants p join bloomverse_private.bv_game_profiles g on g.plant_id=p.id
    where p.id=plant and p.name='Пелагея' and (to_jsonb(p) - 'name' - 'updated_at') || to_jsonb(g) = before_rename);
  begin
    perform public.bv_rename_plant(other_plant,'Not mine');
    raise exception 'Cross-owner rename allowed';
  exception when sqlstate '42501' then null;
  end;
  begin
    perform public.bv_rename_plant(plant, '   ');
    raise exception 'Blank name accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.bv_create_plant('Unknown','Алоэ','unknown');
    raise exception 'Invalid avatar accepted';
  exception when sqlstate '22023' then null;
  end;
end;
$probe$;
rollback;
