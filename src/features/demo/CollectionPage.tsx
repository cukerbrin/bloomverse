import { useEffect, useRef, useState } from 'react';
import { Check, Leaf } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { DecorIcon } from '../../components/DecorIcon';
import { Greenhouse } from '../../components/Greenhouse';
import { PageHeading } from '../../components/PageHeading';
import { ParcelArtwork } from '../../components/ParcelArtwork';
import { PlantAvatar } from '../../components/PlantAvatar';
import { useDemo } from './DemoContext';
import { DECOR_ITEMS, availableDecor, nextParcel, type DecorItem, type Parcel } from './demoState';

function pickSurprise(items: DecorItem[]): DecorItem | undefined {
  return items[Math.floor(Math.random() * items.length)];
}

export function CollectionPage() {
  const { t } = useTranslation();
  const { state, dispatch } = useDemo();
  const [choosing, setChoosing] = useState(false);
  const [opened, setOpened] = useState<{ item: DecorItem; parcel: Parcel } | null>(null);
  const received = useRef<HTMLDivElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const surpriseButton = useRef<HTMLButtonElement>(null);
  const advancing = useRef(false);
  const remaining = availableDecor(state);
  const parcel = nextParcel(state);
  const displayedParcel = opened?.parcel ?? parcel;
  const canClaim = Boolean(parcel) && remaining.length > 0 && !opened;
  const wearingOpenedItem = Boolean(opened && state.equippedDecor === opened.item);

  useEffect(() => { if (choosing) firstChoice.current?.focus(); }, [choosing]);
  useEffect(() => {
    if (opened) received.current?.focus();
    else if (advancing.current) {
      surpriseButton.current?.focus();
      advancing.current = false;
    }
  }, [opened]);

  function claim(item: DecorItem) {
    if (!parcel || !canClaim) return;
    dispatch({ type: 'claimParcel', parcel, item });
    setOpened({ item, parcel });
    setChoosing(false);
  }

  function surprise() {
    const item = pickSurprise(remaining);
    if (item) claim(item);
  }

  return (
    <>
      <PageHeading title={t('collection.title')} description={t('collection.intro')}>
        <span className="page-badge"><Leaf size={16} aria-hidden="true" />{t('collection.progress', { count: state.inventory.length, total: DECOR_ITEMS.length })}</span>
      </PageHeading>
      <div className="collection-grid">
        <section className="panel parcel-panel" aria-labelledby="parcel-title">
          <div className="parcel-copy">
            <h2 id="parcel-title">{t(displayedParcel === 'welcome' ? 'collection.welcomeTitle' : displayedParcel === 'weekly' ? 'collection.weeklyTitle' : 'collection.name')}</h2>
            {!opened && <p>{t(parcel ? 'collection.eligible' : state.photoRecorded ? 'collection.done' : 'collection.noParcel')}</p>}
            {canClaim && <p className="odds">{t('collection.odds', { count: remaining.length })}</p>}
            <div className="parcel-result" tabIndex={-1} ref={received} aria-live="polite">
              {opened && state.inventory.includes(opened.item) && <strong>{t('collection.received', { item: t(`collection.items.${opened.item}`) })}</strong>}
            </div>
            {!opened && <div className="button-row parcel-actions">
              <button type="button" ref={surpriseButton} className="button secondary" disabled={!canClaim} onClick={surprise}>{t('collection.surprise')}</button>
              <button type="button" className="button secondary" disabled={!canClaim} aria-expanded={choosing} aria-controls="decor-grid" onClick={() => setChoosing(!choosing)}>{t('collection.choose')}</button>
            </div>}
            {opened && <div className="button-row parcel-receipt-actions">
              <button type="button" className="button primary" disabled={wearingOpenedItem} onClick={() => dispatch({ type: 'equipDecor', item: opened.item })}>
                {wearingOpenedItem && <Check size={16} aria-hidden="true" />}{t(wearingOpenedItem ? 'collection.alreadyWearing' : 'collection.wearNow')}
              </button>
              {parcel && <button type="button" className="button secondary" onClick={() => { advancing.current = true; setOpened(null); }}>{t('collection.nextParcel')}</button>}
            </div>}
            {!parcel && <Link className="inline-link" to={state.photoRecorded ? '/demo/garden' : '/demo/care#photo'}>{t(state.photoRecorded ? 'collection.backGarden' : 'care.openPhoto')}</Link>}
          </div>
          <div className="parcel-stage" aria-hidden="true">
            {opened && <DecorIcon item={opened.item} className="receipt-art" />}
            <ParcelArtwork className="parcel-art" open={Boolean(opened || !parcel)} />
          </div>
        </section>
        <section className="panel collection-preview" aria-labelledby="preview-title">
          <div className="mini-scene"><Greenhouse /><PlantAvatar className="preview-plant" personality={state.personality} decor={state.equippedDecor} /></div>
          <div className="preview-caption"><h2 id="preview-title">{t('collection.preview')}</h2><p aria-live="polite">{state.equippedDecor ? t('collection.equippedStatus', { item: t(`collection.items.${state.equippedDecor}`) }) : t('collection.noDecor')}</p></div>
        </section>
      </div>
      <section className="panel decor-panel" aria-labelledby="decor-title" id="decor-grid">
        <h2 id="decor-title">{t('collection.set')}</h2>
        {choosing && canClaim && <p className="choose-help">{t('collection.chooseHelp')}</p>}
        <ul className="decor-grid">
          {DECOR_ITEMS.map((item) => {
            const label = t(`collection.items.${item}`);
            const owned = state.inventory.includes(item);
            const equipped = state.equippedDecor === item;
            const choose = !owned && choosing && canClaim;
            return (
              <li className={`decor-item ${equipped ? 'decor-equipped' : ''} ${owned ? 'decor-owned' : ''}`} key={item}>
                <span className={`decor-tile decor-${item}`}><DecorIcon item={item} className="decor-art" /></span>
                <h3>{label}</h3>
                <span className="decor-status">{equipped && <Check size={14} aria-hidden="true" />}{t(equipped ? 'collection.equipped' : owned ? 'collection.owned' : 'collection.locked')}</span>
                {owned && <button type="button" className="button secondary" aria-label={t(equipped ? 'collection.removeItem' : 'collection.equipItem', { item: label })} onClick={() => dispatch({ type: 'equipDecor', item: equipped ? null : item })}>{t(equipped ? 'collection.remove' : 'collection.equip')}</button>}
                {choose && <button type="button" className="button secondary" ref={item === remaining[0] ? firstChoice : undefined} onClick={() => claim(item)}>{t('collection.pick', { item: label })}</button>}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
