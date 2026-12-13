import { gera } from './gera';
import { sana, ivy } from './sanaIvy';
import { zizi, lily } from './ziziLily';
import { arlo, curly } from './arloCurly';
import { chooseLine, type DialogueLine } from './dialogue';
import { cheerfulDialogue } from './cheerfulDialogue';
import type { CharacterId, DialogueContext, Emotion, Interaction, PersonalityId } from './types';
import type { VisitorKind } from './visitors';

type Pair = readonly [en: string, ru: string];
type TouchMood = 'touch' | 'joy' | 'laughing' | 'annoyed';
type ScriptedCharacter = Exclude<CharacterId, 'monti'>;
type OrdinaryContext = Exclude<Interaction, 'touch' | 'visitor'>;

type PersonalityDialogue = Record<OrdinaryContext, readonly Pair[]> & {
  touch: Record<TouchMood, readonly Pair[]>;
  visitor: Record<VisitorKind | 'unknown', readonly Pair[]>;
};

type Traits = {
  touch: {
    affection: number; delight: number; reluctance: number; cooldown: number;
    burstWindow: number; burstThreshold: number; boundaryRest: number; boundaryCooldown: number;
  };
  idle: { blinkMin: number; blinkRange: number; gazeMin: number; gazeRange: number; gazeScale: number };
  visitor: Record<VisitorKind, Emotion>;
};

export const personalities: Record<CharacterId, Traits> = {
  gera: {
    touch: { affection: .7, delight: .86, reluctance: .99, cooldown: 630, burstWindow: 1_550, burstThreshold: 5, boundaryRest: 1_850, boundaryCooldown: 9_000 },
    idle: { blinkMin: 2_700, blinkRange: 3_700, gazeMin: 3_650, gazeRange: 3_650, gazeScale: .91 },
    visitor: { butterfly: 'joy', ladybug: 'touch', dragonfly: 'surprised', firefly: 'thinking' },
  },
  sana: {
    touch: { affection: .68, delight: .89, reluctance: .97, cooldown: 850, burstWindow: 1_900, burstThreshold: 4, boundaryRest: 2_200, boundaryCooldown: 12_000 },
    idle: { blinkMin: 3_200, blinkRange: 4_100, gazeMin: 4_800, gazeRange: 4_600, gazeScale: .64 },
    visitor: { butterfly: 'touch', ladybug: 'thinking', dragonfly: 'thinking', firefly: 'joy' },
  },
  ivy: {
    touch: { affection: .3, delight: .55, reluctance: .98, cooldown: 450, burstWindow: 1_400, burstThreshold: 5, boundaryRest: 1_500, boundaryCooldown: 8_000 },
    idle: { blinkMin: 1_800, blinkRange: 3_400, gazeMin: 2_600, gazeRange: 3_100, gazeScale: 1.15 },
    visitor: { butterfly: 'laughing', ladybug: 'joy', dragonfly: 'surprised', firefly: 'thinking' },
  },
  zizi: {
    touch: { affection: .64, delight: .94, reluctance: .97, cooldown: 710, burstWindow: 1_650, burstThreshold: 4, boundaryRest: 1_800, boundaryCooldown: 11_000 },
    idle: { blinkMin: 2_800, blinkRange: 3_900, gazeMin: 4_000, gazeRange: 4_400, gazeScale: .76 },
    visitor: { butterfly: 'thinking', ladybug: 'touch', dragonfly: 'joy', firefly: 'surprised' },
  },
  lily: {
    touch: { affection: .75, delight: .93, reluctance: .99, cooldown: 680, burstWindow: 1_600, burstThreshold: 4, boundaryRest: 1_780, boundaryCooldown: 10_000 },
    idle: { blinkMin: 2_600, blinkRange: 4_100, gazeMin: 3_900, gazeRange: 4_700, gazeScale: .85 },
    visitor: { butterfly: 'joy', ladybug: 'surprised', dragonfly: 'thinking', firefly: 'touch' },
  },
  arlo: {
    touch: { affection: .4, delight: .79, reluctance: .96, cooldown: 530, burstWindow: 1_500, burstThreshold: 4, boundaryRest: 1_700, boundaryCooldown: 10_000 },
    idle: { blinkMin: 2_200, blinkRange: 3_400, gazeMin: 3_100, gazeRange: 3_500, gazeScale: 1.09 },
    visitor: { butterfly: 'surprised', ladybug: 'thinking', dragonfly: 'joy', firefly: 'laughing' },
  },
  curly: {
    touch: { affection: .19, delight: .5, reluctance: .97, cooldown: 430, burstWindow: 1_250, burstThreshold: 5, boundaryRest: 1_450, boundaryCooldown: 8_500 },
    idle: { blinkMin: 1_700, blinkRange: 3_200, gazeMin: 2_500, gazeRange: 3_000, gazeScale: 1.18 },
    visitor: { butterfly: 'joy', ladybug: 'laughing', dragonfly: 'laughing', firefly: 'surprised' },
  },
  monti: {
    touch: { affection: .48, delight: .78, reluctance: .95, cooldown: 550, burstWindow: 1_450, burstThreshold: 4, boundaryRest: 1_700, boundaryCooldown: 10_000 },
    idle: { blinkMin: 2_300, blinkRange: 3_500, gazeMin: 3_500, gazeRange: 3_900, gazeScale: 1 },
    visitor: { butterfly: 'touch', ladybug: 'thinking', dragonfly: 'surprised', firefly: 'joy' },
  },
  fred: {
    touch: { affection: .72, delight: .91, reluctance: .99, cooldown: 760, burstWindow: 1_750, burstThreshold: 5, boundaryRest: 1_900, boundaryCooldown: 12_000 },
    idle: { blinkMin: 3_100, blinkRange: 3_900, gazeMin: 4_600, gazeRange: 4_800, gazeScale: .68 },
    visitor: { butterfly: 'thinking', ladybug: 'touch', dragonfly: 'surprised', firefly: 'thinking' },
  },
  bella: {
    touch: { affection: .23, delight: .52, reluctance: .97, cooldown: 460, burstWindow: 1_300, burstThreshold: 4, boundaryRest: 1_580, boundaryCooldown: 9_000 },
    idle: { blinkMin: 1_950, blinkRange: 3_050, gazeMin: 2_950, gazeRange: 3_300, gazeScale: 1.12 },
    visitor: { butterfly: 'joy', ladybug: 'laughing', dragonfly: 'thinking', firefly: 'surprised' },
  },
  spike: {
    touch: { affection: .61, delight: .8, reluctance: .9, cooldown: 920, burstWindow: 1_600, burstThreshold: 3, boundaryRest: 2_000, boundaryCooldown: 11_000 },
    idle: { blinkMin: 2_750, blinkRange: 4_050, gazeMin: 4_000, gazeRange: 4_100, gazeScale: .82 },
    visitor: { butterfly: 'thinking', ladybug: 'joy', dragonfly: 'annoyed', firefly: 'touch' },
  },
};

const fred = {
  greeting: [
    ['Hello. The window has been holding this light for us.', 'Привет. Окно сохранило для нас этот свет.'],
    ['Come sit. The afternoon has room for both of us.', 'Присаживайся. В этом дне места хватит нам обоим.'],
    ['The sun has moved an inch. A surprisingly eventful morning.', 'Солнце сдвинулось на палец. Утро выдалось на редкость насыщенным.'],
    ['Ah, company. I was considering the merits of a quiet corner.', 'А, компания. Я как раз размышлял о достоинствах тихого угла.'],
    ['I’m glad you came. I have a good view of the little things.', 'Рад, что ты здесь. Отсюда хорошо видны мелочи.'],
    ['Hello from the slower end of the room.', 'Привет из самой неспешной части комнаты.'],
    ['The window is open a crack. The day sounds different already.', 'Окно чуть приоткрыто. День уже звучит по-другому.'],
  ],
  touch: {
    touch: [
      ['That was gentle. I could sit like this a while.', 'Как мягко. Я бы ещё немного так посидел.'],
      ['Mmm. A friendly hand makes a fine pause.', 'М-м. С дружеской рукой даже пауза приятнее.'],
    ],
    joy: [
      ['Well, that lifted my spirits all the way up the stem.', 'Вот это меня ободрило, от стебля до макушки.'],
      ['A small kindness. I’m still smiling.', 'Маленькая доброта. Я до сих пор улыбаюсь.'],
    ],
    laughing: [
      ['Ha! I didn’t plan on giggling before lunch.', 'Ха! Хихикать до обеда я сегодня не планировал.'],
      ['Oh, I felt that! My composure just went out the window.', 'Ой, я это почувствовал! Моё спокойствие вылетело в окно.'],
    ],
    annoyed: [
      ['Let me settle for a moment, please.', 'Дай мне минутку улечься, пожалуйста.'],
      ['A little stillness would suit me now.', 'Мне сейчас хочется немного тишины.'],
    ],
  },
  care: [
    ['Feeling the soil first is a good habit to grow.', 'Привычка сначала проверить грунт заслуживает того, чтобы её вырастить.'],
    ['If it is still damp, I’m happy to leave the can on its shelf.', 'Если грунт ещё влажный, пусть лейка пока постоит на полке.'],
    ['A careful look is already a thoughtful visit.', 'Внимательный взгляд — уже заботливый визит.'],
    ['We can let the soil tell its own story.', 'Пусть грунт сам расскажет свою историю.'],
    ['A day of waiting can be an entirely sensible day.', 'Иногда день ожидания — самое разумное, что можно устроить.'],
    ['Thank you for taking a moment to notice.', 'Спасибо, что нашлась минутка присмотреться.'],
    ['Even a quiet entry in the diary can be worth keeping.', 'Даже тихую запись в дневнике бывает полезно сохранить.'],
  ],
  photo: [
    ['Take the picture while the light is still on this side of me.', 'Снимай, пока свет ещё с этой моей стороны.'],
    ['A frame makes the ordinary day easier to remember.', 'Обычный день в рамке легче запомнить.'],
    ['I’m trying to look like a plant with very few plans.', 'Стараюсь выглядеть как растение с самым скромным расписанием.'],
    ['Let’s keep a little square of this morning.', 'Сохраним маленький квадратик этого утра.'],
    ['The pot and I have agreed on a natural expression.', 'Мы с горшком согласовали естественное выражение лица.'],
    ['Perhaps this is what still life feels like from the inside.', 'Наверное, так натюрморт ощущается изнутри.'],
    ['Good. Now the album has somewhere else to sit.', 'Хорошо. Теперь в альбоме появилось ещё одно место для привала.'],
  ],
  accessory: [
    ['A subtle change. I suspect the window noticed.', 'Небольшая перемена. Подозреваю, что окно заметило.'],
    ['That little detail feels rather like me.', 'Эта маленькая деталь вполне в моём духе.'],
    ['I’ll take a minute to get used to my new outline.', 'Мне нужно чуть-чуть привыкнуть к своему новому силуэту.'],
    ['The sill has seen many styles. This one can stay a while.', 'Подоконник повидал много стилей. Этот может побыть подольше.'],
    ['A quiet improvement to a familiar picture.', 'Тихое обновление знакомой картины.'],
    ['I wonder how it will look in the evening light.', 'Любопытно, как это будет смотреться в вечернем свете.'],
    ['My reflection seems to approve of the adjustment.', 'По-моему, отражение одобряет эту перемену.'],
  ],
  return: [
    ['Welcome back. There’s sunlight across the lower boards now.', 'С возвращением. Солнечная полоска уже на нижних досках.'],
    ['Hello again. This spot is just as pleasant in company.', 'Снова привет. Здесь и в компании так же приятно.'],
    ['The shadows are longer. We can watch them for a bit.', 'Тени удлинились. Можно немного за ними понаблюдать.'],
    ['Good to see you at the window again.', 'Рад снова видеть тебя у окна.'],
    ['You arrived just as the room found a comfortable silence.', 'Ты тут как раз в тот момент, когда комната затихла.'],
    ['There’s a fresh patch of light if you’d like it.', 'Появилось новое светлое пятно. Устраивайся, если хочешь.'],
    ['I was halfway through a pleasant pause. Shall we share it?', 'Я остановился на приятной паузе. Разделим её?'],
  ],
  bloom: [
    ['A flower knows when its moment has come.', 'Цветок сам знает, когда наступает его время.'],
    ['Let’s keep this bloom between the pages.', 'Сохраним это цветение между страницами.'],
  ],
  'new-leaf': [
    ['A new leaf. It found its moment all by itself.', 'Новый лист сам нашёл подходящий момент.'],
    ['There’s a little more green in the room today.', 'Сегодня в комнате стало чуть больше зелени.'],
    ['I think that pale edge could catch the morning light.', 'Думаю, этот светлый краешек будет ловить утреннее солнце.'],
    ['A new leaf seems like a good reason to put the kettle on.', 'Новый лист — хороший повод поставить чайник.'],
    ['I’m quietly delighted with this small development.', 'Я тихо рад этой маленькой перемене.'],
    ['Look how gently that new shape has opened.', 'Гляди, как мягко раскрылась новая форма.'],
    ['A small announcement from an otherwise unhurried plant.', 'Короткое объявление от обычно неспешного растения.'],
  ],
  visitor: {
    butterfly: [
      ['A butterfly. The light seems to have grown wings.', 'Бабочка. Будто у солнечного света выросли крылья.'],
      ['It’s a fine day to follow a butterfly with your eyes.', 'Хороший день, чтобы провожать бабочку взглядом.'],
    ],
    ladybug: [
      ['Hello, little walker. Make yourself comfortable.', 'Привет, маленькая путешественница. Устраивайся.'],
      ['A ladybug and a quiet sill. We make good neighbors.', 'Божья коровка и тихий подоконник. Хорошее соседство.'],
    ],
    dragonfly: [
      ['Well, that dragonfly certainly had somewhere to be.', 'Вот уж у стрекозы явно были срочные дела.'],
      ['Even a moment in a hurry can be beautiful.', 'Даже очень торопливое мгновение бывает красивым.'],
    ],
    firefly: [
      ['A pocketful of light, visiting on its own terms.', 'Крошечный огонёк, который сам выбрал, где побыть.'],
      ['Quiet light is still worth stopping for.', 'Ради тихого огонька тоже стоит остановиться.'],
    ],
    unknown: [
      ['A visitor. Let’s give them a moment to settle.', 'Гость. Дадим ему минутку освоиться.'],
      ['A small interruption can be rather pleasant.', 'Маленькое отвлечение бывает очень приятным.'],
    ],
  },
} as const satisfies PersonalityDialogue;

const spike = {
  greeting: [
    ['Hello. The sunny side is available. I checked.', 'Привет. Солнечная сторона свободна. Я проверил.'],
    ['Oh, it’s you. Fine. We can share the windowsill.', 'А, это ты. Ладно. Подоконник можем разделить.'],
    ['This is my quiet corner. As corners go, it’s a fine one.', 'Это мой тихий угол. Среди углов он вполне неплох.'],
    ['I was just standing here, which is a highly underrated skill.', 'Я как раз тут стоял. Сильно недооценённое умение.'],
    ['Come in. The sunlight is behaving itself for once.', 'Заходи. Солнечный свет сегодня на удивление сговорчивый.'],
    ['Hi. I’d wave, but the silhouette already does a lot.', 'Привет. Помахал бы, но и силуэт за меня многое говорит.'],
    ['Hello from a very practical plant in a very comfortable pot.', 'Привет от весьма практичного растения в весьма удобном горшке.'],
  ],
  touch: {
    touch: [
      ['That was pleasantly careful. Good technique.', 'На удивление аккуратно. Хорошая техника.'],
      ['All right, I’ll admit that felt nice.', 'Ладно, признаю: было приятно.'],
    ],
    joy: [
      ['Ha. You’ve got me smiling at the window.', 'Хм. Из-за тебя теперь улыбаюсь в окно.'],
      ['That perked me right up. Unexpectedly effective.', 'Вот это меня взбодрило. Неожиданно действенно.'],
    ],
    laughing: [
      ['A cactus can laugh, apparently. Who knew?', 'Кактус, оказывается, тоже умеет смеяться. Кто бы знал?'],
      ['That tickle took me by surprise. I’ll allow the giggle.', 'Эта щекотка застала меня врасплох. Уж ладно, посмеюсь.'],
    ],
    annoyed: [
      ['A little room, please. I like my elbows clear.', 'Чуть больше места, пожалуйста. Я люблю свободу для локтей.'],
      ['Give me a beat to get my bearings.', 'Дай мне секунду, чтобы прийти в себя.'],
    ],
  },
  care: [
    ['Soil first. That’s how a sensible visit starts.', 'Сначала грунт. Так начинается разумный визит.'],
    ['If it’s still damp, the watering can is perfectly fine where it is.', 'Если грунт ещё влажный, лейке и на полке отлично.'],
    ['A check is useful on its own. Good work.', 'Проверка сама по себе полезна. Хорошая работа.'],
    ['You took a look before deciding. I respect a method.', 'Ты сначала осмотрелся. Уважаю подход.'],
    ['Leaving it to dry a little longer can be the right call.', 'Иногда правильный ход — дать грунту ещё чуть-чуть подсохнуть.'],
    ['That was thorough enough for a plant with standards.', 'Достаточно основательно для растения с принципами.'],
    ['A detailed report has a place. So does a simple observation.', 'Подробному отчёту есть место. Простому наблюдению тоже.'],
  ],
  photo: [
    ['I have one reliable angle. The other angles are also me.', 'У меня один проверенный ракурс. На остальных, впрочем, тоже я.'],
    ['Try to get my good side and my reasonably good side.', 'Постарайся захватить мою удачную сторону и более-менее удачную.'],
    ['The camera can take a picture. I can remain unimpressed.', 'Камера может снять меня. Я вправе остаться невпечатлённым.'],
    ['A picture for the album? I suppose that’s practical.', 'Снимок в альбом? В принципе, практично.'],
    ['I prepared for this by standing still all morning.', 'Готовился к этому: простоял неподвижно всё утро.'],
    ['The lighting is fine. Please tell the pot I said so.', 'Свет нормальный. Передай горшку, что я так сказал.'],
    ['That’s good evidence of how much sunlight I’ve been sitting in.', 'Хорошее доказательство того, сколько солнца мне тут достаётся.'],
  ],
  accessory: [
    ['You’ve upgraded my look. I shall inspect it at my leisure.', 'Ты обновил мне образ. Осмотрю его в свободное время.'],
    ['A useful flourish, as flourishes go.', 'Вполне уместная деталь, если уж брать детали.'],
    ['I don’t mind the new look. That is a genuine compliment.', 'Новый образ мне вполне подходит. Это искренний комплимент.'],
    ['The pot is putting considerable effort into looking smart.', 'Горшок прилагает заметные усилия, чтобы выглядеть нарядно.'],
    ['Hmm. That looks better than I planned to admit.', 'Хм. Это выглядит лучше, чем я намеревался признать.'],
    ['The adjustment passes inspection. Carry on.', 'Перемена прошла проверку. Можно продолжать.'],
    ['Alright. I can coexist with a little ornamentation.', 'Ладно. С небольшим украшением я уживусь.'],
  ],
  return: [
    ['Back again? The sill is still structurally sound.', 'Снова здесь? Подоконник по-прежнему конструктивно надёжен.'],
    ['Oh, hello. I suppose the light is better with company.', 'О, привет. Пожалуй, в компании свет приятнее.'],
    ['Welcome back. The corner passed its afternoon inspection.', 'С возвращением. Угол прошёл дневной осмотр.'],
    ['There’s room next to me. A perfectly reasonable amount.', 'Рядом со мной есть место. Вполне разумное количество.'],
    ['You’re just in time to admire a very steady patch of shade.', 'Самое время полюбоваться весьма устойчивой тенью.'],
    ['Here we are again. The view is holding up nicely.', 'Вот мы и снова здесь. Вид держится на редкость хорошо.'],
    ['Good to see you. The floorboard only squeaks on the left.', 'Рад тебя видеть. Половица скрипит только слева.'],
  ],
  bloom: [
    ['A flower! My opening night!', 'Цветок! Сегодня моя премьера!'],
    ['Did you save my grand entrance?', 'Мой выход записан в дневник?'],
  ],
  'new-leaf': [
    ['New growth. Clearly my plan of standing still is working.', 'Новый прирост. Похоже, мой план стоять на месте работает.'],
    ['Well, look at that. A new green bit with excellent posture.', 'Вот так штука. Новая зелёная деталь с отличной осанкой.'],
    ['I see we have a small update to the overall silhouette.', 'Вижу, у общего силуэта небольшое обновление.'],
    ['I’m quietly pleased with this development. Decent work.', 'Я тихо доволен этой переменой. Достойная работа.'],
    ['The new growth seems to have arrived without making a fuss.', 'Новый росток появился, похоже, совсем без шума.'],
    ['We should save this angle. There really is something new here.', 'Сохраним этот ракурс. Здесь и правда есть кое-что новое.'],
    ['A bit more green is a solid result for an ordinary morning.', 'Чуть больше зелени — солидный итог обычного утра.'],
  ],
  visitor: {
    butterfly: [
      ['I wonder where that butterfly keeps all the bright colors.', 'Интересно, где эта бабочка хранит все яркие цвета.'],
      ['It’s a butterfly. I’ll be civil and give it room.', 'Это бабочка. Буду вежливым и дам ей место.'],
    ],
    ladybug: [
      ['A ladybug. About the right size for this neighborhood.', 'Божья коровка. Для этих мест размер что надо.'],
      ['That little ladybug looks like good company to me.', 'По-моему, такая крохотная божья коровка — отличная компания.'],
    ],
    dragonfly: [
      ['A little less rushing near the pot, please.', 'Поменьше спешки рядом с горшком, пожалуйста.'],
      ['Quite an entrance, dragonfly. Give me a second.', 'Вот это выход, стрекоза. Дай мне секунду.'],
    ],
    firefly: [
      ['A very small light. It can stay right there.', 'Совсем маленький огонёк. Пусть остаётся прямо здесь.'],
      ['I admit that firefly makes the evening nicer.', 'Признаю, со светлячком вечер стал приятнее.'],
    ],
    unknown: [
      ['A visitor. They can use the other end of the sill.', 'Гость. Для него свободен другой край подоконника.'],
      ['Small guest, comfortable distance. Fine arrangement.', 'Маленький гость, удобное расстояние. Недурное устройство.'],
    ],
  },
} as const satisfies PersonalityDialogue;

const bella = {
  greeting: [
    ['Darling, the window light is doing wonders for this entrance.', 'Дорогуша, этот выход при свете из окна просто восхитителен.'],
    ['Welcome! I’ve saved the brightest part of the room for us.', 'Привет! Самое светлое место комнаты я приберегла для нас.'],
    ['Oh, hello! One moment, I’m arranging my petals.', 'О, привет! Одну секунду, я поправляю лепестки.'],
    ['The sill is a stage today. There’s room for two.', 'Сегодня подоконник — сцена. Места хватит нам обеим.'],
    ['You arrived exactly as my petals caught the light.', 'Ты как раз вовремя: мои лепестки поймали свет.'],
    ['Hello! The opening act was a rather lovely breeze.', 'Привет! На разогреве выступал чудесный ветерок.'],
    ['I do hope you like the atmosphere. I arranged it myself.', 'Надеюсь, тебе нравится атмосфера. Я сама её устроила.'],
  ],
  touch: {
    touch: [
      ['Oh, that’s lovely. Let’s keep it soft, sweetheart.', 'Ах, как приятно. Давай так же мягко, милый мой.'],
      ['Quiet applause suits me every bit as well.', 'Тихие аплодисменты мне тоже очень идут.'],
    ],
    joy: [
      ['Lovely! I can feel the smile reach every petal.', 'Восхитительно! Улыбка добралась до каждого лепестка.'],
      ['A perfect little touch. Consider me thoroughly charmed.', 'Идеальное касание. Я совершенно очарована.'],
    ],
    laughing: [
      ['Ah! You found the ticklish spot. What an entrance!', 'Ай! Ты нашёл щекотное место. Какой эффектный выход!'],
      ['Now I’m giggling. Give me a second to look composed.', 'Теперь я хихикаю. Секунду, сейчас приму серьёзный вид.'],
    ],
    annoyed: [
      ['Brief intermission, please. My petals need a beat.', 'Короткий антракт, пожалуйста. Лепесткам нужна передышка.'],
      ['A moment of space. I’ll compose myself.', 'Минутку пространства. Сейчас соберусь.'],
    ],
  },
  care: [
    ['A graceful first step: check the soil.', 'Изящный первый шаг: проверить грунт.'],
    ['If it’s damp, the watering can can wait in the wings.', 'Если грунт влажный, лейка может подождать за кулисами.'],
    ['Good observation deserves its own little bow.', 'Такое внимательное наблюдение заслуживает отдельного поклона.'],
    ['The soil gets its moment in the spotlight today.', 'Сегодня свой момент под софитами достался грунту.'],
    ['Sometimes the best scene is just a quiet check-in.', 'Иногда самая удачная сцена — простая проверка.'],
    ['I appreciate the pause you took to look closely.', 'Мне приятно, что ты нашёл время присмотреться.'],
    ['Waiting can be beautifully timed care.', 'Вовремя подождать — тоже красивый способ позаботиться.'],
  ],
  photo: [
    ['A close-up? I thought you’d never ask.', 'Крупный план? Я думала, ты уже не спросишь.'],
    ['My petals are ready for their editorial debut.', 'Мои лепестки готовы к дебюту на обложке.'],
    ['The window has agreed to be my lighting assistant.', 'Окно согласилось стать моим осветителем.'],
    ['One portrait for the album, and perhaps a tiny ovation.', 'Один портрет для альбома и, возможно, крошечная овация.'],
    ['Let’s capture that exact shade of pink.', 'Давай поймаем именно этот оттенок розового.'],
    ['The whole frame just found its angle, darling.', 'Кажется, весь кадр только что нашёл свой ракурс.'],
    ['I consider holding still a form of performance.', 'Умение замереть я считаю разновидностью сценического искусства.'],
  ],
  accessory: [
    ['This is very nearly a costume change. I approve.', 'Это почти смена сценического костюма. Одобряю.'],
    ['A tiny detail with excellent dramatic timing.', 'Маленькая деталь появилась в самый эффектный момент.'],
    ['Let me turn a little. It looks different from the other side.', 'Дай мне повернуться. С другой стороны это выглядит иначе.'],
    ['I have a new look, and the same favorite spotlight.', 'Образ новый, а любимый софит всё тот же.'],
    ['The mirror says it suits me. The mirror is quite right.', 'Зеркало говорит, что мне идёт. Зеркало совершенно право.'],
    ['That little touch of style will do nicely for tonight.', 'Этой стильной мелочи на сегодняшний вечер вполне хватит.'],
    ['I’ll give the new look a quiet reading before its premiere.', 'Перед премьерой мне надо немного освоиться в новом образе.'],
  ],
  return: [
    ['Welcome back! The next scene was just about to begin.', 'С возвращением! Следующая сцена как раз собиралась начаться.'],
    ['There you are. This light deserves company.', 'А вот и ты. Такой свет заслуживает компании.'],
    ['We meet again, right on the sunny side of the set.', 'Снова встречаемся на солнечной стороне площадки.'],
    ['The scene has a slightly different color now. Come look.', 'Сцена теперь чуть другого цвета. Иди посмотри.'],
    ['A lovely moment to make another entrance.', 'Прекрасное мгновение для ещё одного выхода.'],
    ['Hello again. I’m trying the late-afternoon version of myself.', 'Снова привет. Примеряю на себя образ позднего дня.'],
    ['Good to see you. I have room for one more chair.', 'Рада тебя видеть. Здесь найдётся место ещё для одного кресла.'],
  ],
  bloom: [
    ['A bloom. Yes, I have a soft side.', 'Цветение. Ладно, я тоже бываю нежным.'],
    ['Even my spines are proud of that flower.', 'Даже колючки гордятся этим цветком.'],
  ],
  'new-leaf': [
    ['An entrance from my newest leaf, ladies and gentlemen!', 'Дамы и господа, на сцене мой новый лист!'],
    ['That little green debut deserves a picture of its own.', 'Этому зелёному дебюту нужен отдельный кадр.'],
    ['I do hope the new leaf inherited my flair.', 'Надеюсь, новому листу передалось моё чувство стиля.'],
    ['Fresh green looks so good beside the orchid pink.', 'Свежая зелень чудесно смотрится рядом с розовыми лепестками.'],
    ['A new leaf! I’m calling this a very successful rehearsal.', 'Новый лист! Объявляю репетицию крайне успешной.'],
    ['There’s another shape here to catch the spotlight.', 'Теперь здесь есть ещё одна форма, которая поймает свет.'],
    ['A small debut is still a debut. Bravo, little leaf.', 'Маленький дебют — тоже дебют. Браво, малыш.'],
  ],
  visitor: {
    butterfly: [
      ['A butterfly in wings like those? We must be sharing a costume designer.', 'Бабочка с такими крыльями? Наверное, у нас один художник по костюмам.'],
      ['Darling, that butterfly makes a wonderful duet partner.', 'Дорогуша, из этой бабочки вышла чудесная партнёрша по дуэту.'],
    ],
    ladybug: [
      ['Look at those polka dots. This ladybug has impeccable taste.', 'Посмотри на этот горошек. У божьей коровки безупречный вкус.'],
      ['A tiny guest in red. The whole stage just got livelier.', 'Крошечная гостья в красном. На сцене сразу стало веселее.'],
    ],
    dragonfly: [
      ['That dragonfly is rehearsing a very intricate entrance.', 'Стрекоза репетирует очень хитрый выход.'],
      ['I wonder if the dragonfly counts beats for those turns.', 'Интересно, стрекоза отсчитывает такты перед такими поворотами?'],
    ],
    firefly: [
      ['Oh! The firefly brought its own little spotlight.', 'Ой! Светлячок принёс собственный крошечный софит.'],
      ['What lovely lighting from such a tiny guest.', 'Какой красивый свет от такого крошечного гостя.'],
    ],
    unknown: [
      ['A guest! Quick, give them a comfortable spot.', 'Гость! Скорее найдём ему уютное местечко.'],
      ['I’m delighted to share the scene for a moment.', 'С радостью разделю сцену на минутку.'],
    ],
  },
} as const satisfies PersonalityDialogue;

const montiVisitors = {
  butterfly: [
    ['You can borrow a patch of leaf, butterfly.', 'Бабочка, можешь занять кусочек листа.'],
    ['A butterfly picked the seat with the good light.', 'Бабочка выбрала место с самым удачным светом.'],
  ],
  ladybug: [
    ['I wonder how far that ladybug intends to walk.', 'Любопытно, далеко ли собралась эта божья коровка.'],
    ['Those little red dots have my full attention.', 'Эти маленькие красные точки завладели всем моим вниманием.'],
  ],
  dragonfly: [
    ['Oh! That dragonfly surprised even my newest leaf.', 'Ой! Стрекоза удивила даже мой самый новый лист.'],
    ['What a speedy little landing, dragonfly!', 'Какая стремительная посадка, стрекоза!'],
  ],
  firefly: [
    ['A firefly! There’s a tiny festival on the sill.', 'Светлячок! На подоконнике крошечный праздник.'],
    ['The evening has a new favorite spark.', 'У вечера появилась новая любимая искорка.'],
  ],
} as const satisfies Record<VisitorKind, readonly Pair[]>;

export const nativeDialogues: Record<ScriptedCharacter, PersonalityDialogue> = { fred, bella, spike, sana, ivy, zizi, lily, arlo, curly, gera };

type ScriptedLine = DialogueLine & { emotion?: Emotion };
type Selection = {
  character: CharacterId;
  personality: PersonalityId;
  context: DialogueContext;
  recent: readonly string[];
  entropy: number;
  emotion?: Emotion;
  visitorKind?: VisitorKind;
};

function pick<T extends DialogueLine>(lines: readonly T[], recent: readonly string[], entropy: number): T {
  const used = recent.filter((id) => lines.some((line) => line.id === id));
  const fresh = lines.filter((line) => !used.includes(line.id));
  const keep = Math.min(4, lines.length - 1);
  const protectedIds = keep > 0 ? used.slice(-keep) : [];
  const pool = fresh.length ? fresh : lines.filter((line) => !protectedIds.includes(line.id));
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(entropy * pool.length)));
  return pool[index];
}

function makeLines(id: string, pairs: readonly Pair[]) {
  return pairs.map(([en, ru], index) => ({ id: `${id}-${index + 1}`, en, ru }));
}

export function selectPersonalityLine({ character, personality, context, recent, entropy, emotion, visitorKind }: Selection): ScriptedLine | null {
  if (personality === 'cheerful') {
    const matching = cheerfulDialogue.filter((line) => line.context === context && (
      context === 'touch' ? line.emotion === emotion : context !== 'visitor' || line.visitorKind === visitorKind
    ));
    if (matching.length) return pick(matching, recent, entropy);
  }

  if (context === 'idle') return null;
  if (character === 'monti') {
    return context === 'visitor' && visitorKind
      ? pick(makeLines(`monti-visitor-${visitorKind}`, montiVisitors[visitorKind]), recent, entropy)
      : chooseLine(context, recent, entropy, emotion);
  }

  const profile = nativeDialogues[character];
  if (context === 'touch') {
    const mood = emotion === 'joy' || emotion === 'laughing' || emotion === 'annoyed' ? emotion : 'touch';
    return pick(makeLines(`${character}-touch-${mood}`, profile.touch[mood]), recent, entropy);
  }
  if (context === 'visitor') {
    const guest = visitorKind ?? 'unknown';
    return pick(makeLines(`${character}-visitor-${guest}`, profile.visitor[guest]), recent, entropy);
  }
  return pick(makeLines(`${character}-${context}`, profile[context]), recent, entropy);
}
