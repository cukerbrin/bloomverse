import {
  ArrowLeft, Camera, ChevronDown, Eye, EyeOff, Hand, Leaf, Moon, Pause, Play, Sparkles, Sprout, Sun,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/cyrillic-700.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/nunito/cyrillic-900.css';
import { MonsteraRig } from './MonsteraRig';
import type { Locale } from './types';
import { useMonstera } from './useMonstera';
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

export default function MonsteraPreview({ locale, onLocaleChange }: {
  locale: Locale; onLocaleChange: (locale: Locale) => void;
}) {
  const words = copy[locale];
  const monti = useMonstera(locale);
  const sleeping = monti.emotion === 'sleeping';
  const guests = useVisitors({ paused: monti.motionPaused, reducedMotion: monti.reducedMotion,
    canLand: monti.canWelcomeVisitor, onLand: () => monti.react('visitor') });
  const guest = guests.visitor;
  const guestArt = guest && <g data-testid="greenhouse-visitor" data-kind={guest.kind} data-phase={guest.phase}
    data-paused={monti.motionPaused} data-reduced-motion={monti.reducedMotion || guest.still} aria-hidden="true">
    <VisitorArt kind={guest.kind} phase={guest.phase} paused={monti.motionPaused} reducedMotion={monti.reducedMotion || guest.still} />
  </g>;

  return (
    <div className="monstera-preview" lang={locale}>
      <header className="monstera-top">
        <div className="monstera-top-inner">
          <Link to="/greenhouse" className="monstera-back"><ArrowLeft size={17} aria-hidden="true" />{words.garden}</Link>
          <span className="monstera-wordmark">BLOOMVERSE</span>
          <div className="monstera-language" role="group" aria-label={words.language}>
            <button type="button" lang="ru" aria-label="Русский" aria-pressed={locale === 'ru'} onClick={() => onLocaleChange('ru')}>RU</button>
            <button type="button" lang="en" aria-label="English" aria-pressed={locale === 'en'} onClick={() => onLocaleChange('en')}>EN</button>
          </div>
        </div>
      </header>

      <main id="main-content" className="monstera-main" tabIndex={-1}>
        <div className="monstera-title">
          <span><Sprout size={16} aria-hidden="true" />{words.lab}</span>
          <h1>{words.title}</h1>
          <p>{words.intro}</p>
        </div>

        <div className="monstera-layout">
          <section className="monstera-scene" aria-label={words.scene} data-emotion={monti.emotion} data-visitor={guest?.kind} data-reduced-motion={monti.reducedMotion}>
            <div className="monstera-dialogue" role="status" aria-live="polite" aria-atomic="true">
              {!monti.muted && monti.speech && <p key={monti.speechId}>{monti.speech}</p>}
            </div>
            <div className="monstera-character">
              <MonsteraRig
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
      </main>
    </div>
  );
}
