import { useState } from 'react';
import { Check, Droplets, MessageCircle, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Greenhouse } from '../../components/Greenhouse';
import { PhotoPrint } from '../../components/BotanicalPrints';
import { PageHeading } from '../../components/PageHeading';
import { ParcelArtwork } from '../../components/ParcelArtwork';
import { PlantAvatar } from '../../components/PlantAvatar';
import { useDemo } from './DemoContext';
import { LEVEL_XP, PERSONALITIES, remainingParcelCount } from './demoState';
import { SoilCheck } from './SoilCheck';

export function GardenPage() {
  const { t } = useTranslation();
  const { state, dispatch } = useDemo();
  const [greetings, setGreetings] = useState(0);
  const parcels = remainingParcelCount(state);
  const stage = 1 + Math.floor(state.xp / LEVEL_XP);
  const progress = state.xp % LEVEL_XP;
  const quote = `garden.${state.personality}${greetings % 2 === 0 ? 'Quiet' : 'Hello'}`;
  const showEquipped = state.equippedDecor && t(`collection.items.${state.equippedDecor}`);

  return (
    <>
      <PageHeading title={t('garden.title')} description={t('garden.intro')}>
        {!state.careOutcome && <Link className="button primary mobile-care-link" to="#soil-check"><Droplets size={17} aria-hidden="true" />{t('care.jump')}</Link>}
        {state.careOutcome && state.photoRecorded && <span className="page-badge"><Check size={16} aria-hidden="true" />{t('garden.visitComplete')}</span>}
      </PageHeading>
      <div className="garden-grid">
        <section className="panel garden-hero" aria-labelledby="plant-name">
          <div className="plant-scene">
            <Greenhouse />
            <div className="studio-label garden-name"><h2 id="plant-name">{t('garden.name')}</h2><p>{t('garden.species')}</p></div>
            <div className="plant-quote" aria-live="polite">{t(quote)}</div>
            <button type="button" className="plant-touch" aria-label={t('garden.hello')} onClick={() => setGreetings((count) => count + 1)}>
              <PlantAvatar key={greetings} className={`garden-plant ${greetings > 0 ? 'plant-reacts' : ''}`} personality={state.personality} decor={state.equippedDecor} />
            </button>
            {showEquipped && <span className="equipped-tag">{t('garden.equipTag', { item: showEquipped })}</span>}
          </div>
          <div className="plant-details">
            <div className="plant-controls">
              <button className="button secondary" type="button" onClick={() => setGreetings((count) => count + 1)}><MessageCircle size={17} aria-hidden="true" />{t('garden.helloAction')}</button>
              <label className="personality-select"><span>{t('garden.personality')}</span><select value={state.personality} onChange={(event) => {
                const personality = PERSONALITIES.find((option) => option === event.currentTarget.value);
                if (personality) dispatch({ type: 'setPersonality', personality });
                setGreetings(0);
              }}>
                {PERSONALITIES.map((personality) => <option key={personality} value={personality}>{t(`garden.${personality}`)}</option>)}
              </select></label>
            </div>
            <div className="plant-progress">
              <span className="level-tag"><Sprout size={17} aria-hidden="true" />{t('garden.level', { level: stage })}</span>
              <progress value={progress} max={LEVEL_XP} aria-label={t('garden.xp', { xp: progress, cap: LEVEL_XP })} />
              <span className="progress-label">{t('garden.xp', { xp: progress, cap: LEVEL_XP })}</span>
            </div>
            <div className="plant-score"><strong>{t('garden.happiness')} · {t('garden.newPlant')}</strong><span>{t('garden.happinessHelp')}</span></div>
          </div>
        </section>
        <div className="garden-aside">
          <SoilCheck />
          <section className="panel feature-card weekly-card" aria-labelledby="garden-photo-title">
            <div><h2 id="garden-photo-title">{t('care.photo')}</h2><p>{t(state.photoRecorded ? 'care.photoDone' : 'care.photoDesc')}</p><Link className="inline-link" to={state.photoRecorded ? '/demo/care#diary' : '/demo/care#photo'}>{t(state.photoRecorded ? 'care.openDiary' : 'care.openPhoto')}</Link></div>
            <PhotoPrint className="weekly-print" />
          </section>
          <section className="panel feature-card parcel-card" aria-labelledby="garden-parcel-title">
            <div><h2 id="garden-parcel-title">{t('collection.name')}</h2><p>{t(parcels > 0 ? 'collection.cardReady' : 'collection.cardWaiting')}</p><Link className="inline-link" to="/demo/collection">{t('collection.open')}</Link></div>
            <ParcelArtwork className="garden-parcel-art" open={parcels === 0} />
          </section>
        </div>
      </div>
    </>
  );
}
