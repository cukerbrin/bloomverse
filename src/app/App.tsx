import { lazy, Suspense, useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { Droplets, Home, Leaf, LockKeyhole, Sprout, Trophy, UserRound, UsersRound, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { PhotoPrint, WateringArtwork } from '../components/BotanicalPrints';
import { Greenhouse } from '../components/Greenhouse';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { PlantAvatar } from '../components/PlantAvatar';
import { CarePage } from '../features/demo/CarePage';
import { CollectionPage } from '../features/demo/CollectionPage';
import { DemoContext } from '../features/demo/DemoContext';
import { demoReducer, INITIAL_DEMO_STATE } from '../features/demo/demoState';
import { GardenPage } from '../features/demo/GardenPage';
import { SettingsPage } from '../features/demo/SettingsPage';

const ConceptRoute = lazy(() => import('../features/concepts/ConceptRoute'));
const GreenhouseHome = lazy(() => import('../features/greenhouse/GreenhouseHome'));
const OnlineGarden = lazy(() => import('../features/online/OnlineGarden'));
const MonsteraPreview = import.meta.env.VITE_MONSTERA_PREVIEW === '1'
  ? lazy(() => import('../features/monstera/MonsteraPreview'))
  : null;

const navItems = [
  { to: 'garden', label: 'garden', icon: Home },
  { to: 'care', label: 'care', icon: Droplets },
  { to: 'community', label: 'community', icon: UsersRound },
  { to: 'rankings', label: 'rankings', icon: Trophy },
  { to: 'me', label: 'me', icon: UserRound },
] as const;

function Navigation() {
  const { t } = useTranslation();
  return (
    <nav className="nav" aria-label={t('navigation')}>
      {navItems.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={`/demo/${to}`} aria-label={label === 'community' ? t('nav.communityLink') : undefined}>
          <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
          {label === 'community' ? (
            <>
              <span className="nav-full-label">{t('nav.community')}</span>
              <span className="nav-short-label">{t('nav.feed')}</span>
            </>
          ) : <span>{t(`nav.${label}`)}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

function DemoBanner() {
  const { t } = useTranslation();
  return (
    <div className="demo-banner">
      <Leaf size={15} aria-hidden="true" />
      <span><strong>{t('demo.prototype')}</strong><span aria-hidden="true"> · </span>{' '}{t('demo.local')}<span aria-hidden="true"> · </span>{' '}{t('demo.privacy')}</span>
    </div>
  );
}

function subscribeConnection(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

function getConnection() {
  return navigator.onLine;
}

function DemoShell() {
  const { t } = useTranslation();
  const online = useSyncExternalStore(subscribeConnection, getConnection);
  return (
    <div className="shell">
      <header className="shell-side">
        <Brand />
        <Navigation />
        <LanguageSwitch />
      </header>
      <div className="shell-content">
        <DemoBanner />
        {!online && <p className="offline-banner" role="status"><WifiOff size={17} aria-hidden="true" />{t('demo.offline')}</p>}
        <main id="main-content" tabIndex={-1} className="demo-main"><Outlet /></main>
      </div>
    </div>
  );
}

function PublicHeader({ landing = false }: { landing?: boolean }) {
  const { t } = useTranslation();
  return (
    <header className="public-header">
      <Brand />
      {landing && <nav className="landing-nav" aria-label={t('landing.stepsLink')}><a href="#steps">{t('landing.stepsLink')}</a><a href="#privacy">{t('landing.privacyLink')}</a></nav>}
      <LanguageSwitch />
    </header>
  );
}

function LandingPage() {
  const { t } = useTranslation();
  const steps = [
    { key: 'step1', art: <PlantAvatar className="step-fred" /> },
    { key: 'step2', art: <WateringArtwork className="step-watering" /> },
    { key: 'step3', art: <PhotoPrint className="step-photo" /> },
  ] as const;
  return (
    <div className="public-page" id="top">
      <PublicHeader landing />
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero">
          <div className="landing-copy">
            <p className="eyebrow"><Leaf size={17} aria-hidden="true" />{t('landing.eyebrow')}</p>
            <h1>{t('landing.title')} <em>{t('landing.titleAccent')}</em></h1>
            <p className="landing-intro">{t('landing.intro')}</p>
            <div className="button-row">
              <Link className="button primary" to="/demo/garden">{t('landing.try')}</Link>
              <Link className="button secondary" to="/auth">{t('landing.create')}</Link>
            </div>
          </div>
          <figure className="landing-art">
            <Greenhouse />
            <PlantAvatar className="landing-plant" />
            <figcaption className="studio-label"><strong>{t('landing.character')}</strong><span>{t('landing.specimen')}</span></figcaption>
          </figure>
        </section>
        <section id="steps" className="landing-steps">
          <h2>{t('landing.steps')}</h2>
          <ol>
            {steps.map(({ key, art }) => <li key={key}><div className={`step-object ${key}`}>{art}</div><div><h3>{t(`landing.${key}`)}</h3><p>{t(`landing.${key}Desc`)}</p></div></li>)}
          </ol>
        </section>
        <section className="landing-privacy" id="privacy">
          <div className="privacy-icon"><LockKeyhole size={29} aria-hidden="true" /></div>
          <div><h2>{t('landing.privacyTitle')}</h2><p>{t('landing.privacyDesc')}</p></div>
        </section>
      </main>
      <footer className="public-footer"><Brand /><a href="#top">{t('landing.learn')}</a></footer>
    </div>
  );
}

function LaterPage({ page }: { page: 'community' | 'rankings' | 'auth' | 'missing' }) {
  const { t } = useTranslation();
  const inDemo = page === 'community' || page === 'rankings';
  const Icon = page === 'rankings' ? Trophy : page === 'community' ? UsersRound : Sprout;
  const title = inDemo ? t(`nav.${page}`) : t(`later.${page}Title`);
  const content = (
    <section className="panel empty-state">
      <div className="empty-icon"><Icon size={33} strokeWidth={1.5} aria-hidden="true" /></div>
      <h1>{title}</h1>
      <p>{t(`later.${page}`)}</p>
      <Link to="/demo/garden" className="button primary">{inDemo ? t('collection.backGarden') : t('landing.try')}</Link>
    </section>
  );

  return inDemo ? content : <div className="public-page"><PublicHeader /><main id="main-content" tabIndex={-1} className="public-main">{content}</main></div>;
}

export function App() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const previousPath = useRef(location.pathname);
  const isRussianPreview = /^\/(concepts|greenhouse)(?:\/|$)/.test(location.pathname);
  const isMonsteraPath = /^\/labs\/monstera\/?$/i.test(location.pathname);
  const [monsteraLocale, setMonsteraLocale] = useState<'ru' | 'en'>('ru');
  const [state, dispatch] = useReducer(demoReducer, INITIAL_DEMO_STATE);

  const documentLanguage = isMonsteraPath && MonsteraPreview
    ? monsteraLocale
    : isRussianPreview || isMonsteraPath ? 'ru' : i18n.language;
  const skipLabel = isRussianPreview || (isMonsteraPath && documentLanguage === 'ru')
    ? 'К основному содержанию'
    : isMonsteraPath ? 'Skip to main content' : t('skip');
  useEffect(() => { document.documentElement.lang = documentLanguage; }, [documentLanguage]);

  useEffect(() => {
    if (location.hash) {
      const section = document.getElementById(location.hash.slice(1));
      section?.focus();
      section?.scrollIntoView();
    } else {
      if (previousPath.current !== location.pathname) document.getElementById('main-content')?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    previousPath.current = location.pathname;
  }, [location.pathname, location.hash]);

  return (
    <DemoContext.Provider value={{ state, dispatch }}>
      <a href="#main-content" className="skip-link">{skipLabel}</a>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth" element={<Navigate to="/online" replace />} />
        <Route path="/online/*" element={<Suspense fallback={<main id="main-content">{t('onlineLoading', { defaultValue: 'Loading the online garden…' })}</main>}><OnlineGarden /></Suspense>} />
        <Route path="/concepts/*" element={<Suspense fallback={<main id="main-content">Загружается концепт…</main>}><ConceptRoute /></Suspense>} />
        <Route path="/greenhouse/*" element={<Suspense fallback={<main id="main-content">Загружается сад…</main>}><GreenhouseHome /></Suspense>} />
        <Route path="/labs/monstera" element={MonsteraPreview
          ? <Suspense fallback={<main id="main-content" tabIndex={-1}>{monsteraLocale === 'ru' ? 'Открываем оранжерею…' : 'Opening the greenhouse…'}</main>}>
            <MonsteraPreview locale={monsteraLocale} onLocaleChange={setMonsteraLocale} />
          </Suspense>
          : <main id="main-content" tabIndex={-1} className="public-main">
            <section className="panel empty-state">
              <h1>Лаборатория монстеры недоступна</h1>
              <p>Предпросмотр выключен в этой сборке.</p>
              <Link to="/greenhouse" className="button secondary">В сад</Link>
            </section>
          </main>} />
        <Route path="/demo" element={<DemoShell />}>
          <Route index element={<Navigate to="garden" replace />} />
          <Route path="garden" element={<GardenPage />} />
          <Route path="care" element={<CarePage />} />
          <Route path="collection" element={<CollectionPage />} />
          <Route path="community" element={<LaterPage page="community" />} />
          <Route path="rankings" element={<LaterPage page="rankings" />} />
          <Route path="me" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<LaterPage page="missing" />} />
      </Routes>
    </DemoContext.Provider>
  );
}
