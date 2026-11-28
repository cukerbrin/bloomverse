import { Gift } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import type { Plant } from './api';
import type { CommunityProps } from './contracts';
import { useGameAction, useGameSnapshot, type FriendGift, type GameSnapshot } from './gameApi';
import { gameCopy, giftErrorMessage } from './gameCopy';
import { GiftArtwork, GiftExperience, GiftParcel } from './GiftExperience';
import { LoadState, Problem, Time } from './parts';

type GameContext = Pick<CommunityProps, 'client' | 'copy' | 'language'>;

export function FriendGiftComposer({ client, copy, language, sender, target, targetActivated, mutual }: GameContext & {
  sender?: Plant;
  target: Plant;
  targetActivated: boolean;
  mutual: boolean | undefined;
}) {
  const game = gameCopy[language];
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState('');
  const [caption, setCaption] = useState('');
  const [sent, setSent] = useState(false);
  const canPrepare = Boolean(sender?.is_public && target.is_public && targetActivated && mutual !== false);
  const senderId = open && canPrepare ? sender?.id : undefined;
  const query = useGameSnapshot(client, senderId);
  const action = useGameAction(client, senderId);
  const trigger = useRef<HTMLButtonElement>(null);
  const wallet = query.data?.wallet;
  const items = useMemo(() => wallet?.catalog.filter((entry) => entry.giftable)
    .sort((a, b) => a.price - b.price || a.title.localeCompare(b.title, language)) ?? [], [wallet, language]);
  const selected = items.find((entry) => entry.id === item) ?? items[0];
  const activated = Boolean(query.data?.plant.activatedAt);
  const affordable = Boolean(selected && wallet && wallet.coins >= selected.price);
  const localizedError = giftErrorMessage(game, action.errorCode);
  const itemLabel = (id: string, fallback: string) => game.items[id as keyof typeof game.items] ?? fallback;

  function closeForm() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return (
    <section className="bv-card" aria-label={game.sendAGift}>
      <div className="bv-section-title"><Gift size={21} aria-hidden="true" /><h2>{game.sendAGift}</h2><span>{target.name}</span></div>
      {!canPrepare && <p className="bv-gift-form-hint">{sender?.is_public && targetActivated && mutual === false ? game.giftFriendsOnly : game.giftNeedsActivation}</p>}
      {canPrepare && !open && <button ref={trigger} type="button" className="bv-button bv-secondary bv-card-control" onClick={() => {
        setSent(false); setOpen(true);
      }}>{game.sendAGift}</button>}
      {sent && <p className="bv-success bv-gift-feedback" role="status">{game.giftSent}</p>}
      {open && canPrepare && <div className="bv-gift-form">
        <LoadState state={query} copy={copy} />
        {query.error !== undefined && <button type="button" className="bv-button bv-secondary" onClick={query.refresh}>{copy.retry}</button>}
        {query.data && !activated && <p>{game.giftNeedsActivation}</p>}
        {activated && wallet && !selected && <p>{game.noGiftItems}</p>}
        {activated && wallet && selected && <form className="bv-form" onSubmit={async (event) => {
          event.preventDefault();
          if (!affordable || query.pending) return;
          if (await action.submit('gift_send', { targetId: target.id, itemId: selected.id, caption: caption.trim() })) {
            setCaption('');
            setSent(true);
            closeForm();
          }
        }}>
          <p>{game.giftCostHelp} {game.giftOptInHelp}</p>
          <p className="bv-gift-form-hint">{game.giftLimit}</p>
          <label>{game.giftItem}<select value={selected.id} onChange={(event) => setItem(event.target.value)} disabled={action.busy}>
            {items.map((entry) => <option key={entry.id} value={entry.id}>{itemLabel(entry.id, entry.title)}</option>)}
          </select></label>
          <div className="bv-gift-composer-preview bv-friend-gift-preview">
            <GiftArtwork itemId={selected.id} />
            <div>
              <strong>{itemLabel(selected.id, selected.title)}</strong>
              <dl><div><dt>{game.giftPrice}</dt><dd>{selected.price ? selected.price + ' ' + game.coins.toLocaleLowerCase(language) : game.itemFree}</dd></div>
                <div><dt>{game.giftBalance}</dt><dd>{wallet.coins} {game.coins.toLocaleLowerCase(language)}</dd></div></dl>
            </div>
          </div>
          <label>{game.giftNote}<textarea rows={2} value={caption} maxLength={120} disabled={action.busy} onChange={(event) => setCaption(event.target.value)} /></label>
          {!affordable && <p className="bv-gift-form-hint">{game.insufficientCoins}</p>}
          {action.error !== null && <Problem title={localizedError ?? game.giftUnavailable} error="" />}
          <div className="bv-row">
            <button type="submit" className="bv-button bv-primary" disabled={action.busy || query.pending || !affordable}>{action.busy ? copy.saving : game.sendGift}</button>
            <button type="button" className="bv-button bv-secondary" disabled={action.busy} onClick={closeForm}>{copy.cancel}</button>
          </div>
        </form>}
        {(!activated || !selected) && <button type="button" className="bv-button bv-secondary" onClick={closeForm}>{copy.close}</button>}
      </div>}
    </section>
  );
}

export function FriendGiftInbox({ client, copy, language, plant, snapshot, refresh, refreshing }: GameContext & {
  plant: Plant; snapshot: GameSnapshot; refresh: () => void; refreshing: boolean;
}) {
  const game = gameCopy[language];
  const action = useGameAction(client, plant.id);
  const [saved, setSaved] = useState(false);
  const [reveal, setReveal] = useState<FriendGift>();
  const [errorSource, setErrorSource] = useState<'preferences' | 'open' | 'equip'>('open');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const gifts = snapshot.gifts ?? [];
  const localizedError = giftErrorMessage(game, action.errorCode);
  const heading = useId();
  const details = useId();

  const label = (gift: FriendGift) => game.items[gift.itemId as keyof typeof game.items]
    ?? snapshot.wallet.catalog.find((item) => item.id === gift.itemId)?.title ?? game.gifts;
  const reward = reveal && snapshot.wallet.catalog.find((item) => item.id === reveal.itemId);

  return (
    <section aria-labelledby={heading} className="bv-stack bv-friend-gifts">
      <div className="bv-card">
        <div className="bv-section-title"><Gift size={21} aria-hidden="true" /><h2 id={heading}>{game.gifts}</h2></div>
        <label className="bv-mail-preference bv-gift-opt-in"><input type="checkbox" checked={!!snapshot.wallet.allowGifts} disabled={action.busy || refreshing} aria-describedby={details} onChange={async (event) => {
          setSaved(false);
          setErrorSource('preferences');
          if (await action.submit('gift_preferences', { allowGifts: event.target.checked })) {
            refresh();
            setSaved(true);
          }
        }} />{game.allowGifts}</label>
        <p className="bv-gift-form-hint" id={details}>{game.giftPreferenceHelp}</p>
        {saved && <p className="bv-success bv-gift-feedback" role="status">{game.giftPreferenceSaved}</p>}
        {action.error !== null && errorSource === 'preferences' && <Problem title={localizedError ?? copy.serverError} error={localizedError ? '' : action.error} />}
      </div>
      {!gifts.length ? <p className="bv-well">{game.noGifts}</p> : <div className="bv-mail-grid">
        {gifts.map((gift) => (
          <article className="bv-card bv-postcard bv-friend-gift-mail" key={gift.id}>
            {gift.openedAt ? <GiftArtwork itemId={gift.itemId} className="bv-gift-mail-art" /> : <GiftParcel className="bv-gift-mail-art" />}
            <div><h3>{gift.openedAt ? label(gift) : game.wrappedGift}</h3><p>{game.receivedFrom} {gift.fromName} · <Time value={gift.createdAt} language={language} /></p></div>
            {!gift.openedAt && <span className="bv-new-mail">{game.newMail}</span>}
            {gift.caption && <p className="bv-text bv-postcard-note">{gift.caption}</p>}
            <button type="button" className={'bv-button ' + (gift.openedAt ? 'bv-secondary' : 'bv-primary')} disabled={action.busy || refreshing}
              onClick={async (event) => {
                trigger.current = event.currentTarget;
                if (!gift.openedAt) {
                  setErrorSource('open');
                  if (!await action.submit('gift_open', { giftId: gift.id })) return;
                  refresh();
                }
                setReveal(gift);
              }}>{gift.openedAt ? game.giftReplay : game.openGift}</button>
          </article>
        ))}
      </div>}
      {action.error !== null && errorSource === 'open' && <Problem title={localizedError ?? copy.serverError} error={localizedError ? '' : action.error} />}
      {reveal && (
        <GiftExperience plant={plant} language={language} rewardId={reveal.itemId} rewardLabel={label(reveal)} mode="gift"
          sender={reveal.fromName} caption={reveal.caption ?? undefined}
          onClose={() => {
            setReveal(undefined);
            requestAnimationFrame(() => { if (trigger.current?.isConnected) trigger.current.focus(); });
          }}
          onEquip={reward && snapshot.wallet.equipped[reward.slot] === reward.id ? undefined : async () => {
            setErrorSource('equip');
            if (!await action.submit('equip', { itemId: reveal.itemId })) return false;
            refresh();
            return true;
          }}
        />
      )}
    </section>
  );
}
