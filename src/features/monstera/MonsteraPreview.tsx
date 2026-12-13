import {
  ArrowLeft, Camera, ChevronDown, Eye, EyeOff, Hand, Leaf, Moon, Pause, Play, Sparkles, Sprout, Sun,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState, type CSSProperties } from 'react';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/cyrillic-700.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/nunito/cyrillic-900.css';
import { MonsteraRig } from './MonsteraRig';
import { CompanionRig } from './CompanionRig';
import { ORIGINAL_VISITOR_ANCHORS } from './originalRig';
import { cheerfulDialogue } from './cheerfulDialogue';
import type { CharacterId, Locale, PersonalityId } from './types';
import { useMonstera, type MonsteraControls } from './useMonstera';
import { useVisitors } from './useVisitors';
import { VisitorArt } from './VisitorArt';
import type { VisitorKind } from './visitors';
import './visitors.css';
import './preview.css';

const copy = {
  ru: {
    title: 'Монстера Монти',
    intro: 'Погладьте Монти. У этой монстеры есть характер.',
    lab: 'Ботаническая лаборатория',
    garden: 'В сад',
    language: 'Язык лаборатории',
    scene: 'Монти в оранжерее',
    actionTitle: 'Поговорите с Монти',
    touch: 'Погладить Монти',
    visitors: 'Гости оранжереи',
    visitorsHint: 'Они заглядывают по одному. Можно позвать гостя поближе.',
    visitorNames: { butterfly: 'Бабочка', ladybug: 'Божья коровка', dragonfly: 'Стрекоза', firefly: 'Светлячок' },
    care: 'Полив не нужен',
    photo: 'Пробный снимок',
    accessory: 'Примерить украшение',
    newLeaf: 'Новый лист',
    scenario: 'Демо-сценарии действуют только в этой сцене.',
    moodTitle: 'Посмотреть эмоции',
    motionControls: 'Управление анимацией',
    controls: 'Настройки сцены',
    sleep: 'Уложить спать',
    wake: 'Разбудить',
    pause: 'Пауза анимации',
    resume: 'Продолжить анимацию',
    speech: 'Показывать реплики',
    reduce: 'Меньше движения',
    systemReduce: 'Включено настройкой устройства',
    emotions: {
      joy: 'Радость', laughing: 'Смех', sad: 'Грусть', annoyed: 'Досада', surprised: 'Удивление',
      thinking: 'Задумчивость', dancing: 'Танец',
    },
  },
  en: {
    title: 'Monti the Monstera',
    intro: 'Give Monti a gentle pet. This plant has a personality.',
    lab: 'Botanical lab',
    garden: 'Back to garden',
    language: 'Lab language',
    scene: 'Monti in the greenhouse',
    actionTitle: 'Spend time with Monti',
    touch: 'Pet Monti',
    visitors: 'Greenhouse visitors',
    visitorsHint: 'They drop by one at a time. Invite a little guest closer.',
    visitorNames: { butterfly: 'Butterfly', ladybug: 'Ladybug', dragonfly: 'Dragonfly', firefly: 'Firefly' },
    care: 'No watering needed',
    photo: 'Demo snapshot',
    accessory: 'Try on a decoration',
    newLeaf: 'New leaf',
    scenario: 'These practice actions take place in this scene only.',
    moodTitle: 'Explore expressions',
    motionControls: 'Animation controls',
    controls: 'Scene settings',
    sleep: 'Go to sleep',
    wake: 'Wake up',
    pause: 'Pause animation',
    resume: 'Resume animation',
    speech: 'Show dialogue',
    reduce: 'Reduce motion',
    systemReduce: 'On in device settings',
    emotions: {
      joy: 'Joy', laughing: 'Laughter', sad: 'Sadness', annoyed: 'Annoyance', surprised: 'Surprise',
      thinking: 'Thinking', dancing: 'Dance',
    },
  },
};

const moods = ['joy', 'laughing', 'sad', 'annoyed', 'surprised', 'thinking', 'dancing'] as const;
const visitorKinds: VisitorKind[] = ['butterfly', 'ladybug', 'dragonfly', 'firefly'];

const cast = {
  gera: { ru: 'Гера', en: 'Gera', title: ['Герань Гера', 'Gera the Geranium'], touch: 'Геру', nature: ['Хозяюшка', 'Warm host'], intro: ['Обожает гостей и солнечные завтраки у окна.', 'Loves company and sunny breakfasts by the window.'] },
  sana: { ru: 'Сана', en: 'Sana', title: ['Сансевиерия Сана', 'Sana the Snake plant'], touch: 'Сану', nature: ['Наставница', 'Mentor'], intro: ['Считает вдохи, держит осанку и умеет ловить тишину.', 'Counts breaths and catches quiet moments.'] },
  ivy: { ru: 'Айви', en: 'Ivy', title: ['Эпипремнум Айви', 'Ivy the Golden pothos'], touch: 'Айви', nature: ['Затейница', 'Trickster'], intro: ['Прячет сюрпризы среди листьев-сердечек.', 'Hides surprises among her heart-shaped leaves.'] },
  zizi: { ru: 'Зизи', en: 'Zizi', title: ['Замиокулькас Зизи', 'Zizi the ZZ plant'], touch: 'Зизи', nature: ['Джентльмен', 'Gentleman'], intro: ['Всегда в пути. Место у окна бережёт для вас.', 'Always on the move. Saves you the window seat.'] },
  lily: { ru: 'Лили', en: 'Lily', title: ['Спатифиллум Лили', 'Lily the Peace lily'], touch: 'Лили', nature: ['Мечтательница', 'Dreamer'], intro: ['Сочиняет музыку из шорохов и капель дождя.', 'Makes music out of rustles and raindrops.'] },
  arlo: { ru: 'Арло', en: 'Arlo', title: ['Алоэ Арло', 'Arlo the Aloe vera'], touch: 'Арло', nature: ['Исследователь', 'Explorer'], intro: ['Ищет приключения даже на подоконнике.', 'Finds adventures on the windowsill.'] },
  curly: { ru: 'Кудряш', en: 'Curly', title: ['Хлорофитум Кудряш', 'Curly the Spider plant'], touch: 'Кудряша', nature: ['Непоседа', 'Live wire'], intro: ['Рисует завитки и вечно путается в кудрях.', 'Paints spirals and gets tangled in his curls.'] },
  monti: { ru: 'Монти', en: 'Monti', title: ['Монстера Монти', 'Monti the Monstera'], touch: 'Монти', nature: ['Любопытный путешественник', 'Curious explorer'], intro: ['Погладьте Монти. У этой монстеры есть характер.', 'Give Monti a gentle pet. This plant has a personality.'] },
  fred: { ru: 'Фред', en: 'Fred', title: ['Фикус Фред', 'Fred the Ficus'], touch: 'Фреда', nature: ['Спокойный философ', 'Thoughtful philosopher'], intro: ['Неторопливые объятия и маленькие открытия у окна.', 'Unhurried cuddles and little discoveries by the window.'] },
  bella: { ru: 'Белла', en: 'Bella', title: ['Орхидея Белла', 'Bella the Orchid'], touch: 'Беллу', nature: ['Артистичная звезда', 'Expressive star'], intro: ['Лепестки нараспашку. Каждая встреча — маленькая премьера.', 'Petals wide open. Every meeting is a little premiere.'] },
  spike: { ru: 'Спайк', en: 'Spike', title: ['Кактус Спайк', 'Spike the Cactus'], touch: 'Спайка', nature: ['Независимый бунтарь', 'Independent rebel'], intro: ['Колючий снаружи. Тёплый к тем, кто не торопит.', 'Prickly outside. Warm with those who take their time.'] },
} as const;
const castIds: CharacterId[] = ['monti', 'fred', 'bella', 'spike', 'sana', 'ivy', 'zizi', 'lily', 'arlo', 'curly', 'gera'];

export default function MonsteraPreview({ locale, onLocaleChange }: {
  locale: Locale; onLocaleChange: (locale: Locale) => void;
}) {
  const [character, setCharacter] = useState<CharacterId>('monti');
  const [voices, setVoices] = useState<Partial<Record<CharacterId, PersonalityId>>>({});
  const voice = voices[character] ?? 'native';
  const [muted, setMuted] = useState(false);
  const [lessMotion, setLessMotion] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const controls: MonsteraControls = { muted, lessMotion, userPaused, onMutedChange: setMuted, onLessMotionChange: setLessMotion, onPausedChange: setUserPaused };
  const words = copy[locale];
  const profile = cast[character];
  const langIndex = locale === 'ru' ? 0 : 1;
  return <div className="monstera-preview" lang={locale} data-character={character}>
    <header className="monstera-top"><div className="monstera-top-inner">
      <Link to="/greenhouse" className="monstera-back"><ArrowLeft size={17} aria-hidden="true" />{words.garden}</Link>
      <span className="monstera-wordmark">BLOOMVERSE</span>
      <div className="monstera-language" role="group" aria-label={words.language}>
        <button type="button" lang="ru" aria-label="Русский" aria-pressed={locale === 'ru'} onClick={() => onLocaleChange('ru')}>RU</button>
        <button type="button" lang="en" aria-label="English" aria-pressed={locale === 'en'} onClick={() => onLocaleChange('en')}>EN</button>
      </div>
    </div></header>
    <main id="main-content" className="monstera-main" tabIndex={-1}>
      <div className="companion-picker" role="group" aria-label={locale === 'ru' ? 'Выбрать растение' : 'Choose a plant'}>
        {castIds.map(id => <button type="button" key={id} aria-pressed={character === id} onClick={() => setCharacter(id)}>
          <img src={`/greenhouse/${id}.png`} alt="" /><span>{cast[id][locale]}</span>
        </button>)}
      </div>
      <div className="monstera-title">
        <span><Sprout size={16} aria-hidden="true" />{words.lab} · {voices[character] === 'cheerful' ? (locale === 'ru' ? 'Весельчак' : 'Jokester') : profile.nature[langIndex]}</span>
        <h1>{profile.title[langIndex]}</h1><p>{profile.intro[langIndex]}</p>
      </div>
      <div className="companion-personality">
        <label htmlFor="companion-personality">{locale === 'ru' ? 'Характер' : 'Personality'}</label>
        <select id="companion-personality" value={voice} onChange={e => setVoices(previous => ({ ...previous, [character]: e.target.value as PersonalityId }))}>
          <option value="native">{profile.nature[langIndex]}</option><option value="cheerful">{locale === 'ru' ? 'Весельчак' : 'Jokester'}</option>
        </select>
        <small>{voices[character] === 'cheerful'
          ? (locale === 'ru' ? '50 фраз · добрый юмор и редкие шутки в спокойные моменты' : '50 lines · kind humor and occasional quiet-time jokes')
          : (locale === 'ru' ? 'Собственные привычки, жесты и реплики' : 'Distinct habits, gestures and dialogue')}</small>
      </div>
      {voices[character] === 'cheerful' && <details className="monstera-disclosure companion-dialogue-library">
        <summary>{locale === 'ru' ? 'Посмотреть все 50 фраз' : 'Read all 50 lines'}<ChevronDown size={18} aria-hidden="true" /></summary>
        <ol>{cheerfulDialogue.map(line => <li key={line.id}>{line[locale]}</li>)}</ol>
      </details>}
      <CompanionScene key={`${character}:${voice}`} locale={locale} character={character} personality={voice} controls={controls} />
    </main>
  </div>;
}

function CompanionScene({ locale, character, personality, controls }: { locale: Locale; character: CharacterId; personality: PersonalityId; controls: MonsteraControls }) {
  const profile = cast[character];
  const words = { ...copy[locale],
    scene: locale === 'ru' ? `${profile.ru} в оранжерее` : `${profile.en} in the greenhouse`,
    actionTitle: locale === 'ru' ? `В гостях у ${character === 'monti' ? 'Монти' : character === 'fred' ? 'Фреда' : character === 'bella' ? 'Беллы' : 'Спайка'}` : `Spend time with ${profile.en}`,
    touch: locale === 'ru' ? `Погладить ${profile.touch}` : `Pet ${profile.en}`,
  };
  const monti = useMonstera(locale, character, personality, controls);
  const Rig = character === 'monti' ? MonsteraRig : CompanionRig;
  const sleeping = monti.emotion === 'sleeping';
  const guests = useVisitors({ paused: monti.motionPaused, reducedMotion: monti.reducedMotion,
    canLand: monti.canWelcomeVisitor, onLand: (kind) => monti.react('visitor', undefined, kind) });
  const guest = guests.visitor;
  const landing = character === 'monti' ? { x: 435, y: 310 } : ORIGINAL_VISITOR_ANCHORS[character];
  const flightStyle = guest?.kind !== 'firefly' ? {
    '--visitor-stop-x': `${landing.x}px`, '--visitor-stop-y': `${landing.y}px`,
  } as CSSProperties : undefined;
  const guestArt = guest && <g data-testid="greenhouse-visitor" data-kind={guest.kind} data-phase={guest.phase}
    data-paused={monti.motionPaused} data-reduced-motion={monti.reducedMotion || guest.still} aria-hidden="true">
    <VisitorArt kind={guest.kind} phase={guest.phase} paused={monti.motionPaused} reducedMotion={monti.reducedMotion || guest.still} />
  </g>;

  return (
        <div className="monstera-layout" data-personality={personality}>
          <section className="monstera-scene" aria-label={words.scene} data-character={character} data-emotion={monti.emotion} data-visitor={guest?.kind} data-reduced-motion={monti.reducedMotion}>
            <div className="monstera-dialogue" role="status" aria-live="polite" aria-atomic="true">
              {!monti.muted && monti.speech && <p key={monti.speechId}>{monti.speech}</p>}
            </div>
            <div className="monstera-character">
              <Rig
                character={character === 'monti' ? 'fred' : character}
                emotion={monti.emotion}
                talking={monti.talking}
                blinking={monti.blinking}
                gaze={monti.gaze}
                activeLeaf={monti.activeLeaf}
                responseKey={monti.responseKey}
                paused={monti.motionPaused}
                reducedMotion={monti.reducedMotion}
                accessory={monti.accessory}
                onTouch={(leafId) => monti.react('touch', leafId)}
                onGaze={monti.setGaze}
                locale={locale}
                visitor={guest?.phase === 'landed' ? guestArt : undefined}
                flyingVisitor={guest && guest.phase !== 'landed' ? <g key={`${guest.id}-${guest.phase}`}
                  className="greenhouse-visitor-flight" data-phase={guest.phase} data-kind={guest.kind}
                  style={flightStyle}
                  data-paused={monti.motionPaused} data-reduced-motion={monti.reducedMotion || guest.still}>{guestArt}</g> : undefined}
              />
            </div>
          </section>

          <aside className="monstera-interactions" aria-label={words.actionTitle}>
            <div className="monstera-actions">
              <h2>{words.actionTitle}</h2>
              <button type="button" className="monstera-action monstera-action-primary" disabled={monti.paused} onClick={() => monti.react('touch', 'hero')}>
                <Hand size={20} aria-hidden="true" />{words.touch}
              </button>
              <div className="monstera-actions-grid">
                <button type="button" className="monstera-action" disabled={monti.paused} onClick={() => monti.react('care')}><Leaf size={19} aria-hidden="true" />{words.care}</button>
                <button type="button" className="monstera-action" disabled={monti.paused} onClick={() => monti.react('photo')}><Camera size={19} aria-hidden="true" />{words.photo}</button>
                <button type="button" className="monstera-action" disabled={monti.paused} aria-pressed={monti.accessory} onClick={() => monti.react('accessory')}><Sparkles size={19} aria-hidden="true" />{words.accessory}</button>
                <button type="button" className="monstera-action" disabled={monti.paused} onClick={() => monti.react('new-leaf')}><Sprout size={19} aria-hidden="true" />{words.newLeaf}</button>
              </div>
              <p>{words.scenario}</p>
            </div>

            <div className="monstera-quick-controls" role="group" aria-label={words.motionControls}>
              <button type="button" className="monstera-quiet" disabled={monti.paused} onClick={monti.toggleSleep}>
                {sleeping ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}{sleeping ? words.wake : words.sleep}
              </button>
              <button type="button" className="monstera-quiet" onClick={monti.togglePause}>
                {monti.paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}{monti.paused ? words.resume : words.pause}
              </button>
            </div>

            <details className="monstera-disclosure">
              <summary>{words.moodTitle}<ChevronDown size={18} aria-hidden="true" /></summary>
              <div className="monstera-moods">
                {moods.map((mood) => <button type="button" key={mood} disabled={monti.paused} aria-pressed={monti.emotion === mood} onClick={() => monti.showEmotion(mood)}>{words.emotions[mood]}</button>)}
              </div>
            </details>

            <details className="monstera-disclosure">
              <summary>{words.visitors}<ChevronDown size={18} aria-hidden="true" /></summary>
              <div className="monstera-visitors-controls">
                <p>{words.visitorsHint}</p>
                <div className="monstera-actions-grid">{visitorKinds.map(kind => <button type="button" className="monstera-quiet"
                  key={kind} disabled={monti.paused || !!guest} onClick={() => guests.invite(kind)}>{words.visitorNames[kind]}</button>)}</div>
              </div>
            </details>

            <details className="monstera-disclosure">
              <summary>{words.controls}<ChevronDown size={18} aria-hidden="true" /></summary>
              <div className="monstera-settings">
                <button type="button" className="monstera-quiet" aria-pressed={!monti.muted} onClick={monti.toggleMuted}>
                  {monti.muted ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}{words.speech}
                </button>
                <button type="button" className="monstera-quiet" aria-pressed={monti.reducedMotion} disabled={monti.systemReducedMotion} aria-describedby={monti.systemReducedMotion ? 'monstera-system-motion' : undefined} onClick={monti.toggleReducedMotion}>
                  <Leaf size={18} aria-hidden="true" />{words.reduce}
                </button>
                {monti.systemReducedMotion && <small id="monstera-system-motion">{words.systemReduce}</small>}
              </div>
            </details>
          </aside>
        </div>
  );
}
