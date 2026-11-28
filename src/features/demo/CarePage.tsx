import { Camera, Check, Droplets, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PhotoPrint } from '../../components/BotanicalPrints';
import { PageHeading } from '../../components/PageHeading';
import { useDemo } from './DemoContext';
import { CARE_XP } from './demoState';
import { SoilCheck } from './SoilCheck';

function WeeklyPhoto() {
  const { t } = useTranslation();
  const { state, dispatch } = useDemo();
  return (
    <section id="photo" className="panel photo-panel" aria-labelledby="photo-title" tabIndex={-1}>
      <header className="album-heading"><Camera size={22} aria-hidden="true" /><div><h2 id="photo-title">{t('care.photoTitle')}</h2><p>{t('care.photoHelp')}</p></div></header>
      <div className="comparison">
        <figure><PhotoPrint early /><figcaption>{t('care.before')}</figcaption></figure>
        <figure><PhotoPrint /><figcaption>{t('care.after')}</figcaption></figure>
      </div>
      <div className="button-row">
        <button type="button" className="button primary" disabled={state.photoRecorded} onClick={() => dispatch({ type: 'recordPhoto' })}>
          {state.photoRecorded && <Check size={17} aria-hidden="true" />}{t(state.photoRecorded ? 'care.photoAdded' : 'care.usePhoto')}
        </button>
        {state.photoRecorded && <Link className="button secondary" to="/demo/collection">{t('care.viewCollection')}</Link>}
      </div>
      <div className="action-status" aria-live="polite">{state.photoRecorded && t('care.photoReward')}</div>
    </section>
  );
}

function Diary() {
  const { t } = useTranslation();
  const { state } = useDemo();
  return (
    <section className="panel diary-panel" id="diary" aria-labelledby="diary-title" tabIndex={-1}>
      <h2 id="diary-title">{t('care.diary')}</h2>
      <ol className="diary-list">
        {state.journal.slice().reverse().map((entry) => {
          const Icon = entry.kind === 'welcome' ? Sprout : Droplets;
          const isCare = entry.kind === 'care';
          return (
            <li key={entry.kind}>
              {entry.kind === 'photo' ? <PhotoPrint className="diary-print" /> : <span className="tile-icon sage"><Icon size={18} aria-hidden="true" /></span>}
              <div><h3>{t(`care.${entry.kind}Event`)}</h3><p>{t(isCare ? `care.${entry.outcome}` : `care.${entry.kind}Detail`)}</p>{isCare && <span className="small-tag">{t('care.earned', { xp: CARE_XP })}</span>}</div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function CarePage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeading title={t('care.title')} description={t('care.intro')} />
      <div className="care-grid"><WeeklyPhoto /><div className="garden-aside"><SoilCheck /><Diary /></div></div>
    </>
  );
}
