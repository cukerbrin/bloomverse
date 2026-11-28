# BLOOMVERSE

**Make your ficus a star!** Социальная игра о настоящих комнатных растениях.

Сейчас реализован **этап 0**: локальная React PWA-оболочка, оригинальный SVG-фикус,
EN/RU и интерактивное демо. Это ещё не работающая социальная сеть.
Источник требований — [PRODUCT_SPEC.md](PRODUCT_SPEC.md), правила работы —
[AGENTS.md](AGENTS.md), граница текущего этапа — [START_PROMPT.md](START_PROMPT.md).

## Запуск

Нужны Node.js 24 LTS и npm. Из корня проекта:

```sh
npm ci
npm run dev
```

Открыть http://127.0.0.1:5173. Демо не требует аккаунта, ключей или Supabase.
Пакеты закреплены в package-lock.json; шрифты обслуживаются локально.

## Что попробовать

1. Лендинг → Try the demo → My garden.
2. Поздороваться с Фредом и сменить характер: философ, ворчун, артист.
3. Check soil → No water needed или Watered after checking: одинаковые +20 demo XP
   один раз. Check again later оставляет задачу открытой и ничего не начисляет.
4. Care → Use illustrated sample: пример недельной записи попадает в демо-дневник.
   Обе картинки — авторские иллюстрации, не реальные фото или измерение роста.
5. Collection → Surprise или Choose yourself → Equip. В серии шесть украшений;
   доступны две демонстрационные посылки за сессию, повторов нет. Декор виден на Фреде.
6. Me → Reset demo. Язык переключается EN/RU. Результаты сохраняются при переходах
   между страницами, но сбрасываются при перезагрузке или закрытии вкладки.

Основные маршруты: `/`, `/auth`, `/demo/garden`, `/demo/care`, `/demo/collection`,
`/demo/community`, `/demo/rankings`, `/demo/me`. Auth, Community и Rankings честно
объясняют будущий этап; реальных форм регистрации, постов и результатов в них нет.

Демо не подключает API, аналитику или загрузку файлов. Посылка — проверяемая
дизайн-гипотеза из [GAMEPLAY_REVIEW](docs/GAMEPLAY_REVIEW.md), а не скрытое изменение
серверной экономики ТЗ. Предметы не улучшают XP, счастье, Hearts или рейтинги.

## Проверки

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

`npm run check` последовательно выполняет первые четыре команды. E2E использует
production build на 127.0.0.1:4173, поэтому сначала нужен build. Для установленного
Chrome можно задать `PLAYWRIGHT_CHANNEL=chrome`; CI использует Chromium.
Фактические результаты и ограничения: [QA_REPORT.md](docs/QA_REPORT.md).

```sh
npm run preview
```

В production build регистрируется service worker с явным перечнем статических
ресурсов оболочки. В dev он не регистрируется. API, пользовательские фото, query URLs
и токены не включены в кэш. Offline показывает ограничение; локальные действия в
демо остаются лишь симуляцией. Установку на iOS/Android нужно проверять отдельно.

## Локальная Supabase — следующий этап

`supabase/config.toml` содержит конфигурацию без секретов. Signup выключен, cloud
project не связан, пользовательских таблиц и RLS-миграций пока нет, seed пустой и
отключён. `src/lib/supabase.ts` — изолированный адаптер только для loopback, демо его
не вызывает. `.env.example` содержит пустые URL/publishable key. Service-role ключ
никогда не должен попадать в `VITE_*`, исходники, браузер или логи.

После установки и запуска Docker Desktop или Podman:

```sh
npm run db:start
npx supabase status
```

CLI может хранить локальное состояние в отдельном каталоге через `SUPABASE_HOME`.
На этой машине для проверки использован каталог `work/supabase-runtime` вне checkout.
Не публикуйте его. При наличии реальных данных `db:reset` их удаляет; эта команда
предназначена только для отдельной development-базы с синтетическими фикстурами.

Без Docker фронтенд работает; серверные критерии A02–A13 не считаются пройденными.
Этап 1: Auth/invites, ownership/RLS, черновик растения и проверка безопасного JPEG
в ограниченном рантайме. Реальные пользователи закрыты до security gates.

## Документация и ограничения

- [Архитектура](docs/ARCHITECTURE.md), [модель данных](docs/DATA_MODEL.md),
  [границы API](docs/API.md), [решения](docs/DECISIONS.md).
- [Угрозы](docs/THREAT_MODEL.md), [приватность](docs/PRIVACY.md),
  [модерация](docs/MODERATION.md), [эксплуатация](docs/OPERATIONS.md).
- [План A01–A16](docs/TEST_PLAN.md), [этапы](docs/ROADMAP.md),
  [прогресс](docs/PROGRESS.md), [бюджет](docs/COSTS.md).
- [Оригинальная графика и лицензии шрифтов/иконок](public/assets/ATTRIBUTION.md).

Ничего не развёрнуто в production; платные сервисы, AI, платежи и датчики не
подключались. Фактический GitHub-репозиторий публичный, его видимость не менялась.
Публикация, реальные фото и запуск закрытой беты — отдельные будущие действия.
