import type { Avatar } from './api';
import type { OnlineLanguage } from './copy';

type Phase = 'received' | 'equipped';
type Reaction = Record<OnlineLanguage, Record<Phase, string>>;

const items: Record<string, Reaction> = {
  badge_star: {
    en: { received: 'A little piece of the sky for me!', equipped: 'This star suits me. Take a look!' },
    ru: { received: 'У меня теперь есть своя звёздочка!', equipped: 'Мне идёт эта звезда. Посмотрите!' },
  },
  badge_moon: {
    en: { received: 'A pocket-sized moon. I’ll keep it close.', equipped: 'Look, I brought my own moonlight.' },
    ru: { received: 'Месяц размером с ладошку! Буду беречь его.', equipped: 'Смотрите, у меня теперь свой лунный свет.' },
  },
  badge_friendship: {
    en: { received: 'Two little leaves. I think one of them is you!', equipped: 'The two leaves are together right here with me.' },
    ru: { received: 'Два листочка. Кажется, один из них про тебя!', equipped: 'Теперь эти два листочка всегда рядом со мной.' },
  },
  pot_clay: {
    en: { received: 'Warm clay. It looks like home already.', equipped: 'This pot feels like it was made for me.' },
    ru: { received: 'Тёплая глина. Как будто уже дома!', equipped: 'Будто этот горшок сделали специально для меня.' },
  },
  pot_sage: {
    en: { received: 'This glaze looks like the garden after rain.', equipped: 'Look how the green glaze brings out my leaves!' },
    ru: { received: 'Глазурь цвета сада после дождя. Красота!', equipped: 'Смотрите, как зелёная глазурь оттеняет мои листья!' },
  },
  pot_sun: {
    en: { received: 'It looks like someone bottled the afternoon sun.', equipped: 'Even my pot is smiling now.' },
    ru: { received: 'Будто кто-то поймал в горшок полуденное солнце.', equipped: 'Теперь даже мой горшок улыбается.' },
  },
  room_sun: {
    en: { received: 'Some sunlight for my favorite corner!', equipped: 'The whole room is warm and golden. Come in!' },
    ru: { received: 'Немного солнца для моего любимого уголка!', equipped: 'У меня тут стало тепло и золотисто. Заходите!' },
  },
  room_rose: {
    en: { received: 'What a soft rosy glow. Let’s keep it a little longer.', equipped: 'It feels like sunset in here. I think I’ll stay a while.' },
    ru: { received: 'Какой нежный розовый свет. Пусть побудет ещё немного.', equipped: 'У меня в комнате теперь свой закат. Побуду здесь подольше.' },
  },
  room_jungle: {
    en: { received: 'Such deep greens. I can almost hear leaves rustling.', equipped: 'My little room feels like the middle of a forest.' },
    ru: { received: 'Сколько зелени! Кажется, я уже слышу шелест листьев.', equipped: 'Мой уголок теперь похож на настоящий лес.' },
  },
  thanks: {
    en: { received: 'A thank-you card! I’ll keep it where I can see it.', equipped: 'Now I have a lovely way to say thank you.' },
    ru: { received: 'Открытка с благодарностью! Поставлю её на видное место.', equipped: 'Теперь я тоже могу сказать спасибо красиво.' },
  },
  leaf: {
    en: { received: 'A whole card for one little leaf. How lovely!', equipped: 'I know what to send when someone grows a new leaf.' },
    ru: { received: 'Целая открытка в честь одного листочка. Как приятно!', equipped: 'Теперь знаю, что отправить другу в честь нового листочка.' },
  },
  bloom: {
    en: { received: 'A flower that will look just as lovely tomorrow!', equipped: 'I’ll save this design for someone’s first bloom.' },
    ru: { received: 'Вот цветок, который и завтра будет таким же красивым!', equipped: 'Приберегу этот рисунок для чьего-нибудь первого цветения.' },
  },
  sunshine: {
    en: { received: 'A little sunshine came all the way to my mailbox.', equipped: 'I’ll send these sunny colors to a friend.' },
    ru: { received: 'Ко мне в почту добрался солнечный лучик!', equipped: 'Отправлю эти солнечные краски кому-нибудь из друзей.' },
  },
  birthday: {
    en: { received: 'A tiny birthday cake on paper. What a treat!', equipped: 'Now I’m ready for the next birthday in the garden.' },
    ru: { received: 'Маленький тортик на бумаге. Вот это угощение!', equipped: 'Теперь я готов к следующему дню рождения в саду.' },
  },
};

const plantLines: Partial<Record<Avatar, Partial<Record<string, Partial<Reaction>>>>> = {
  sana: {
    badge_star: {
      ru: { received: 'Звезда. Смотри, как ровно лежит на ладони.', equipped: 'Теперь у моей стойки есть ориентир.' },
      en: { received: 'A star. See how still it rests?', equipped: 'Something to focus on as I stand tall.' },
    },
    badge_moon: {
      ru: { received: 'Тихий месяц к вечернему чаю.', equipped: 'При таком свете легко считать вдохи.' },
      en: { received: 'A quiet moon for evening tea.', equipped: 'It’s easy to count breaths in this light.' },
    },
    badge_friendship: {
      ru: { received: 'Два листа на одной ветке.', equipped: 'Вместе проще держать равновесие.' },
      en: { received: 'Two leaves sharing a branch.', equipped: 'Balancing is easier with a friend.' },
    },
  },
  ivy: {
    badge_star: {
      ru: { received: 'Звезда! Сыграем в прятки?', equipped: 'Как ни прячь, из-за листа всё равно сияет!' },
      en: { received: 'A star! Hide and seek?', equipped: 'I hid it under a leaf. Still shining!' },
    },
    badge_moon: {
      ru: { received: 'О! Кто-то откусил кусочек луны!', equipped: 'Оставлю месяц рядом с бантом. Секрет!' },
      en: { received: 'Oh! Someone took a bite of the moon!', equipped: 'I’ll hide it by my bow. Our secret!' },
    },
    badge_friendship: {
      ru: { received: 'Ага, у меня появился сообщник!', equipped: 'Два листочка. Кто из нас придумал шалость?' },
      en: { received: 'Aha! An accomplice!', equipped: 'Two leaves. Guess who planned the prank?' },
    },
  },
  zizi: {
    badge_star: {
      ru: { received: 'Звезда первым классом!', equipped: 'Прошу заметить, теперь мой вагон пятизвёздочный.' },
      en: { received: 'A star travelling first class!', equipped: 'My carriage is now a five-star establishment.' },
    },
    badge_moon: {
      ru: { received: 'Посылка из ночного экспресса.', equipped: 'Луна при мне. Можем отправляться.' },
      en: { received: 'A parcel from the night express.', equipped: 'Moon on board. All aboard!' },
    },
    badge_friendship: {
      ru: { received: 'Билет на двоих, как любезно!', equipped: 'Буду беречь для вас место у окна.' },
      en: { received: 'A ticket for two. How kind!', equipped: 'I’ll save you the window seat.' },
    },
  },
  lily: {
    badge_star: {
      ru: { received: 'Слышишь? Звезда звенит в до мажоре.', equipped: 'С ней мой вальс стал чуть звонче.' },
      en: { received: 'Listen! The star rings in C major.', equipped: 'My waltz sounds brighter already.' },
    },
    badge_moon: {
      ru: { received: 'Луна… Я уже слышу первые ноты.', equipped: 'Сегодня играю для тебя ноктюрн.' },
      en: { received: 'The moon… I hear the first notes.', equipped: 'Tonight I’ll play a nocturne for you.' },
    },
    badge_friendship: {
      ru: { received: 'Две партии для одного рояля!', equipped: 'Я сыграю мелодию, а ты подхватишь?' },
      en: { received: 'Two parts for one piano!', equipped: 'I’ll play the melody. Will you join me?' },
    },
  },
  arlo: {
    badge_star: {
      ru: { received: 'О, путеводная звезда!', equipped: 'Теперь и ночью найду дорогу к тебе.' },
      en: { received: 'A guiding star!', equipped: 'Now I can find you even in the dark.' },
    },
    badge_moon: {
      ru: { received: 'Нашёлся пропавший кусочек неба!', equipped: 'Месяц на месте. Вперёд, за перевал!' },
      en: { received: 'The missing piece of sky!', equipped: 'Moon in position. Over the ridge we go!' },
    },
    badge_friendship: {
      ru: { received: 'Второй участник экспедиции найден!', equipped: 'За следующий каньон пойдём вдвоём.' },
      en: { received: 'Expedition partner found!', equipped: 'We’ll cross the next canyon together.' },
    },
  },
  curly: {
    badge_star: {
      ru: { received: 'Ух ты, трафарет для звёзд!', equipped: 'Кто бы знал, что мне так идёт золото!' },
      en: { received: 'A stencil for painting stars!', equipped: 'Who knew gold was my color?' },
    },
    badge_moon: {
      ru: { received: 'Кисточка сама рисует полумесяц!', equipped: 'У меня теперь самая лунная кудряшка.' },
      en: { received: 'My brush is drawing crescents on its own!', equipped: 'One of my curls just caught the moon.' },
    },
    badge_friendship: {
      ru: { received: 'Наш портрет в двух мазках!', equipped: 'Повешу на видном месте. Выставка открыта!' },
      en: { received: 'Our portrait in two brushstrokes!', equipped: 'Pride of place. The exhibition is open!' },
    },
  },
  fred: {
    badge_friendship: {
      en: { received: 'Two leaves together. That’s a gift worth ringing my little bell for!', equipped: 'Two leaves, one badge. It’s even better when a friend picked it.' },
      ru: { received: 'Два листочка вместе. Ради такого подарка стоит позвонить в мой колокольчик!', equipped: 'Два листочка на одном значке. Особенно приятно, что его выбрал друг.' },
    },
    badge_star: {
      en: { received: 'A star! I’ll polish my glasses for this occasion.', equipped: 'This star suits me, doesn’t it?' },
      ru: { received: 'Звезда! По такому случаю стоит протереть очки.', equipped: 'Мне идёт эта звезда, правда?' },
    },
    badge_moon: {
      en: { received: 'A tiny moon to read by. Come sit with me!', equipped: 'Even my glasses are catching the moonlight.' },
      ru: { received: 'Маленький месяц для чтения. Садитесь рядом!', equipped: 'От этого месяца даже очки заблестели.' },
    },
  },
  bella: {
    badge_friendship: {
      en: { received: 'Look, a pair of leaves to keep my flowers company.', equipped: 'My flowers have two new friends, and so do I.' },
      ru: { received: 'Посмотрите, два листочка составят компанию моим цветам.', equipped: 'У моих цветов теперь два новых друга. И у меня тоже.' },
    },
    badge_star: {
      en: { received: 'A star for my petals! What a lovely surprise.', equipped: 'There’s a star tucked beside my flowers. I like it there.' },
      ru: { received: 'Звёздочка для моих лепестков! Какой милый сюрприз.', equipped: 'У моих цветков теперь есть звёздочка. Мне нравится.' },
    },
    badge_moon: {
      en: { received: 'Look how gently this little moon shines.', equipped: 'The moonlight looks lovely with my petals.' },
      ru: { received: 'Посмотрите, как мягко светится этот месяц.', equipped: 'Лунный свет так красиво ложится на мои лепестки!' },
    },
    room_rose: {
      en: { received: 'That sunset pink is as soft as one of my petals.', equipped: 'It looks like sunset has stopped by to visit.' },
      ru: { received: 'У этого розового света цвет моих лепестков.', equipped: 'Как будто розовый закат заглянул ко мне в гости.' },
    },
  },
  spike: {
    badge_friendship: {
      en: { received: 'Leaves on my cactus? I’ll make an exception for a friend.', equipped: 'A pair of leaves on these spikes. That’s what I call friendship.' },
      ru: { received: 'Листья на кактусе? Для друга я готов сделать исключение.', equipped: 'Два листочка среди колючек. Вот что я называю дружбой.' },
    },
    badge_star: {
      en: { received: 'It has points, too! I think we’ll get along.', equipped: 'Spikes and points. This star gets me.' },
      ru: { received: 'У неё тоже есть острые лучики! Мы поладим.', equipped: 'Колючки и острые лучики. Вот звезда, которая меня понимает.' },
    },
    badge_moon: {
      en: { received: 'I’ll be gentle. The moon doesn’t need extra holes.', equipped: 'It sits right between my spikes. Perfect fit.' },
      ru: { received: 'Буду осторожнее. Луне новые дырочки ни к чему.', equipped: 'Уместился прямо между колючками. Как тут и был.' },
    },
    pot_sun: {
      en: { received: 'A sunny pot for a cactus? Excellent match.', equipped: 'I feel right at home in this sunshine.' },
      ru: { received: 'Солнечный горшок для кактуса? Отличная пара.', equipped: 'В этом солнечном горшке я как дома.' },
    },
  },
  monti: {
    badge_friendship: {
      en: { received: 'Have you seen? These two leaves lean toward each other.', equipped: 'My biggest leaf finally has a matching pair to look after.' },
      ru: { received: 'Видели? Эти два листочка тянутся друг к другу.', equipped: 'Теперь у моего самого большого листа есть два маленьких подопечных.' },
    },
    badge_star: {
      en: { received: 'A star! One of my big leaves can keep it safe.', equipped: 'My biggest leaf has its own spotlight now.' },
      ru: { received: 'Звезда! Спрячу её под большим листом, чтобы не потерять.', equipped: 'У моего самого большого листа теперь своя звезда.' },
    },
    badge_moon: {
      en: { received: 'A crescent just the size of the curve in my leaf!', equipped: 'My leaves make a nice little frame for the moon.' },
      ru: { received: 'Месяц точь-в-точь как выемка на моём листе!', equipped: 'Мои листья получились красивой рамкой для месяца.' },
    },
    room_jungle: {
      en: { received: 'It feels wonderfully leafy in here already.', equipped: 'Just look at all that green! My leaves fit right in.' },
      ru: { received: 'Этот лес я уже люблю. Столько листьев вокруг!', equipped: 'Сколько зелени! Мои листья здесь как дома.' },
    },
  },
  gera: {
    badge_star: {
      ru: { received: 'Ой, какая звёздочка! Поставлю на кухонную полку.', equipped: 'Сияет прямо над красными цветами.' },
      en: { received: 'A little star! I’ll put it on the kitchen shelf.', equipped: 'It shines right above my red flowers.' },
    },
    badge_moon: {
      ru: { received: 'Вот и месяц заглянул к нам на кухню!', equipped: 'Будто луна присела у окна.' },
      en: { received: 'The moon has dropped by the kitchen!', equipped: 'It looks as though the moon has settled by the window.' },
    },
    badge_friendship: {
      ru: { received: 'Спасибо! На этой кухне тебе всегда найдётся место.', equipped: 'Повешу у стола, где мы обычно болтаем.' },
      en: { received: 'Thank you! There’s always a seat for you in this kitchen.', equipped: 'I’ll hang it by the table where we like to chat.' },
    },
  },
};

const fallback: Record<OnlineLanguage, Record<Phase, Record<Avatar, string>>> = {
  en: {
    received: { fred: 'I think this deserves a moment on my favorite shelf.', bella: 'How lovely! I’ll keep it with my favorite things.', spike: 'A surprise for me? You really know your cactus.', monti: 'I’m so happy I could unfurl another leaf.',
      sana: 'I’ll set it beside me. There’s room by my tallest leaf.',
      ivy: 'A gift! Which shelf can I reach first?',
      zizi: 'I’ll keep it safe beside my favorite leaf.',
      lily: 'How thoughtful. I know a quiet spot for it.',
      arlo: 'I’ve cleared some sunny space for this.',
      curly: 'All my little shoots are waving thank you!',
      gera: 'How lovely! I’ll make room for it beside the teapot.',
    },
    equipped: { fred: 'I rather like this new look.', bella: 'Look at me! It feels just right.', spike: 'A little change looks good on these spikes.', monti: 'I’m making room for this with my biggest leaf.',
      sana: 'It suits my upright leaves.',
      ivy: 'Look, now my vines have something to frame!',
      zizi: 'It fits right in beside my glossy leaves.',
      lily: 'It gives my favorite corner just the right touch.',
      arlo: 'That looks good in the sunlight.',
      curly: 'I’ll move a little so you can see it!',
      gera: 'It looks right at home by the kitchen window.',
    },
  },
  ru: {
    received: { fred: 'Такой подарок заслуживает места на моей любимой полке.', bella: 'Какая прелесть! Поставлю рядом с любимыми вещами.', spike: 'Это мне? Хорошо же вы знаете своего кактуса.', monti: 'Я так рад, что хоть новый лист разворачивай!',
      sana: 'Поставлю рядом с самым высоким листом. Там как раз есть место.',
      ivy: 'Подарок! До какой полки я дотянусь первой?',
      zizi: 'Поставлю рядом с любимым листом. Там подарок будет в целости.',
      lily: 'Как мило. Я знаю тихое местечко для подарка.',
      arlo: 'Я освободил для подарка место на солнышке.',
      curly: 'Все мои побеги машут тебе в знак благодарности!',
      gera: 'Какая прелесть! Найду для подарка место рядом с чайником.',
    },
    equipped: { fred: 'Мне очень нравится мой новый вид.', bella: 'Посмотрите! Как будто это всегда было моим.', spike: 'Моим колючкам пошла эта обновка.', monti: 'Подниму самый большой лист, чтобы всё было видно.',
      sana: 'С моими прямыми листьями хорошо сочетается.',
      ivy: 'Смотри, мои плети теперь как рамка!',
      zizi: 'С моими блестящими листьями хорошо смотрится.',
      lily: 'В моём любимом уголке как раз этого не хватало.',
      arlo: 'Как хорошо это выглядит на солнышке.',
      curly: 'Слегка отодвинусь, чтобы было лучше видно!',
      gera: 'Как будто всегда стояло на кухонном окне.',
    },
  },
};

export function giftReaction(avatar: Avatar, itemId: string, phase: Phase, language: OnlineLanguage): string {
  const key = itemId.replace(/^card_/, '');
  return plantLines[avatar]?.[key]?.[language]?.[phase] ?? items[key]?.[language]?.[phase]
    ?? fallback[language][phase][avatar];
}
