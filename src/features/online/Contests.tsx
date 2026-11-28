import { ImageOff, Trophy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GreenhouseIcon } from '../greenhouse/GreenhouseIcon';
import { readResult, speciesOptions, type Species } from './api';
import type { CommunityProps } from './contracts';
import { speciesLabel } from './copy';
import { useGameAction, type Contest, type ContestEntry, type Leaderboard, type RankingEntry } from './gameApi';
import { gameCopy } from './gameCopy';
import { useOnlineQuery } from './hooks';
import { getOnlinePhotoBlob, listOnlinePhotos, type OnlinePhoto } from './PhotoApi';
import { LoadState, PlantAvatar, Problem, RefreshButton, ScreenHeading, Time } from './parts';

function RankCard({ entry, copy, language }: Pick<CommunityProps, 'copy' | 'language'> & { entry: RankingEntry }) {
  const game = gameCopy[language];
  return (
    <li className="bv-rank-card">
      <span className="bv-place" data-rank={entry.rank} aria-label={game.rank + ' ' + entry.rank}>{entry.rank}</span>
      <PlantAvatar className="bv-portrait" plant={entry} />
      <Link className="bv-rank-plant" to={'/online/profile/' + entry.plantId}>
        <strong>{entry.name}</strong><span>{speciesLabel(copy, entry.species)} · {game.level} {entry.level}</span>
      </Link>
      <span className="bv-rank-score"><strong>{entry.score}</strong><small>{game.score}</small></span>
    </li>
  );
}

export function Rankings({ client, copy, language }: CommunityProps) {
  const game = gameCopy[language];
  const [tab, setTab] = useState<'happiness' | 'popularity'>('happiness');
  const [species, setSpecies] = useState<Species | ''>('');
  const load = useCallback(() => readResult<Leaderboard>(client.rpc('bv_game_leaderboard')), [client]);
  const query = useOnlineQuery('rankings', load);
  const entries = query.data?.[tab].filter((entry) => !species || entry.species === species);
  const date = new Intl.DateTimeFormat(language, { timeZone: 'UTC', dateStyle: 'medium' });

  return <div className="bv-stack">
    <ScreenHeading title={game.ranking} tools={<RefreshButton copy={copy} pending={query.pending} onClick={query.refresh} />}>{game.rankingIntro}</ScreenHeading>
    <div className="bv-rank-heading">
      <GreenhouseIcon name="trophy" />
      <div><h2>{game.weekly}</h2>{query.data && <p><time dateTime={query.data.seasonStart}>{date.format(new Date(query.data.seasonStart))}</time> — <time dateTime={query.data.seasonEnd}>{date.format(new Date(query.data.seasonEnd))}</time></p>}</div>
    </div>
    <div className="bv-rank-controls">
      <div className="bv-segment" role="group" aria-label={game.ranking}>
        <button type="button" aria-pressed={tab === 'happiness'} onClick={() => setTab('happiness')}>{game.happiest}</button>
        <button type="button" aria-pressed={tab === 'popularity'} onClick={() => setTab('popularity')}>{game.mostLoved}</button>
      </div>
      <label className="bv-rank-filter">{copy.species}<select value={species} onChange={(event) => setSpecies(event.target.value as Species | '')}>
        <option value="">{game.allSpecies}</option>
        {speciesOptions.map((option) => <option key={option.value} value={option.value}>{copy[option.label]}</option>)}
      </select></label>
    </div>
    <LoadState state={query} copy={copy} />
    {entries?.length === 0 && <p className="bv-well">{game.noRanking}</p>}
    {!!entries?.length && <ol className="bv-list bv-ranking-table">
      {entries.map((entry) => <RankCard key={entry.plantId} entry={entry} copy={copy} language={language} />)}
    </ol>}
    {query.data && <p className="bv-well">{game.standingsHelp}</p>}
  </div>;
}

function ContestPhoto({ client, photoId, alt }: Pick<CommunityProps, 'client'> & { photoId: string; alt: string }) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [result, setResult] = useState<{ id: string; source?: string }>();

  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '160px' });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const abort = new AbortController();
    let source: string | undefined;
    void getOnlinePhotoBlob(client, photoId, abort.signal).then((blob) => {
      if (abort.signal.aborted) return;
      source = URL.createObjectURL(blob);
      setResult({ id: photoId, source });
    }, () => {
      if (!abort.signal.aborted) setResult({ id: photoId });
    });
    return () => {
      abort.abort();
      if (source) URL.revokeObjectURL(source);
    };
  }, [client, photoId, visible]);

  return <div className="bv-contest-image" ref={element}>
    {result?.id === photoId && result.source ? <img src={result.source} alt={alt} /> : <ImageOff size={26} aria-hidden="true" />}
  </div>;
}

function EnterContest({ contest, plantId, photos, changed, ...props }: CommunityProps & {
  contest: Contest; plantId: string; photos: OnlinePhoto[]; changed: () => void;
}) {
  const { client, copy, language } = props;
  const game = gameCopy[language];
  const action = useGameAction(client, plantId);
  const [selected, setSelected] = useState('');
  const [caption, setCaption] = useState('');
  const [sent, setSent] = useState(false);

  return <section className="bv-contest-enter">
    <h3>{game.contestEntry}</h3>
    {photos.length === 0 ? <p>{game.noContestPhoto} <Link to="/online/photos">{game.photos}</Link></p> : (
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        if (!photos.some((photo) => photo.id === selected)) return;
        if (await action.submit('contest_enter', { contestId: contest.id, photoId: selected, caption: caption.trim() })) {
          setCaption('');
          setSent(true);
          changed();
        }
      }}>
        <label>{game.choosePhoto}<select required value={selected} onChange={(event) => { setSelected(event.target.value); setSent(false); }}>
          <option value="">{game.choosePhoto}</option>
          {photos.map((photo) => <option key={photo.id} value={photo.id}>{photo.date}{photo.caption && ' · ' + photo.caption}</option>)}
        </select></label>
        {selected && <ContestPhoto key={selected} client={client} photoId={selected} alt={game.contestImage} />}
        <label>{game.contestCaption}<textarea rows={2} maxLength={120} value={caption} onChange={(event) => setCaption(event.target.value)} /></label>
        <button type="submit" className="bv-button bv-primary" disabled={action.busy || !selected}>{action.busy ? copy.saving : game.submitEntry}</button>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        {sent && <p className="bv-success" role="status">{game.entrySaved}</p>}
      </form>
    )}
  </section>;
}

function EntryCard({ entry, contest, ...props }: CommunityProps & {
  entry: ContestEntry; contest: Contest; voteFor: (entryId: string) => void; busy: boolean;
}) {
  const { client, copy, language, ownPlants, activePlant, report, voteFor, busy } = props;
  const game = gameCopy[language];
  const own = ownPlants.some((plant) => plant.id === entry.plantId);
  return (
    <li className="bv-contest-entry">
      <ContestPhoto client={client} photoId={entry.photoId} alt={game.contestImage} />
      <div className="bv-contest-entry-body">
        <div className="bv-person">
          <PlantAvatar plant={entry} className="bv-portrait" />
          <div><Link to={'/online/profile/' + entry.plantId}><strong>{entry.name}</strong></Link><p>{speciesLabel(copy, entry.species)}</p></div>
        </div>
        {entry.caption && <p className="bv-text">{entry.caption}</p>}
        {entry.votes !== null && <p>{game.votes} · <strong>{entry.votes}</strong>{entry.rank !== null && ' · ' + game.rank + ' ' + entry.rank}</p>}
        <div className="bv-row">
          {!own && contest.phase === 'voting' && !contest.hasVoted && activePlant?.is_public && <button type="button" className="bv-button bv-primary" disabled={busy} onClick={() => voteFor(entry.id)}>{game.vote}</button>}
          {!own && <button type="button" className="bv-text-button" onClick={() => report({ type: 'contest_entry', id: entry.id })}>{game.reportEntry}</button>}
        </div>
      </div>
    </li>
  );
}

const contestPhases = { upcoming: 'upcoming', submissions: 'entryOpen', voting: 'voteOpen', finished: 'contestClosed' } as const;

function ContestCard({ contest, photos, changed, ...props }: CommunityProps & { contest: Contest; photos: OnlinePhoto[]; changed: () => void }) {
  const { client, copy, language, activePlant } = props;
  const game = gameCopy[language];
  const action = useGameAction(client, activePlant?.id);
  const [voted, setVoted] = useState(false);
  const canEnter = activePlant?.is_public && contest.phase === 'submissions' && (!contest.species || contest.species === activePlant.species) && !contest.myEntryId;
  const entryPhotos = photos.filter((photo) => {
    const accepted = Date.parse(photo.createdAt);
    return accepted >= Date.parse(contest.submissionStartsAt) && accepted < Date.parse(contest.submissionEndsAt);
  });
  return (
    <article className="bv-card bv-contest">
      <div className="bv-game-section-title"><Trophy size={26} aria-hidden="true" /><div><h2>{contest.title}</h2><span>{game[contestPhases[contest.phase]]}</span></div></div>
      <p className="bv-text">{contest.rules}</p>
      <div className="bv-row">
        <span>{game.entriesEnd} · <Time value={contest.submissionEndsAt} language={language} /></span>
        <span>{game.votesEnd} · <Time value={contest.voteEndsAt} language={language} /></span>
        {contest.species && <span>{speciesLabel(copy, contest.species)}</span>}
      </div>
      {canEnter && activePlant && <EnterContest key={activePlant.id} contest={contest} plantId={activePlant.id} photos={entryPhotos} changed={changed} {...props} />}
      {contest.myEntryId && <p className={contest.myEntryState === 'approved' || contest.myEntryState === 'pending' ? 'bv-success' : undefined} role="status">{contest.myEntryState ? game.entryStates[contest.myEntryState] : game.entrySaved}</p>}
      {(contest.hasVoted || voted) && <p className="bv-success" role="status">{game.voteSaved}</p>}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
      {!contest.entries.length ? <p>{game.noEntries}</p> : <ul className="bv-list bv-contest-grid">
        {contest.entries.map((entry) => <EntryCard key={entry.id} entry={entry} contest={contest} busy={action.busy || voted} voteFor={async (entryId) => {
          if (await action.submit('contest_vote', { contestId: contest.id, entryId })) { setVoted(true); changed(); }
        }} {...props} />)}
      </ul>}
    </article>
  );
}

export function Contests(props: CommunityProps) {
  const { client, copy, language, activePlant } = props;
  const game = gameCopy[language];
  const load = useCallback(() => readResult<{ contests: Contest[] }>(client.rpc('bv_game_contests')), [client]);
  const query = useOnlineQuery('contests', load);
  const mayEnter = query.data?.contests.some((contest) => contest.phase === 'submissions' && !contest.myEntryId);
  const entryPlantId = mayEnter && activePlant?.is_public ? activePlant.id : undefined;
  const loadPhotos = useCallback(() => entryPlantId ? listOnlinePhotos(client, entryPlantId) : Promise.resolve([]), [client, entryPlantId]);
  const photos = useOnlineQuery(entryPlantId ?? '', loadPhotos);

  return (
    <div className="bv-stack">
      <ScreenHeading title={game.contests} tools={<RefreshButton copy={copy} pending={query.pending} onClick={() => { query.refresh(); photos.refresh(); }} />}>{game.contestsIntro}</ScreenHeading>
      <LoadState state={query} copy={copy} />
      {entryPlantId && <LoadState state={photos} copy={copy} />}
      {query.data?.contests.length === 0 && <p className="bv-well">{game.emptyContests}</p>}
      {query.data?.contests.map((contest) => <ContestCard key={contest.id} contest={contest} photos={photos.data?.filter((photo) => photo.publicReady) ?? []} changed={query.refresh} {...props} />)}
    </div>
  );
}
