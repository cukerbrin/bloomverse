# Живая мимика исходных персонажей

Следующим поручением владелец разрешил [перенос в комнаты](../living-rooms/INTEGRATION.md).
Ниже — описание предыдущего лабораторного среза и происхождения лицевых слоёв.

11 декабря 2026. Продолжение `57fc173`, по прямому поручению владельца.
Только `/labs/monstera`, флаг `VITE_MONSTERA_PREVIEW=1`. Без merge/deploy,
изменений настоящего сада, сервера или данных.

## Что изменено

`CompanionFace.tsx` добавляет локальные маски глаз и рта поверх оригинального
портрета. Силуэт, листья, лепестки, очки, шипы и горшки остаются исходными.
Небольшие области под подвижными чертами используют фактурные подложки
`public/greenhouse/faces/{fred,bella,spike}-skin.png`. Полное изображение
подложки никогда не заменяет героя; видны только участки внутри масок.
Исходные `public/greenhouse/{fred,bella,spike}.png` не изменены.

- Фред открывает глаза за оригинальными очками, переводит взгляд, моргает,
  а при ласке возвращается к исходной улыбке с зажмуренными глазами.
- Белла сохраняет свой зелёный глаз, ресницы и подмигивание; веки сжимаются
  при улыбке и закрываются при моргании/сне. Второй глаз сохраняет подмигивание.
- Спайк сохраняет исходные глаза и поднятую бровь, щурится и показывает улыбку
  при ласке; досада, удивление и сон имеют отдельные положения рта.
- Улыбка/удивление/грусть/сон и движение рта во время текстовой реплики
  берут состояние из существующего контроллера. Это визуальная речь, не звук
  и не фонемная синхронизация. Новые таймеры и runtime AI не добавлены.
- Пауза, скрытая вкладка и reduced motion действуют на лицевые слои.
  Reduced motion оставляет понятные статичные эмоции и закрытые глаза во сне.
- До загрузки подложки (или при её ошибке) показывается оригинальный портрет.
  Все три файла входят только в opt-in precache; приватные фото не кэшируются.

Глаза и рот — гибрид исходных растровых фрагментов и небольших затенённых SVG
форм. Это не полноценная 3D-модель; брови не получают отдельного rig в этом срезе.
Положение черт зарегистрировано к исходным PNG 1254×1254; фотокопия лица,
фактура тела и аксессуары остаются основой композиции. Телефонный FPS не измерен.

## Просмотр

[Открыть лабораторию](http://127.0.0.1:4175/labs/monstera), выбрать персонажа,
подождать несколько секунд после приветствия. Затем погладить, открыть
«Посмотреть эмоции», сравнить радость, грусть и удивление, уложить спать.
Проверить паузу, «Меньше движения» и тот же экран без сети после первой загрузки.

| Герой | Спокойный взгляд | Радость | Грусть | Удивление | Сон |
|---|---|---|---|---|---|
| Фред | [вид](faces/fred-idle.png) | [вид](faces/fred-joy.png) | [вид](faces/fred-sad.png) | [вид](faces/fred-surprised.png) | [вид](faces/fred-sleep.png) |
| Белла | [вид](faces/bella-idle.png) | [вид](faces/bella-joy.png) | [вид](faces/bella-sad.png) | [вид](faces/bella-surprised.png) | [вид](faces/bella-sleep.png) |
| Спайк | [вид](faces/spike-idle.png) | [вид](faces/spike-joy.png) | [вид](faces/spike-sad.png) | [вид](faces/spike-surprised.png) | [вид](faces/spike-sleep.png) |

Снимки получены из работающего Chrome: `node scripts/companion-faces-review.mjs`.
Мобильные/десктопные сцены обновляет `node scripts/companions-review.mjs`.

## Подготовка подложек

Встроенный **imagegen**, режим редактирования, прозрачный фон. Генерация только
при разработке, без подключения API или новых зависимостей в приложение.
Каждый исходный PNG был отдельным edit target. Результаты скопированы в
`public/greenhouse/faces/` без перезаписи оригиналов. Размер каждого 1254×1254,
общий размер трёх подложек около 3,73 MB.

Точный шаблон промпта (три вызова, `{name}` = `fred`, `bella`, `spike`):

> Edit target: the attached original BLOOMVERSE {name} character. Precise object edit for animation rig. Create an EXACTLY registered clean face plate of this SAME image. Keep the entire character in the EXACT original position, scale, framing, silhouette, proportions and original square canvas. Preserve ALL leaf and petal veins, detailed stylized 3D shading, body texture, pot, accessories and original lighting. ONLY erase the eyes including eyelashes, eyebrows, and mouth, seamlessly filling those small areas with the surrounding skin texture and curved volume. Keep cheeks/blush. {constraint} Do not create different poses. No text, no grid, no new objects. Original transparent background must remain transparent. This is a technical clean skin underlay for animating the original facial features; do not redesign anything.

`{constraint}` для Фреда:

> CRITICAL keep the entire gold eyeglasses and lens reflections UNCHANGED; erase only dark closed eye curves and the mouth inside the face.

Для Беллы и Спайка:

> Keep all other details unchanged.

Финальные результаты проверок и ограничения — [PROGRESS.md](../../PROGRESS.md).
Следующий шаг — просмотр мимики владельцем; интеграция в действующий сад
и расширение библиотеки остаются отдельными этапами.
