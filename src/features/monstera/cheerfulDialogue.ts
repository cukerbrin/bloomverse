import type { Emotion, DialogueContext } from './types';
import type { VisitorKind } from './visitors';

export type CheerfulLine = {
  id: string; context: DialogueContext; emotion: Emotion; en: string; ru: string; visitorKind?: VisitorKind;
};

// Fifty authored, localized lines. Context and emotion keep jokes relevant to the moment.
export const cheerfulDialogue: readonly CheerfulLine[] = [
  {
    "id": "cheerful-01",
    "context": "greeting",
    "emotion": "greeting",
    "ru": "Привет! Устраивайся. Лучшее место у окна уже занято мной.",
    "en": "Hello! Make yourself at home. I called dibs on the window seat."
  },
  {
    "id": "cheerful-02",
    "context": "greeting",
    "emotion": "joy",
    "ru": "О, компания! А я тут развлекаю горшок. Он пока не смеётся.",
    "en": "Oh, company! I’ve been entertaining the pot. Tough crowd."
  },
  {
    "id": "cheerful-03",
    "context": "greeting",
    "emotion": "laughing",
    "ru": "Заходи! У нас тут зелено и подозрительно уютно.",
    "en": "Come in! It’s green and suspiciously cozy in here."
  },
  {
    "id": "cheerful-04",
    "context": "greeting",
    "emotion": "greeting",
    "ru": "Привет! Сегодня в программе — я. И немного я с другого ракурса.",
    "en": "Hello! Today’s programme features me. And me from another angle."
  },
  {
    "id": "cheerful-05",
    "context": "return",
    "emotion": "joy",
    "ru": "С возвращением! Декорации прежние, артист на месте.",
    "en": "Welcome back! Same scenery, your performer is here."
  },
  {
    "id": "cheerful-06",
    "context": "return",
    "emotion": "greeting",
    "ru": "О, снова вместе! У меня тут накопилось ровно ничего срочного.",
    "en": "Together again! I have exactly zero urgent matters to report."
  },
  {
    "id": "cheerful-07",
    "context": "return",
    "emotion": "laughing",
    "ru": "Заходи, рассказывай! У горшка новости так себе.",
    "en": "Come on in, tell me everything! The pot’s news is rather dull."
  },
  {
    "id": "cheerful-08",
    "context": "touch",
    "emotion": "touch",
    "ru": "М-м, вот так. Кажется, я сейчас замурчу листьями.",
    "en": "Mmm, just like that. I might start purring with my leaves."
  },
  {
    "id": "cheerful-09",
    "context": "touch",
    "emotion": "touch",
    "ru": "Ещё чуть-чуть… Всё, официально таю от нежности.",
    "en": "Just a little more… I’m officially melting from affection."
  },
  {
    "id": "cheerful-10",
    "context": "touch",
    "emotion": "joy",
    "ru": "Вот это сервис! Пять листочков из пяти.",
    "en": "Now that’s service! Five leaves out of five."
  },
  {
    "id": "cheerful-11",
    "context": "touch",
    "emotion": "joy",
    "ru": "От такого поглаживания даже горшок стал уютнее.",
    "en": "That gentle pet even made the pot feel cozier."
  },
  {
    "id": "cheerful-12",
    "context": "touch",
    "emotion": "laughing",
    "ru": "Хи-хи! Осторожно, тут кнопка щекотки!",
    "en": "Hee-hee! Careful, that’s the tickle button!"
  },
  {
    "id": "cheerful-13",
    "context": "touch",
    "emotion": "laughing",
    "ru": "Ха! Ещё немного — и придётся держаться за горшок!",
    "en": "Ha! Any more and I’ll have to hold on to my pot!"
  },
  {
    "id": "cheerful-14",
    "context": "touch",
    "emotion": "annoyed",
    "ru": "Тайм-аут для обнимашек. Артист поправляет листву.",
    "en": "Cuddle timeout. The performer is rearranging the foliage."
  },
  {
    "id": "cheerful-15",
    "context": "touch",
    "emotion": "annoyed",
    "ru": "Чуть помедленнее. Я растение, а не кнопка лифта.",
    "en": "A little slower. I’m a plant, not an elevator button."
  },
  {
    "id": "cheerful-16",
    "context": "care",
    "emotion": "joy",
    "ru": "Сначала проверить грунт — вот это сюжетный поворот!",
    "en": "Checking the soil first — now that’s a plot twist!"
  },
  {
    "id": "cheerful-17",
    "context": "care",
    "emotion": "touch",
    "ru": "Грунт ещё влажный? Тогда у лейки сегодня выходной.",
    "en": "Soil still damp? Then the watering can gets a day off."
  },
  {
    "id": "cheerful-18",
    "context": "care",
    "emotion": "joy",
    "ru": "Спасибо за проверку! Забота бывает и без водных процедур.",
    "en": "Thanks for checking! Care doesn’t always come with a shower."
  },
  {
    "id": "cheerful-19",
    "context": "care",
    "emotion": "thinking",
    "ru": "Поливать по необходимости. Устраивать болото — другой жанр.",
    "en": "Water when needed. Making a swamp is a different genre."
  },
  {
    "id": "cheerful-20",
    "context": "care",
    "emotion": "laughing",
    "ru": "Проверка завершена. Лейка может вернуться к своим делам.",
    "en": "Check complete. The watering can may return to its business."
  },
  {
    "id": "cheerful-21",
    "context": "photo",
    "emotion": "joy",
    "ru": "Снимай! Мой рабочий ракурс — со всех сторон.",
    "en": "Take the shot! My good side is every side."
  },
  {
    "id": "cheerful-22",
    "context": "photo",
    "emotion": "surprised",
    "ru": "Секундочку, я поправлю… всё, уже великолепно.",
    "en": "One second, let me fix… done, looking fabulous."
  },
  {
    "id": "cheerful-23",
    "context": "photo",
    "emotion": "laughing",
    "ru": "Скажи «фотосинте-е-ез»!",
    "en": "Say “photosynthe-e-esis”!"
  },
  {
    "id": "cheerful-24",
    "context": "photo",
    "emotion": "joy",
    "ru": "Если получится красиво, горшок тоже просит отметку.",
    "en": "If it turns out well, the pot would like a tag too."
  },
  {
    "id": "cheerful-25",
    "context": "photo",
    "emotion": "thinking",
    "ru": "Один кадр в альбом. Потом сравним, кто тут подрос.",
    "en": "One for the album. Later we’ll compare who’s grown."
  },
  {
    "id": "cheerful-26",
    "context": "accessory",
    "emotion": "joy",
    "ru": "Мне идёт! Теперь главное — не зазнаться до потолка.",
    "en": "It suits me! Now to keep my ego below the ceiling."
  },
  {
    "id": "cheerful-27",
    "context": "accessory",
    "emotion": "laughing",
    "ru": "Ого! Горшок, собирайся, мы на красную дорожку.",
    "en": "Wow! Pot, get ready — we’re hitting the red carpet."
  },
  {
    "id": "cheerful-28",
    "context": "accessory",
    "emotion": "touch",
    "ru": "Спасибо! Маленькая деталь, а настроение уже нарядное.",
    "en": "Thank you! One little detail and my mood is dressed up."
  },
  {
    "id": "cheerful-29",
    "context": "accessory",
    "emotion": "thinking",
    "ru": "Так, где зеркало? Ладно, поверю твоему вкусу.",
    "en": "Now, where’s a mirror? All right, I trust your taste."
  },
  {
    "id": "cheerful-30",
    "context": "new-leaf",
    "emotion": "new-leaf",
    "ru": "Пополнение в зелёной команде! Всем немного подвинуться.",
    "en": "A new recruit for team green! Everyone, make a little room."
  },
  {
    "id": "cheerful-31",
    "context": "new-leaf",
    "emotion": "joy",
    "ru": "Ещё один повод попасть в семейный альбом.",
    "en": "One more reason for a family album photo."
  },
  {
    "id": "cheerful-32",
    "context": "new-leaf",
    "emotion": "laughing",
    "ru": "Рост — дело тихое. Но порадоваться можно громко!",
    "en": "Growing is quiet work. Celebrating doesn’t have to be!"
  },
  {
    "id": "cheerful-33",
    "context": "visitor",
    "emotion": "touch",
    "ru": "Бабочка, присаживайся! Место у окна, обслуживание листвой.",
    "en": "Butterfly, take a seat! Window view, foliage service.",
    "visitorKind": "butterfly"
  },
  {
    "id": "cheerful-34",
    "context": "visitor",
    "emotion": "surprised",
    "ru": "Какие крылья! А я всё ещё путешествую эконом-классом в горшке.",
    "en": "Those wings! I’m still travelling economy class in a pot.",
    "visitorKind": "butterfly"
  },
  {
    "id": "cheerful-35",
    "context": "visitor",
    "emotion": "laughing",
    "ru": "Божья коровка, у тебя горошек всегда в моде!",
    "en": "Ladybug, polka dots never go out of style on you!",
    "visitorKind": "ladybug"
  },
  {
    "id": "cheerful-36",
    "context": "visitor",
    "emotion": "thinking",
    "ru": "Сколько точек! Это костюм или карта сокровищ?",
    "en": "So many spots! Is that an outfit or a treasure map?",
    "visitorKind": "ladybug"
  },
  {
    "id": "cheerful-37",
    "context": "visitor",
    "emotion": "surprised",
    "ru": "Стрекоза на посадке! Диспетчер горшка даёт добро.",
    "en": "Dragonfly coming in! Pot control clears you to land.",
    "visitorKind": "dragonfly"
  },
  {
    "id": "cheerful-38",
    "context": "visitor",
    "emotion": "joy",
    "ru": "Вот это пилотаж! Мне для такого нужен очень сильный сквозняк.",
    "en": "What flying! I’d need quite a draught to pull that off.",
    "visitorKind": "dragonfly"
  },
  {
    "id": "cheerful-39",
    "context": "visitor",
    "emotion": "thinking",
    "ru": "Светлячок, спасибо за подсветку. Я сразу загадочнее.",
    "en": "Firefly, thanks for the lighting. I look more mysterious already.",
    "visitorKind": "firefly"
  },
  {
    "id": "cheerful-40",
    "context": "visitor",
    "emotion": "joy",
    "ru": "Летающий фонарик! Вот бы горшку такие фары.",
    "en": "A flying lantern! If only my pot had headlights like that.",
    "visitorKind": "firefly"
  },
  {
    "id": "cheerful-41",
    "context": "idle",
    "emotion": "thinking",
    "ru": "Иногда я просто стою и делаю вид, что это важный проект.",
    "en": "Sometimes I just stand here and pretend it’s an important project."
  },
  {
    "id": "cheerful-42",
    "context": "idle",
    "emotion": "laughing",
    "ru": "Мой план на день: расти над собой. Буквально.",
    "en": "My plan for today: personal growth. Literally."
  },
  {
    "id": "cheerful-43",
    "context": "idle",
    "emotion": "joy",
    "ru": "Тихий час? Отлично. Я профессионально ничего не делаю.",
    "en": "Quiet time? Excellent. I do nothing professionally."
  },
  {
    "id": "cheerful-44",
    "context": "idle",
    "emotion": "thinking",
    "ru": "Интересно, горшок считает меня своей причёской?",
    "en": "I wonder if the pot thinks I’m its hairstyle."
  },
  {
    "id": "cheerful-45",
    "context": "idle",
    "emotion": "laughing",
    "ru": "Сегодня без суеты. У меня и так жизнь в горшке кипит.",
    "en": "No rushing today. Pot life is lively enough."
  },
  {
    "id": "cheerful-46",
    "context": "idle",
    "emotion": "joy",
    "ru": "Солнце, окно, хорошая компания. Кто заказал уют?",
    "en": "Sunshine, a window, good company. Who ordered the coziness?"
  },
  {
    "id": "cheerful-47",
    "context": "idle",
    "emotion": "thinking",
    "ru": "Я не молчу. Я выдерживаю эффектную паузу.",
    "en": "I’m not silent. I’m holding a dramatic pause."
  },
  {
    "id": "cheerful-48",
    "context": "idle",
    "emotion": "laughing",
    "ru": "Если долго смотреть на горшок, он первым отводит взгляд. Наверное.",
    "en": "Stare at a pot long enough and it looks away first. Probably."
  },
  {
    "id": "cheerful-49",
    "context": "idle",
    "emotion": "joy",
    "ru": "Маленькая радость тоже считается. Даже размером с божью коровку.",
    "en": "Small joys count too. Even ladybug-sized ones."
  },
  {
    "id": "cheerful-50",
    "context": "idle",
    "emotion": "touch",
    "ru": "Можно просто посидеть рядом. Шутки подождут.",
    "en": "We can just sit together. The jokes can wait."
  }
];

