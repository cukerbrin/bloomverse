import { Search } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { followColumns, getOlderFilter, pageSize, plantColumns, readResult, searchFilter, speciesOptions, type Follow, type Plant } from './api';
import type { CommunityProps } from './contracts';
import { speciesLabel } from './copy';
import { gameCopy } from './gameCopy';
import { HeartAction } from './GameSocial';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { useOnlinePages } from './pagination';
import { LoadState, PlantAvatar, Problem, PublicPlantHint, RefreshButton, ScreenHeading } from './parts';

function FriendCard({ plant, followed, followingBusy, refreshFollows, blocked, ...community }: CommunityProps & {
  plant: Plant;
  followed: boolean;
  followingBusy: boolean;
  refreshFollows: () => void;
  blocked: () => void;
}) {
  const { client, activePlant, copy, language, report } = community;
  const action = useOnlineAction();
  const game = gameCopy[language];
  return (
    <article className="bv-card bv-plant-card">
      <div className="bv-person"><PlantAvatar plant={plant} className="bv-portrait" /><div><h2><Link to={'/online/profile/' + plant.id}>{plant.name}</Link></h2><p>{speciesLabel(copy, plant.species)}</p></div></div>
      {plant.bio && <p className="bv-text">{plant.bio}</p>}
      {activePlant?.is_public && (
        <div className="bv-row">
          <button className={'bv-button ' + (followed ? 'bv-secondary' : 'bv-primary')} type="button" disabled={action.busy || followingBusy} onClick={async () => {
            if (await action.run(() => readResult(client.rpc('bv_follow_plant', {
              p_from_plant_id: activePlant.id, p_to_plant_id: plant.id, p_following: !followed,
            })))) refreshFollows();
          }}>{followed ? copy.unfollow : copy.follow}</button>
          <Link className="bv-button bv-secondary" to={'/online/messages?plant=' + plant.id}>{copy.writeMessage}</Link>
          <HeartAction client={client} copy={copy} language={language} sender={activePlant} target={plant.id} />
        </div>
      )}
      <div className="bv-row">
        <Link className="bv-text-button" to={'/online/profile/' + plant.id}>{game.publicProfile}</Link>
        <button className="bv-text-button" type="button" onClick={() => report({ type: 'plant', id: plant.id })}>{copy.report}</button>
        <button className="bv-text-button" type="button" disabled={action.busy} onClick={async () => {
          if (window.confirm(copy.confirmBlock) && await action.run(() => readResult(client.rpc('bv_block_plant', { p_target_plant_id: plant.id, p_blocked: true })))) blocked();
        }}>{copy.block}</button>
      </div>
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
    </article>
  );
}

export function Friends(props: CommunityProps) {
  const { client, copy, activePlant, ownPlants } = props;
  const [draftSearch, setDraftSearch] = useState('');
  const [search, setSearch] = useState('');
  const [version, setVersion] = useState(0);
  const activeId = activePlant?.id;
  const load = useCallback(async (before?: Plant) => {
    const query = client.from('bv_plants').select(plantColumns).eq('is_public', true)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(pageSize);
    for (const own of ownPlants) query.neq('id', own.id);
    if (search) {
      const species = speciesOptions.filter((entry) => copy[entry.label].toLocaleLowerCase().includes(search.toLocaleLowerCase()));
      const matchSpecies = species.map(({ value }) => 'species.eq.' + value);
      query.or([searchFilter(search), ...matchSpecies].join(','));
    }
    if (before) query.or(getOlderFilter(before));
    return readResult(query.overrideTypes<Plant[]>());
  }, [client, copy, ownPlants, search]);
  const plants = useOnlinePages(search + '/' + version, load);
  const readFollows = useCallback(async () => {
    if (!activeId) return [];
    return readResult(client.from('bv_follows').select(followColumns).eq('from_plant_id', activeId).overrideTypes<Follow[]>());
  }, [client, activeId]);
  const follows = useOnlineQuery(activeId ?? '', readFollows);
  const followedIds = new Set(follows.data?.map((follow) => follow.to_plant_id));

  return (
    <div className="bv-stack">
      <ScreenHeading title={copy.friends} tools={<RefreshButton copy={copy} pending={plants.pending || follows.pending} onClick={() => { plants.refresh(); follows.refresh(); }} />}>{copy.friendsIntro}</ScreenHeading>
      {!activePlant?.is_public && <PublicPlantHint copy={copy} hasPlant={!!activePlant} />}
      <form className="bv-search" role="search" onSubmit={(event) => {
        event.preventDefault();
        setSearch(draftSearch.trim());
        plants.refresh();
      }}>
        <label className="bv-search-field">
          <Search size={18} aria-hidden="true" />
          <span className="bv-sr-only">{copy.search}</span>
          <input type="search" placeholder={copy.search} value={draftSearch} maxLength={60} onChange={(event) => setDraftSearch(event.target.value)} />
        </label>
        <button className="bv-button bv-primary" type="submit">{copy.searchAction}</button>
      </form>
      <LoadState state={plants} copy={copy} />
      <LoadState state={follows} copy={copy} />
      {plants.data?.length === 0 && <p className="bv-well">{copy.noPlants}</p>}
      {!!plants.data?.length && <div className="bv-plant-grid">
        {plants.data.map((plant) => <FriendCard key={plant.id} plant={plant} followed={followedIds.has(plant.id)} followingBusy={follows.pending || follows.error !== undefined} refreshFollows={follows.refresh} blocked={() => {
          setVersion((current) => current + 1);
          plants.refresh();
          follows.refresh();
        }} {...props} />)}
      </div>}
      {plants.moreError !== null && <Problem title={copy.loadError} error={plants.moreError} />}
      {plants.hasMore && <button type="button" className="bv-button bv-secondary bv-align-start" disabled={plants.moreBusy || plants.pending} onClick={() => void plants.more()}>{copy.more}</button>}
    </div>
  );
}
