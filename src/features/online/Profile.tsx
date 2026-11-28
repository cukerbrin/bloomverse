import { Clipboard, Download, LockKeyhole, Share2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { postColumns, readResult, type Plant, type Post } from './api';
import type { CommunityProps } from './contracts';
import { speciesLabel } from './copy';
import type { GamePlant, Leaderboard, PublicGameProfile } from './gameApi';
import { gameCopy } from './gameCopy';
import { FriendGiftComposer } from './FriendGifts';
import { PlantProgress, RoomScene } from './GameRoom';
import { AchievementList, HeartAction, PostcardComposer } from './GameSocial';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { LoadState, PlantAvatar, Problem, RefreshButton, ScreenHeading, Time } from './parts';

const profileIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function downloadPlantCard(plant: GamePlant, details: { species: string; level: string; title: string; motto: string; where?: string; ranking?: string }) {
  const avatar = new Image();
  avatar.src = '/greenhouse/' + plant.avatar + '.png';
  await avatar.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');

  const gradient = ctx.createLinearGradient(0, 0, 1080, 1350);
  gradient.addColorStop(0, '#fff5dc');
  gradient.addColorStop(1, '#f4d28b');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.strokeStyle = '#346049';
  ctx.lineWidth = 8;
  ctx.strokeRect(38, 38, 1004, 1274);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#244935';
  ctx.font = 'bold 38px Nunito, sans-serif';
  ctx.fillText('BLOOMVERSE', 540, 130);
  ctx.font = '28px Nunito, sans-serif';
  ctx.fillText(details.motto, 540, 177, 900);
  const scale = Math.min(730 / avatar.naturalWidth, 680 / avatar.naturalHeight);
  const width = avatar.naturalWidth * scale;
  const height = avatar.naturalHeight * scale;
  ctx.drawImage(avatar, (1080 - width) / 2, 218 + (680 - height) / 2, width, height);
  ctx.font = 'bold 72px Nunito, sans-serif';
  ctx.fillText(plant.name, 540, 982, 875);
  ctx.font = '42px Nunito, sans-serif';
  ctx.fillText(details.species + ' · ' + details.level, 540, 1052, 875);
  ctx.font = 'bold 35px Nunito, sans-serif';
  ctx.fillText(details.title, 540, 1116, 875);
  ctx.font = '26px Nunito, sans-serif';
  if (details.ranking) ctx.fillText(details.ranking, 540, 1177, 935);
  if (details.where) ctx.fillText(details.where, 540, 1250, 915);

  const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG creation failed.')), 'image/png'));
  const url = URL.createObjectURL(image);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bloomverse-plant.png';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function SharePanel({ plant, owner, level, achievement, ...props }: CommunityProps & { plant: GamePlant; owner: boolean; level: number; achievement?: string }) {
  const { client, copy, language } = props;
  const game = gameCopy[language];
  const [agrees, setAgrees] = useState(false);
  const [copied, setCopied] = useState(false);
  const action = useOnlineAction();
  const profileLink = plant.isPublic ? new URL('/online/profile/' + plant.id, window.location.origin).href : undefined;
  const species = speciesLabel(copy, plant.species);
  const title = achievement || game.personalities[plant.personality];

  return (
    <section className="bv-card bv-share-panel">
      <div className="bv-section-title"><Share2 size={21} aria-hidden="true" /><h2>{game.share}</h2></div>
      <p>{profileLink ? game.shareMembers : game.localCard}</p>
      {profileLink && <div className="bv-row">
        <input className="bv-share-url" aria-label={game.copyProfile} value={profileLink} readOnly onFocus={(event) => event.target.select()} />
        <button type="button" className="bv-button bv-secondary" disabled={action.busy} onClick={async () => {
          if (await action.run(() => navigator.clipboard.writeText(profileLink))) setCopied(true);
        }}><Clipboard size={17} aria-hidden="true" />{game.copyProfile}</button>
        {typeof navigator.share === 'function' && <button type="button" className="bv-button bv-secondary" onClick={() => void action.run(async () => {
          try { await navigator.share({ title: plant.name, url: profileLink }); }
          catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) throw error; }
        })}><Share2 size={17} aria-hidden="true" />{game.shareLink}</button>}
      </div>}
      {copied && <p className="bv-success" role="status">{game.profileCopied}</p>}
      {owner && <div className="bv-share-preview">
        <div className="bv-share-art"><PlantAvatar plant={plant} /><div><strong>BLOOMVERSE</strong><h3>{plant.name}</h3><span>{species} · {game.level} {level}</span></div></div>
        <label className="bv-mail-preference"><input type="checkbox" checked={agrees} onChange={(event) => setAgrees(event.target.checked)} />{game.shareConsent}</label>
        <button type="button" className="bv-button bv-primary" disabled={!agrees || action.busy} onClick={() => void action.run(async () => {
          let ranking: string | undefined;
          if (profileLink) {
            const result = await client.rpc('bv_game_leaderboard');
            const board = result.error ? null : result.data as Leaderboard | null;
            if (board) {
              const happiness = board.happiness.find((entry) => entry.plantId === plant.id);
              const love = board.popularity.find((entry) => entry.plantId === plant.id);
              const place = happiness ?? love;
              if (place) ranking = (happiness ? game.happiest : game.mostLoved) + ' · ' + game.rank + ' ' + place.rank + ' · ' + new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(board.seasonStart));
            }
          }
          await downloadPlantCard(plant, { species, title, level: game.level + ' ' + level, motto: game.makeStar, where: profileLink, ranking });
        })}>
          <Download size={17} aria-hidden="true" />{game.downloadCard}
        </button>
      </div>}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
    </section>
  );
}

function ProfileSocial({ target, targetActivated, mutualPlantIds, changed, ...props }: CommunityProps & {
  target: Plant; targetActivated: boolean; mutualPlantIds?: string[]; changed: () => void;
}) {
  const { client, copy, language, activePlant, report } = props;
  const game = gameCopy[language];
  const navigate = useNavigate();
  const sender = activePlant?.is_public ? activePlant : undefined;
  const senderId = sender?.id;
  const load = useCallback(async () => {
    if (!senderId) return false;
    const response = await client.from('bv_follows').select('from_plant_id,to_plant_id')
      .eq('from_plant_id', senderId).eq('to_plant_id', target.id).limit(1);
    if (response.error) throw response.error;
    return Boolean(response.data?.length);
  }, [client, senderId, target.id]);
  const followed = useOnlineQuery((senderId ?? '') + '/' + target.id, load);
  const action = useOnlineAction();

  return <>
    <div className="bv-card bv-profile-actions">
      <div className="bv-row">
        {sender && <>
          <HeartAction client={client} copy={copy} language={language} sender={sender} target={target.id} updated={changed} />
          <button type="button" className="bv-button bv-secondary" disabled={action.busy || followed.pending || followed.error !== undefined} onClick={async () => {
            if (await action.run(() => readResult(client.rpc('bv_follow_plant', { p_from_plant_id: sender.id, p_to_plant_id: target.id, p_following: !followed.data })))) {
              followed.refresh();
              changed();
            }
          }}>{followed.data ? game.unfollowProfile : game.followProfile}</button>
          <Link className="bv-button bv-secondary" to={'/online/messages?plant=' + target.id}>{copy.writeMessage}</Link>
        </>}
        <button type="button" className="bv-text-button" onClick={() => report({ type: 'plant', id: target.id })}>{copy.report}</button>
        <button type="button" className="bv-text-button" disabled={action.busy} onClick={async () => {
          if (window.confirm(copy.confirmBlock) && await action.run(() => readResult(client.rpc('bv_block_plant', { p_target_plant_id: target.id, p_blocked: true })))) {
            navigate('/online/friends', { replace: true });
          }
        }}>{copy.block}</button>
      </div>
      {followed.error !== undefined && <Problem title={copy.loadError} error={followed.error} />}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
    </div>
    <FriendGiftComposer key={(sender?.id ?? '') + '/' + target.id} client={client} copy={copy} language={language} sender={sender} target={target}
      targetActivated={targetActivated} mutual={sender && mutualPlantIds?.includes(sender.id)} />
    {sender && <PostcardComposer client={client} copy={copy} language={language} sender={sender} target={target} />}
  </>;
}

function ProfilePosts({ id, client, copy, language }: Pick<CommunityProps, 'client' | 'copy' | 'language'> & { id: string }) {
  const game = gameCopy[language];
  const load = useCallback(() => readResult(client.from('bv_posts').select(postColumns).eq('plant_id', id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(12).overrideTypes<Post[]>()), [client, id]);
  const posts = useOnlineQuery(id, load);
  return <section className="bv-card">
    <h2>{game.publicActivity}</h2>
    <LoadState state={posts} copy={copy} />
    {posts.data?.length === 0 && <p>{game.ownActivityEmpty}</p>}
    {!!posts.data?.length && <ul className="bv-list bv-journal-list">
      {posts.data.map((post) => <li className="bv-journal-entry" key={post.id}>
        <Time value={post.created_at} language={language} /><p className="bv-text">{post.body}</p>
      </li>)}
    </ul>}
  </section>;
}

export function Profile(props: CommunityProps & { selectPlant: (id: string) => void }) {
  const { client, copy, language, ownPlants, selectPlant } = props;
  const { plantId } = useParams();
  const valid = plantId && profileIdPattern.test(plantId);
  const game = gameCopy[language];
  const own = ownPlants.some((plant) => plant.id === plantId);
  const load = useCallback(async () => {
    if (!plantId || !valid) return null;
    const response = await client.rpc('bv_game_public_profile', { p_plant_id: plantId });
    if (response.error?.code === '42501') return null;
    return readResult<PublicGameProfile>(Promise.resolve(response));
  }, [client, plantId, valid]);
  const profile = useOnlineQuery(plantId ?? '', load);
  const data = profile.data;
  const target: Plant | undefined = data ? {
    ...data.plant, is_public: data.plant.isPublic, created_at: data.plant.createdAt,
  } : undefined;

  return (
    <div className="bv-stack">
      <Link className="bv-back" to={own ? '/online/garden' : '/online/friends'}>{own ? game.backGarden : copy.friends}</Link>
      <ScreenHeading title={game.plantProfile} tools={valid && <RefreshButton copy={copy} pending={profile.pending} onClick={profile.refresh} />}>
        {own ? copy.garden : undefined}
      </ScreenHeading>
      <LoadState state={profile} copy={copy} />
      {profile.data === null && <p className="bv-well">{game.noProfile}</p>}
      {data && target && <>
        <RoomScene key={target.id} plant={target} game={game} language={language} species={speciesLabel(copy, target.species)}
          text={game.personalities[data.plant.personality]} equipped={data.equipped} />
        <PlantProgress progress={data.progress} game={game} />
        <div className="bv-card bv-profile-summary">
          {data.plant.bio && <p className="bv-text">{data.plant.bio}</p>}
          {!data.plant.isPublic && <p className="bv-row"><LockKeyhole size={17} aria-hidden="true" />{copy.private}</p>}
          <small>{game.moodInfo}</small>
          <p>{data.progress.photoFresh ? game.photoFresh : game.photoNeeded}</p>
          <dl className="bv-network">
            <div><dt>{game.followers}</dt><dd>{data.network.followers}</dd></div>
            <div><dt>{game.following}</dt><dd>{data.network.following}</dd></div>
            <div><dt>{game.mutualFriends}</dt><dd>{data.network.mutualFriends}</dd></div>
          </dl>
          {own && <div className="bv-row">
            <Link className="bv-button bv-primary" to={'/online/care/' + target.id}>{game.care}</Link>
            <Link className="bv-button bv-secondary" to="/online/photos" onClick={() => selectPlant(target.id)}>{game.photos}</Link>
          </div>}
        </div>
        {!own && <ProfileSocial key={target.id} target={target} targetActivated={!!data.plant.activatedAt}
          mutualPlantIds={data.network.mutualPlantIds} changed={profile.refresh} {...props} />}
        <AchievementList earned={data.achievements} language={language} />
        {(own || data.plant.isPublic) && <SharePanel key={target.id} plant={data.plant} owner={own} level={data.progress.level} achievement={data.achievements[0] && (game.badges[data.achievements[0].id as keyof typeof game.badges] ?? data.achievements[0].title)} {...props} />}
        <ProfilePosts id={target.id} client={client} copy={copy} language={language} />
      </>}
    </div>
  );
}
