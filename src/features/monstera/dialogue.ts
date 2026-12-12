import type { Emotion, Interaction, Locale } from './types';

export type DialogueLine = { id: string } & Record<Locale, string>;
type Pair = readonly [en: string, ru: string];

const touchDialogue = [
  { emotion: 'touch', pair: ['Mmm. I like it when you pet me like that.', 'М-м. Мне нравится, когда ты так меня гладишь.'] },
  { emotion: 'touch', pair: ['A little softer… yes, that’s lovely.', 'Чуть мягче… да, вот так приятно.'] },
  { emotion: 'joy', pair: ['Oh, that was lovely. I feel all perked up!', 'Как приятно! Я прямо взбодрилась.'] },
  { emotion: 'joy', pair: ['One gentle pat and my whole day brightens.', 'Одно лёгкое поглаживание, и день уже светлее.'] },
  { emotion: 'laughing', pair: ['Ha! I’m ticklish there.', 'Ха! Там мне щекотно.'] },
  { emotion: 'laughing', pair: ['Oh! That tickled all the way down to my toes.', 'Ой! Щекотно до самых пяток.'] },
  { emotion: 'annoyed', pair: ['A little space, please.', 'Дай мне чуть-чуть пространства.'] },
  { emotion: 'annoyed', pair: ['Easy. I like it slow.', 'Потише. Мне нравится, когда не спешат.'] },
] as const satisfies readonly { emotion: Emotion; pair: Pair }[];

export const dialogue = {
  greeting: [
    ['Hello! I saved the sunny side of the sill for us.', 'Привет! Я заняла для нас солнечную сторону подоконника.'],
    ['Come in. My leaves are already looking your way.', 'Заходи. Мои листья уже повернулись в твою сторону.'],
    ['Welcome to my corner. The light is particularly good today.', 'Добро пожаловать в мой уголок. Сегодня здесь особенно хороший свет.'],
    ['Hello from the greenest seat in the room.', 'Привет с самого зелёного места в комнате.'],
    ['I was just practicing looking effortlessly leafy.', 'Я как раз тренировалась выглядеть непринуждённо лиственной.'],
    ['There you are. I think the window suits us both.', 'А вот и ты. По-моему, это окно нам обоим к лицу.'],
    ['Hello! Pick a leaf. They all have opinions.', 'Привет! Выбирай лист. У каждого есть своё мнение.'],
    ['Welcome in. I have exactly one window and several viewpoints.', 'Заходи. У меня ровно одно окно и несколько точек зрения.'],
  ],
  touch: touchDialogue.map(({ pair }) => pair),
  care: [
    ['If the soil still feels damp, waiting is good care.', 'Если грунт ещё влажный, подождать — тоже хороший уход.'],
    ['Sometimes the nicest thing to do is check and leave things be.', 'Иногда лучшая забота — проверить и оставить всё как есть.'],
    ['You checked first. Excellent gardening manners.', 'Сначала проверка. Отличные садовые манеры.'],
    ['A soil check counts even when the watering can stays put.', 'Проверка грунта считается уходом, даже если лейка осталась на месте.'],
    ['Still damp? Let’s give the soil a little more time.', 'Всё ещё влажно? Дадим грунту чуть больше времени.'],
    ['The soil gets a say before the watering can does.', 'Пусть грунт подскажет, когда достать лейку.'],
    ['Good observation. A pause can be the right next step.', 'Хорошее наблюдение. Иногда дальше лучше просто подождать.'],
    ['Checking is a small thing. It makes a difference.', 'Проверить грунт — дело маленькое, а для ухода важное.'],
  ],
  photo: [
    ['I caught the light with my good leaf. Yes, I have a favorite.', 'Я поймала свет любимым листом. Да, у меня есть любимчик.'],
    ['Let’s save this little patch of afternoon.', 'Сохраним этот маленький кусочек полудня.'],
    ['A photo now, a tiny time capsule later.', 'Сейчас это снимок, а потом — маленькая капсула времени.'],
    ['The window did its part. I did the posing.', 'Окно отвечало за свет. Я — за позу.'],
    ['That angle makes my newest leaf look very distinguished.', 'С этого ракурса мой новый лист выглядит весьма солидно.'],
    ['If the photo looks good, please credit the pot as well.', 'Если кадр удался, горшок тоже заслуживает упоминания.'],
    ['Hold still? I’ve been training for this all my life.', 'Замереть? Я тренировалась всю жизнь.'],
    ['One for the album. Look for the little changes next time.', 'Ещё кадр в альбом. В следующий раз поищем маленькие перемены.'],
  ],
  accessory: [
    ['A little change of outfit. Same familiar leaves.', 'Немного сменили наряд. Листья всё те же.'],
    ['A window-sill fitting, with no appointment needed.', 'Примерка на подоконнике. Записываться не нужно.'],
    ['I like an accessory that leaves room for the leaves.', 'Мне нравится украшение, которое не спорит с листьями.'],
    ['The soil remains unimpressed. I, however, have a look.', 'Грунт не впечатлился. Зато у меня теперь есть образ.'],
    ['Sometimes a little detail is the whole outfit.', 'Иногда весь наряд держится на одной маленькой детали.'],
    ['My style is mostly green, with occasional surprises.', 'В моём стиле много зелени и иногда — сюрпризы.'],
    ['There’s a mirror in the window if the sun cooperates.', 'В окне можно посмотреться, если солнце не будет против.'],
    ['A change for the pot. The leaves are staying in character.', 'Обновили горшок. Листья остаются в образе.'],
  ],
  return: [
    ['Welcome back. I found a nice bit of light.', 'С возвращением! Я нашла славное солнечное пятно.'],
    ['Oh, hello again. Shall we share this spot for a minute?', 'О, снова привет. Устроимся здесь на минутку?'],
    ['Good to see you. The window looks lovely from here.', 'Рада тебя видеть. Отсюда сегодня красивый вид на окно.'],
    ['You’re here. That’s a nice change of scenery.', 'Ты здесь. Приятная перемена в пейзаже.'],
    ['Back at the sill? Make yourself comfortable.', 'Снова на подоконнике? Устраивайся поудобнее.'],
    ['Hello again. I was enjoying a quiet stretch.', 'Снова привет. Я тут немного наслаждалась тишиной.'],
    ['It’s a good moment to sit with the leaves.', 'Хороший момент, чтобы посидеть среди листьев.'],
    ['The afternoon light is doing something interesting.', 'Посмотри, как интересно ложится дневной свет.'],
  ],
  bloom: [
    ['A new stop on our trail. Flower lookout!', 'Новая остановка на маршруте. Цветочная смотровая!'],
    ['A flower belongs on the cover of our logbook.', 'Такому цветку место на обложке журнала экспедиции.'],
    ['A bloom worth a detour!', 'Ради такого цветка я готов свернуть с тропы!'],
    ['Today our expedition smells like a garden.', 'Сегодня наша экспедиция пахнет садом.'],
    ['A flower for the captain’s hat!', 'Цветок для капитанской шляпы!'],
    ['A bloom! Let’s mark it on our map.', 'Цветение! Отметим его на нашей карте.'],
    ['A flower on our expedition!', 'В нашей экспедиции появился цветок!'],
  ],
  'new-leaf': [
    ['A new leaf! It took its time and then made an entrance.', 'Новый лист! Не торопился, зато эффектно появился.'],
    ['That little curl is going to need its own portrait.', 'Этому маленькому завитку нужен отдельный портрет.'],
    ['One more leaf to catch the light. I’m delighted.', 'Ещё один лист, чтобы ловить свет. Вот это радость.'],
    ['A small green beginning. Let’s remember it.', 'Маленькое зелёное начало. Давай его запомним.'],
    ['Did you see it unfold? Such a quietly dramatic move.', 'Видно, как он развернулся? Тихо, а сколько драмы.'],
    ['The new leaf has arrived. Imagine a tiny round of applause.', 'Новый лист на месте. Представь маленькие аплодисменты.'],
    ['My newest leaf is still getting acquainted with the window.', 'Мой самый новый лист ещё знакомится с окном.'],
    ['Look at that soft green. The new leaf is the star today.', 'Какой нежный зелёный! Сегодня новый лист — звезда.'],
  ],
  visitor: [
    ['Oh, hello, little visitor.', 'Ой, привет, маленький гость.'],
    ['Someone just brushed past me. How lovely.', 'Кто-то только что пролетел рядом. Как здорово.'],
    ['That was a very small surprise.', 'Какой крошечный сюрприз.'],
    ['I wonder where you came from, little one.', 'Интересно, откуда ты прилетел, малыш?'],
    ['A guest! I’ll sit still for a moment.', 'Гость! Посижу минутку смирно.'],
    ['Glad you found my sunny corner.', 'Хорошо, что ты нашёл мой солнечный уголок.'],
    ['Now that’s a quiet way to say hello.', 'Вот это тихий способ поздороваться.'],
    ['I think they like this corner, too.', 'Кажется, ему тоже нравится этот уголок.'],
  ],
} as const satisfies Record<Interaction, readonly Pair[]>;

export function chooseLine(context: Interaction, recent: readonly string[], entropy: number, emotion?: Emotion): DialogueLine {
  const all = dialogue[context].map(([en, ru], index) => ({ id: `${context}-${index + 1}`, en, ru, mood: context === 'touch' ? touchDialogue[index].emotion : undefined }));
  const matches = all.filter((line) => emotion === undefined || line.mood === emotion);
  const available = matches.length ? matches : all;
  const used = recent.filter((id) => available.some((line) => line.id === id));
  const fresh = available.filter((line) => !used.includes(line.id));
  const protectedCount = Math.min(4, available.length - 1);
  const protectedLines = protectedCount > 0 ? used.slice(-protectedCount) : [];
  const pool = fresh.length ? fresh : available.filter((line) => !protectedLines.includes(line.id));
  const offset = Math.min(pool.length - 1, Math.max(0, Math.floor(entropy * pool.length)));
  return pool[offset];
}
