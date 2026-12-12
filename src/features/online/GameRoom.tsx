import { Camera } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { GreenhouseIcon, type GreenhouseIconName } from '../greenhouse/GreenhouseIcon';
import type { Plant } from './api';
import type { CommunityProps } from './contracts';
import { speciesLabel, type OnlineLanguage } from './copy';
import { giftReaction } from './giftReactions';
import { GiftArtwork } from './GiftExperience';
import { type Progress, type Wallet, useGameSnapshot } from './gameApi';
import { gameCopy, type GameCopy } from './gameCopy';
import { LoadState } from './parts';
import { WidgetLinks } from './WidgetLinks';
import { PlantVitals } from './PlantVitals';
import './game.css';
import { RoomCompanion } from '../monstera/RoomCompanion';

type ScenePlant = Pick<Plant, 'id' | 'name' | 'avatar' | 'species'>;

export function RoomScene({ plant, species, text, game, language, equipped, children, compact = false }: {
  plant: ScenePlant; species: string; text?: string; game: GameCopy; language: OnlineLanguage; equipped?: Wallet['equipped']; children?: ReactNode; compact?: boolean;
}) {
  const [greeted, setGreeted] = useState(false);
  // A decoration compliment is temporary; it must not silence subsequent pet dialogue.
  useEffect(() => {
    if (!greeted) return;
    const timer = window.setTimeout(() => setGreeted(false), 5000);
    return () => window.clearTimeout(timer);
  }, [greeted]);
  const badge = equipped?.badge;
  const favorite = equipped?.badge ?? equipped?.pot ?? equipped?.room;
  const custom = { '--bv-plant-room': 'url(/greenhouse/room-' + plant.avatar + '.png)' } as CSSProperties;
  return (
    <RoomCompanion key={`${plant.id}:${plant.avatar}`} plantId={plant.id} character={plant.avatar} name={plant.name} locale={language}
      touchLabel={game.greet} pot={equipped?.pot} badge={badge ? <GiftArtwork itemId={badge}/> : undefined} badgeClass="bv-room-badge bv-room-gift-badge"
      onTouch={() => setGreeted(true)}>
    {({ art, speech, controls, confirmed, muted }) => <>
    <section className={'bv-room' + (compact ? ' bv-room-vitals' : '')} style={custom} data-room={equipped?.room} data-pot={equipped?.pot}>
      <div className="bv-room-title">
        <span>{species}</span>
        <h2>{plant.name}</h2>
        {text && <p>{text}</p>}
        <p aria-live="polite" className="bv-room-greet">{!confirmed && !muted && greeted && favorite ? giftReaction(plant.avatar, favorite, 'equipped', language) : speech ?? game.greeting}</p>
      </div>
      <div className="bv-room-plant">{art}</div>
      <div aria-hidden="true" className="bv-room-sparks"><span>✦</span><span>✧</span><span>✦</span></div>
      {children}
    </section>
    {controls}
    </>}
    </RoomCompanion>
  );
}

export function PlantProgress({ progress, game }: { progress: Progress; game: GameCopy }) {
  return (
    <div className="bv-game-stats">
      <div className="bv-game-stat">
        <span><GreenhouseIcon name="star" />{game.level} <strong>{progress.level}</strong></span>
        <progress aria-label={game.nextLevel} max={100} value={progress.levelXp} />
        <small>{game.totalXp} · {progress.xp}</small>
      </div>
      <div className="bv-game-stat">
        <span><GreenhouseIcon name="care" />{game.mood}</span>
        <strong title={game.moodInfo}>{progress.happiness === null ? game.unscored : progress.happiness + '%'}</strong>
        <small>{game.moods[progress.mood]}</small>
      </div>
      <div className="bv-game-stat">
        <span><GreenhouseIcon name="heart" />{game.hearts}</span>
        <strong>{progress.heartCount}</strong>
      </div>
    </div>
  );
}

const activities = [
  { label: 'care', icon: 'care' },
  { label: 'profile', icon: 'star' },
  { label: 'photos', icon: 'friends' },
  { label: 'mailbox', icon: 'mail' },
  { label: 'collection', icon: 'collection' },
  { label: 'contests', icon: 'trophy' },
  { label: 'ranking', icon: 'heart' },
  { label: 'backup', icon: 'gift' },
] as const satisfies ReadonlyArray<{ label: keyof GameCopy; icon: GreenhouseIconName }>;

export function GardenRoom({ client, copy, language, plant, children }: Pick<CommunityProps, 'client' | 'copy' | 'language'> & {
  plant: Plant; children: ReactNode;
}) {
  const update = useGameSnapshot(client, plant.id);
  const game = gameCopy[language];
  const snapshot = update.data;
  const urls = {
    care: '/online/care/' + plant.id,
    profile: '/online/profile/' + plant.id,
    photos: '/online/photos',
    mailbox: '/online/mail',
    collection: '/online/collection',
    contests: '/online/contests',
    ranking: '/online/ranking',
    backup: '/online/settings#online-backup',
  };

  return (
    <>
      <RoomScene key={plant.id} plant={plant} game={game} language={language} species={speciesLabel(copy, plant.species)} equipped={snapshot?.wallet.equipped} text={game.roomGreeting} compact>
        {snapshot && <div className="bv-room-counters" aria-label={game.collection}>
          <Link to={urls.collection} title={game.coins}><GreenhouseIcon name="coin" /><span className="bv-sr-only">{game.coins} </span>{snapshot.wallet.coins}</Link>
          <Link to="/online/friends" title={game.heartsLeft}><GreenhouseIcon name="heart" /><span className="bv-sr-only">{game.heartsLeft} </span>{snapshot.wallet.heartsRemaining}</Link>
          <Link to={urls.mailbox} title={game.mailbox}><GreenhouseIcon name="mail" /><span className="bv-sr-only">{game.mailbox} </span>{snapshot.mail.filter((card) => !card.readAt).length + snapshot.notifications.filter((event) => !event.isRead).length + (snapshot.gifts ?? []).filter((gift) => !gift.openedAt).length}</Link>
        </div>}
        {children}
      </RoomScene>
      <LoadState state={update} copy={copy} />
      {update.error !== undefined && <button type="button" className="bv-button bv-secondary bv-align-start" onClick={update.refresh}>{copy.retry}</button>}
      {snapshot && <PlantVitals snapshot={snapshot} language={language} game={game} careUrl={urls.care} photosUrl={urls.photos} />}
      <WidgetLinks key={'widget-' + plant.id} plant={plant} client={client} language={language} />
      <nav className="bv-game-tiles" aria-label={game.activities}>
        {activities.map(({ label, icon }) => <Link to={urls[label]} key={label}>{label === 'photos' ? <Camera size={30} strokeWidth={1.8} aria-hidden="true" /> : <GreenhouseIcon name={icon} />}<span>{game[label]}</span></Link>)}
      </nav>
    </>
  );
}
