import { Check, Heart, Send } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GreenhouseIcon } from '../greenhouse/GreenhouseIcon';
import type { Plant } from './api';
import type { CommunityProps } from './contracts';
import { cardTemplates, useGameAction, useGameSnapshot, type Achievement, type CardTemplate, type Cosmetic, type Postcard } from './gameApi';
import { GiftArtwork, GiftExperience, GiftParcel } from './GiftExperience';
import { gameCopy, giftErrorMessage, type GameCopy } from './gameCopy';
import { FriendGiftInbox } from './FriendGifts';
import { LoadState, Problem, RefreshButton, ScreenHeading, Time } from './parts';

type GameContext = Pick<CommunityProps, 'client' | 'copy' | 'language'>;

export function HeartAction({ client, copy, language, sender, target, updated }: GameContext & {
  sender?: Plant; target: string; updated?: () => void;
}) {
  const game = gameCopy[language];
  const action = useGameAction(client, sender?.id);
  const [sent, setSent] = useState(false);
  if (!sender?.is_public || sender.id === target) return null;
  return <div className="bv-game-action">
    <button type="button" className="bv-button bv-secondary bv-heart-button" disabled={action.busy || sent} onClick={async () => {
      if (await action.submit('heart', { targetId: target })) { setSent(true); updated?.(); }
    }}><Heart size={17} aria-hidden="true" fill={sent ? 'currentColor' : 'none'} />{sent ? game.heartGiven : game.sendHeart}</button>
    {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
  </div>;
}

export function PostcardComposer({ client, copy, language, sender, target }: GameContext & { sender: Plant; target: Plant }) {
  const game = gameCopy[language];
  const action = useGameAction(client, sender.id);
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState<CardTemplate>('sunshine');
  const [caption, setCaption] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <section className="bv-card">
      <div className="bv-section-title"><Send size={19} aria-hidden="true" /><h2>{game.sendCard}</h2><span>{target.name}</span></div>
      {!open && <button type="button" className="bv-button bv-secondary bv-card-control" onClick={() => { setOpen(true); setSent(false); }}>{game.sendCard}</button>}
      {sent && <p className="bv-success" role="status">{game.cardSent}</p>}
      {open && <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        if (await action.submit('postcard', { targetId: target.id, template, caption: caption.trim() })) {
          setCaption('');
          setOpen(false);
          setSent(true);
        }
      }}>
        <div className="bv-gift-composer-preview"><GiftArtwork itemId={template} /><strong>{game.templates[template]}</strong></div>
        <label>{game.cardTemplate}<select value={template} onChange={(event) => setTemplate(event.target.value as CardTemplate)}>
          {cardTemplates.map((item) => <option key={item} value={item}>{game.templates[item]}</option>)}
        </select></label>
        <label>{game.cardNote}<textarea value={caption} maxLength={120} rows={2} onChange={(event) => setCaption(event.target.value)} /></label>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        <div className="bv-row">
          <button type="submit" className="bv-button bv-primary" disabled={action.busy}>{action.busy ? copy.saving : game.sendCardAction}</button>
          <button type="button" className="bv-button bv-secondary" disabled={action.busy} onClick={() => setOpen(false)}>{copy.cancel}</button>
        </div>
      </form>}
    </section>
  );
}

export function AchievementList({ earned, language }: { earned: Achievement[]; language: CommunityProps['language'] }) {
  const game = gameCopy[language];
  return <section className="bv-card">
    <div className="bv-game-section-title"><GreenhouseIcon name="trophy" /><h2>{game.achievements}</h2></div>
    {earned.length === 0 ? <p>{game.achievementsEmpty}</p> : <ul className="bv-list bv-achievements">
      {earned.map((item) => <li key={item.id} data-earned={!!item.earnedAt}>
        <GreenhouseIcon name="star" />
        <strong>{game.badges[item.id as keyof typeof game.badges] ?? item.title}</strong>
        {item.earnedAt ? <Time value={item.earnedAt} language={language} /> : <small>{game.achievementLocked}</small>}
      </li>)}
    </ul>}
  </section>;
}

function cosmeticLabel(item: Cosmetic, game: GameCopy): string {
  return game.items[item.id as keyof typeof game.items] ?? item.title;
}

function Surprise({ client, copy, language, plant, opened, changed }: GameContext & { plant: Plant; opened: boolean; changed: () => void }) {
  const game = gameCopy[language];
  const action = useGameAction(client, plant.id);
  const [reveal, setReveal] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <section className="bv-card bv-surprise bv-gift-invitation">
      <GiftParcel />
      <div><h2>{game.surpriseTitle}</h2><p>{opened ? game.surpriseOpened : game.surpriseIntro}</p></div>
      <button ref={trigger} type="button" className="bv-button bv-primary" disabled={action.busy} onClick={async () => {
        if (opened) { setReveal(true); return; }
        if (await action.submit('package', {})) { setReveal(true); changed(); }
      }}>{action.busy ? copy.saving : opened ? language === 'ru' ? 'Распаковать ещё раз' : 'Unwrap again' : game.freeSurprise}</button>
      {reveal && <GiftExperience plant={plant} language={language} rewardId="badge_moon" rewardLabel={game.items.badge_moon} mode="gift"
        onClose={() => { setReveal(false); requestAnimationFrame(() => trigger.current?.focus()); }} onEquip={async () => {
          if (!await action.submit('equip', { itemId: 'badge_moon' })) return false;
          changed(); return true;
        }} />}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
    </section>
  );
}

function CosmeticCard({ client, copy, language, plant, item, owned, equipped, coins, changed }: GameContext & {
  plant: Plant; item: Cosmetic; owned: boolean; equipped: boolean; coins: number; changed: () => void;
}) {
  const game = gameCopy[language];
  const action = useGameAction(client, plant.id);
  const [done, setDone] = useState('');
  const [reveal, setReveal] = useState<'gift' | 'equip'>();
  const giftError = giftErrorMessage(game, action.errorCode);
  const trigger = useRef<HTMLButtonElement>(null);
  return <article className="bv-card bv-cosmetic-card bv-gift-catalog-card">
    <GiftArtwork itemId={item.id} className="bv-gift-catalog-art" />
    <div><h3>{cosmeticLabel(item, game)}</h3><p>{game.cosmeticKinds[item.slot]}</p></div>
    <span className="bv-cost"><GreenhouseIcon name="coin" />{owned ? game.itemOwned : item.price ? item.price + ' ' + game.coins.toLocaleLowerCase(language) : game.itemFree}</span>
    {owned ? (
      <button ref={trigger} type="button" className="bv-button bv-secondary" disabled={action.busy} onClick={async () => {
        if (await action.submit('equip', equipped ? { itemId: null, slot: item.slot } : { itemId: item.id })) {
          changed();
          setDone(game.itemChanged);
          if (!equipped) setReveal('equip');
        }
      }}>{equipped ? game.unequip : game.equip}</button>
    ) : item.packageOnly ? <p>{item.giftable ? game.giftOnly : game.surpriseTitle}</p> : (
      <button ref={trigger} type="button" className="bv-button bv-primary" disabled={action.busy || coins < item.price} title={coins < item.price ? game.insufficientCoins : undefined} onClick={async () => {
        if (await action.submit('buy', { itemId: item.id })) {
          changed();
          setDone(game.itemBought);
          setReveal('gift');
        }
      }}>{game.buy}</button>
    )}
    {equipped && <span className="bv-equipped"><Check size={16} aria-hidden="true" />{game.itemEquipped}</span>}
    {done && <span role="status" className="bv-sr-only">{done}</span>}
    {reveal && <GiftExperience plant={plant} language={language} rewardId={item.id} rewardLabel={cosmeticLabel(item, game)} mode={reveal}
      onClose={() => { setReveal(undefined); requestAnimationFrame(() => trigger.current?.focus()); }} onEquip={reveal === 'gift' ? async () => {
        if (!await action.submit('equip', { itemId: item.id })) return false;
        changed(); return true;
      } : undefined} />}
    {action.error !== null && <Problem title={giftError ?? copy.serverError} error={giftError ? '' : action.error} />}
    {action.errorCode === 'BVG06' && <Link className="bv-button bv-secondary" to="/online/mail">{game.mailbox}</Link>}
  </article>;
}

export function Collection({ client, copy, language, activePlant }: CommunityProps) {
  const game = gameCopy[language];
  const query = useGameSnapshot(client, activePlant?.id);
  const [tab, setTab] = useState<'inventory' | 'shop'>('inventory');
  const wallet = query.data?.wallet;
  const items = wallet?.catalog.filter((item) => tab === 'shop' || wallet.owned.includes(item.id));

  return <div className="bv-stack">
    <ScreenHeading title={game.collection} tools={activePlant && <RefreshButton pending={query.pending} onClick={query.refresh} copy={copy} />}>
      {activePlant ? activePlant.name + ' · ' + game.collectionIntro : game.choosePlantFirst}
    </ScreenHeading>
    {activePlant && <LoadState state={query} copy={copy} />}
    {wallet && activePlant && <>
      <Surprise key={activePlant.id} client={client} copy={copy} language={language} plant={activePlant} opened={wallet.packageOpened} changed={query.refresh} />
      <span className="bv-wallet-line"><GreenhouseIcon name="coin" />{wallet.coins} {game.coins.toLocaleLowerCase(language)}</span>
      <div className="bv-segment" role="group" aria-label={game.collection}>
        <button type="button" aria-pressed={tab === 'inventory'} onClick={() => setTab('inventory')}>{game.inventory}</button>
        <button type="button" aria-pressed={tab === 'shop'} onClick={() => setTab('shop')}>{game.shop}</button>
      </div>
      {!items?.length ? <p className="bv-well">{game.noItems}</p> : <div className="bv-plant-grid">
        {items.map((item) => <CosmeticCard key={activePlant.id + item.id} client={client} copy={copy} language={language} plant={activePlant} item={item}
          coins={wallet.coins} owned={wallet.owned.includes(item.id)} equipped={wallet.equipped[item.slot] === item.id} changed={query.refresh} />)}
      </div>}
      <AchievementList earned={query.data?.achievements ?? []} language={language} />
    </>}
  </div>;
}

export function Mailbox({ client, copy, language, activePlant }: CommunityProps) {
  const game = gameCopy[language];
  const query = useGameSnapshot(client, activePlant?.id);
  const action = useGameAction(client, activePlant?.id);
  const [open, setOpen] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [reveal, setReveal] = useState<{ card: Postcard; plant: Plant }>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const snapshot = query.data;

  return <div className="bv-stack">
    <ScreenHeading title={game.mailbox} tools={activePlant && <RefreshButton copy={copy} pending={query.pending} onClick={query.refresh} />}>
      {activePlant ? game.mailboxIntro : game.choosePlantFirst}
    </ScreenHeading>
    {activePlant && <LoadState state={query} copy={copy} />}
    {snapshot && activePlant && <>
      <label className="bv-card bv-mail-preference"><input type="checkbox" checked={snapshot.wallet.allowPostcards} disabled={action.busy || query.pending} onChange={async (event) => {
        setSaved(false);
        if (await action.submit('mail_preferences', { allowPostcards: event.target.checked })) { setSaved(true); query.refresh(); }
      }} />{game.allowPostcards}</label>
      {saved && <p className="bv-success" role="status">{game.mailboxPreference}</p>}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
      <FriendGiftInbox key={'gifts/' + activePlant.id} client={client} copy={copy} language={language} plant={activePlant} snapshot={snapshot} refresh={query.refresh} refreshing={query.pending} />
      <Surprise key={activePlant.id} client={client} copy={copy} language={language} plant={activePlant} opened={snapshot.wallet.packageOpened} changed={query.refresh} />
      <Link to="/online/messages" className="bv-feature-link"><GreenhouseIcon name="mail" /><strong>{copy.messages}</strong></Link>
      <section className="bv-card">
        <div className="bv-row bv-spread">
          <h2>{game.notifications}</h2>
          {snapshot.notifications.some((event) => !event.isRead) && <button type="button" className="bv-button bv-secondary" disabled={action.busy || query.pending} onClick={async () => {
            if (await action.submit('notifications_read', {})) query.refresh();
          }}>{game.markAllRead}</button>}
        </div>
        {!snapshot.notifications.length ? <p>{game.noNotifications}</p> : <ul className="bv-list bv-journal-list">
          {snapshot.notifications.map((event) => <li className="bv-journal-entry" key={event.id}>
            <div className="bv-row bv-spread"><strong>{event.fromName} · {game.events[event.kind]}</strong><Time value={event.createdAt} language={language} /></div>
            {!event.isRead && <span className="bv-new-mail">{game.newMail}</span>}
          </li>)}
        </ul>}
      </section>
      {!snapshot.mail.length ? <p className="bv-well">{game.noPostcards}</p> : <div className="bv-mail-grid">
        {snapshot.mail.map((card) => <article className="bv-card bv-postcard" key={card.id} data-postcard={card.template}>
          <GiftArtwork itemId={card.template} className="bv-gift-mail-art" />
          <div><h2>{game.templates[card.template] ?? card.template}</h2><p>{game.receivedFrom} {card.fromName} · <Time value={card.createdAt} language={language} /></p></div>
          {!card.readAt && <span className="bv-new-mail">{game.newMail}</span>}
          {open === card.id && !reveal && card.caption && <p className="bv-text bv-postcard-note">{card.caption}</p>}
          <button type="button" aria-expanded={open === card.id} disabled={action.busy} className="bv-button bv-secondary" onClick={async (event) => {
            if (open === card.id) { setOpen(undefined); return; }
            trigger.current = event.currentTarget;
            if (!card.readAt) {
              if (!await action.submit('mail_read', { mailId: card.id })) return;
              query.refresh();
            }
            setOpen(card.id); setReveal({ card, plant: activePlant });
          }}>{open === card.id ? copy.close : game.markRead}</button>
        </article>)}
      </div>}
      {reveal && <GiftExperience plant={reveal.plant} language={language} rewardId={reveal.card.template}
        rewardLabel={game.templates[reveal.card.template]} mode="postcard" sender={reveal.card.fromName} caption={reveal.card.caption ?? undefined}
        onClose={() => { setReveal(undefined); requestAnimationFrame(() => { if (trigger.current?.isConnected) trigger.current.focus(); }); }} />}
    </>}
  </div>;
}
