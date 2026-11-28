# Ручная модерация BLOOMVERSE

Выполняйте команды в PowerShell из корня репозитория на компьютере, где запущен `bloomverse-db`. Предпросмотры содержат пользовательские фотографии и хранятся локально в `work/server-runtime/moderation`.

## Снимки для публикации

```powershell
node deploy/review-photos.mjs list
if ($LASTEXITCODE -eq 0) {
  Invoke-Item -LiteralPath '..\server-runtime\moderation\pending-photos.html'
}
```

Откройте снимок и прочитайте подпись и дату. Проверьте соблюдение правил беты, включая отсутствие персональных данных и лиц детей. Скопируйте ID и версию из одной карточки.

```powershell
$photoId = Read-Host 'ID фотографии'
$revision = Read-Host 'Версия из карточки'
node deploy/review-photos.mjs approve $photoId $revision
```

Для отклонения используйте `node deploy/review-photos.mjs reject $photoId $revision`. Команда закрывает текущий запрос. Если владелец изменил снимок или отозвал согласие, команда попросит обновить очередь и повторить просмотр. После работы закройте локальный предпросмотр.

## Первый официальный конкурс

Получите сроки из базы и найдите заявку в списке. `submission_ends_at` закрывает приём заявок и их одобрение. `vote_ends_at` закрывает голосование.

```powershell
$docker = $env:BLOOM_ONLINE_DOCKER
if (!$docker) {
  $docker = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
}
$contest = '1b022029-b43d-44b4-a07b-134185fe1ead'
@"
select id, title, submission_starts_at, submission_ends_at, vote_ends_at, finalized_at
from bloomverse_private.bv_game_contests where id = '$contest'::uuid;

select e.id, p.name, e.caption, e.photo_id, e.state, f.approved_at
from bloomverse_private.bv_game_entries e
join public.bv_plants p on p.id = e.plant_id
join bloomverse_private.bv_photos f on f.id = e.photo_id
where e.contest_id = '$contest'::uuid order by e.created_at, e.id;
"@ | & $docker exec -i bloomverse-db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres
```

Перед решением сверьте подпись заявки и откройте её фотографию. Если вы уже закрыли предпросмотр, этот запрос сохраняет только выбранный одобренный снимок в приватную папку.

```powershell
$entry = [guid]::ParseExact((Read-Host 'ID заявки из списка'), 'D')
$jpeg = @"
select replace(pg_catalog.encode(f.jpeg, 'base64'), E'\n', '')
from bloomverse_private.bv_game_entries e
join bloomverse_private.bv_photos f on f.id = e.photo_id
where e.id = '$entry'::uuid and e.contest_id = '$contest'::uuid
  and f.requested_at is not null and f.approved_at is not null;
"@ | & $docker exec -i bloomverse-db psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres
if ($LASTEXITCODE -ne 0 -or !$jpeg) { throw 'Снимок недоступен' }
$folder = (New-Item -ItemType Directory -Path '..\server-runtime\moderation' -Force).FullName
$preview = Join-Path $folder "contest-$entry.jpg"
[IO.File]::WriteAllBytes($preview, [Convert]::FromBase64String(($jpeg -join '')))
Invoke-Item -LiteralPath $preview
```

После личной проверки отправьте решение. `approved` допускает заявку к голосованию, `rejected` отклоняет, `hidden` скрывает опубликованную заявку. Выберите соответствующее решение и укажите причину в SQL перед выполнением.

```powershell
@"
select public.bv_game_moderate_entry('$entry'::uuid, 'approved', 'Снимок и подпись проверены');
"@ | & $docker exec -i bloomverse-db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres
```

После `vote_ends_at` подведите итоги. Повторный вызов возвращает успешный результат без повторного начисления достижений.

```powershell
@"
select public.bv_game_finalize_contest('$contest'::uuid);
"@ | & $docker exec -i bloomverse-db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres
```
