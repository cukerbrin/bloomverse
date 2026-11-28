import { Camera, Leaf, Moon } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CareStreak, StreakCelebration } from './CareStreak';
import type { CommunityProps } from './contracts';
import { journalKinds, personalities, useGameAction, useGameSnapshot, type CareStreakState, type GameSnapshot, type JournalKind, type Personality } from './gameApi';
import { gameCopy, type GameCopy } from './gameCopy';
import { LoadState, Problem, RefreshButton, ScreenHeading, Time } from './parts';

type CareProps = CommunityProps & { snapshot: GameSnapshot; changed: () => void; refreshing: boolean };

const statusLabels = {
  pending: 'careDue', completed: 'checked', expired: 'expired', vacation: 'vacation',
} as const;

type CareOutcome = 'no_action' | 'watered' | 'checked';
type SavedCheck = { xp?: number; before?: { windowId: string; streak: CareStreakState } };

function SoilCheck({ client, copy, language, snapshot, changed, refreshing }: CareProps) {
  const game = gameCopy[language];
  const action = useGameAction(client, snapshot.plant.id);
  const [outcome, setOutcome] = useState<CareOutcome>('no_action');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<SavedCheck>();
  const { window, streak } = snapshot.care;
  const date = window?.status === 'pending' ? window.endsAt : window?.nextDueAt;
  const before = message?.before;
  const credited = before && streak && window?.status === 'completed' && window.id === before.windowId && streak.current > before.streak.current;
  const newMedals = credited ? streak.earnedMilestones.filter((medal) => !before.streak.earnedMilestones.includes(medal)) : [];

  return (
    <section className="bv-card">
      <div className="bv-section-title"><Leaf size={22} aria-hidden="true" /><h2>{game.checkSoil}</h2></div>
      {!snapshot.plant.activatedAt ? <p>{game.firstPhoto}</p> : window ? <p>{game[statusLabels[window.status]]}{date && <> · {window.status === 'pending' ? game.availableUntil : game.nextDue} <Time value={date} language={language} /></>}</p> : <p>{game.noTasks}</p>}
      {(!snapshot.plant.activatedAt || window?.status === 'pending') && (
        <form className="bv-form" onSubmit={async (event) => {
          event.preventDefault();
          if (refreshing) return;
          setMessage(undefined);
          const result = await action.submit('care', { outcome, note: note.trim() });
          if (result) {
            setNote('');
            setMessage({ xp: result.xp, before: window?.status === 'pending' && streak ? { windowId: window.id, streak } : undefined });
            changed();
          }
        }}>
          <p>{game.soilNote}</p>
          <label>{game.noteKind}
            <select value={outcome} onChange={(event) => setOutcome(event.target.value as CareOutcome)}>
              <option value="no_action">{game.noAction}</option><option value="watered">{game.watered}</option><option value="checked">{game.checked}</option>
            </select>
          </label>
          <label>{game.journalNote}<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={240} rows={2} /></label>
          <button className="bv-button bv-primary" type="submit" disabled={action.busy || refreshing}>{action.busy ? copy.saving : game.save}</button>
        </form>
      )}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
      {message && <div className="bv-streak-result" role="status">
        <p className="bv-success">{game.taskDone}{message.xp ? ' +' + message.xp + ' XP' : ''}</p>
        {credited && <StreakCelebration language={language} medals={newMedals} />}
      </div>}
    </section>
  );
}

function PlantOptions({ client, copy, language, snapshot, changed }: CareProps) {
  const game = gameCopy[language];
  const action = useGameAction(client, snapshot.plant.id);
  const [careDays, setCareDays] = useState(String(snapshot.care.careDays));
  const [personality, setPersonality] = useState(snapshot.plant.personality);
  const [bio, setBio] = useState(snapshot.plant.bio);
  const [saved, setSaved] = useState(false);
  const valid = Number.isInteger(Number(careDays)) && Number(careDays) >= 1 && Number(careDays) <= 30;
  return (
    <section className="bv-card">
      <h2>{game.plantOptions}</h2>
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        if (!valid) return;
        if (await action.submit('options', { personality, careDays: Number(careDays), bio: bio.trim() })) { setSaved(true); changed(); }
      }}>
        <div className="bv-form-grid">
          <label>{game.interval}<input type="number" min={1} max={30} step={1} required value={careDays} onChange={(event) => { setCareDays(event.target.value); setSaved(false); }} /></label>
          <label>{game.personality}<select value={personality} onChange={(event) => { setPersonality(event.target.value as Personality); setSaved(false); }}>
            {personalities.map((item) => <option value={item} key={item}>{game.personalities[item]}</option>)}
          </select></label>
        </div>
        <label>{game.plantBio}<textarea value={bio} maxLength={160} rows={2} onChange={(event) => { setBio(event.target.value); setSaved(false); }} /></label>
        <button type="submit" className="bv-button bv-primary" disabled={action.busy || !valid}>{action.busy ? copy.saving : game.save}</button>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        {saved && <p className="bv-success" role="status">{game.scheduleSaved}</p>}
      </form>
    </section>
  );
}

function Vacation({ client, copy, language, snapshot, changed }: CareProps) {
  const game = gameCopy[language];
  const action = useGameAction(client, snapshot.plant.id);
  const [days, setDays] = useState('7');
  const [saved, setSaved] = useState(false);

  async function save(value: number) {
    if (await action.submit('vacation', { days: value })) { setSaved(true); changed(); }
  }

  return (
    <section className="bv-card">
      <div className="bv-section-title"><Moon size={22} aria-hidden="true" /><h2>{game.vacation}</h2></div>
      {snapshot.care.vacationUntil && <p>{game.vacationEnd} · <Time value={snapshot.care.vacationUntil} language={language} /></p>}
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        const value = Number(days);
        if (Number.isInteger(value) && value >= 1 && value <= 30) await save(value);
      }}>
        <label>{game.vacationDays}<input type="number" min={1} max={30} step={1} required value={days} onChange={(event) => { setDays(event.target.value); setSaved(false); }} /></label>
        <div className="bv-row">
          <button className="bv-button bv-primary" type="submit" disabled={action.busy}>{action.busy ? copy.saving : game.save}</button>
          {snapshot.care.vacationUntil && <button className="bv-button bv-secondary" type="button" disabled={action.busy} onClick={() => void save(0)}>{game.endVacation}</button>}
        </div>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        {saved && <p className="bv-success" role="status">{game.vacationSaved}</p>}
      </form>
    </section>
  );
}

const journalLabels = {
  note: 'kindNote', leaf: 'kindLeaf', bloom: 'kindBloom', light: 'checkLight', leaves: 'checkLeaves',
  repot: 'kindRepot', fertilize: 'kindFertilize', watering: 'kindWater', care: 'checkSoil', photo: 'weeklyPhoto',
} as const satisfies Record<string, keyof GameCopy>;

function Diary({ client, copy, language, snapshot, changed }: CareProps) {
  const game = gameCopy[language];
  const action = useGameAction(client, snapshot.plant.id);
  const [kind, setKind] = useState<JournalKind>('note');
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState(false);

  return (
    <section className="bv-card bv-diary">
      <h2>{game.journal}</h2>
      <p>{game.journalPrivate}</p>
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        if (!body.trim()) return;
        if (await action.submit('journal', { kind, body: body.trim() })) {
          setBody('');
          setSaved(true);
          changed();
        }
      }}>
        <label>{game.noteKind}<select value={kind} onChange={(event) => { setKind(event.target.value as JournalKind); setSaved(false); }}>
          {journalKinds.map((entry) => <option key={entry} value={entry}>{game[journalLabels[entry]]}</option>)}
        </select></label>
        <label>{game.journalNote}<textarea required rows={3} maxLength={240} placeholder={game.notePlaceholder} value={body} onChange={(event) => { setBody(event.target.value); setSaved(false); }} /></label>
        <button type="submit" className="bv-button bv-primary" disabled={action.busy || !body.trim()}>{action.busy ? copy.saving : game.writeNote}</button>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        {saved && <p className="bv-success" role="status">{game.noteSaved}</p>}
      </form>
      {snapshot.journal.length === 0 && <p>{game.journalEmpty}</p>}
      {!!snapshot.journal.length && <ul className="bv-list bv-journal-list">
        {snapshot.journal.map((entry) => {
          const label = journalLabels[entry.kind as keyof typeof journalLabels];
          const outcome = entry.outcome === 'no_action' ? game.noAction : entry.outcome === 'watered' ? game.watered : entry.outcome === 'checked' ? game.checked : null;
          return <li key={entry.id} className="bv-journal-entry">
            <div className="bv-row bv-spread"><strong>{label ? game[label] : entry.kind}</strong><Time value={entry.createdAt} language={language} /></div>
            {outcome && <p>{outcome}</p>}
            {entry.body && <p className="bv-text">{entry.body}</p>}
            {entry.xp > 0 && <small>+{entry.xp} XP</small>}
          </li>;
        })}
      </ul>}
    </section>
  );
}

export function Care(props: CommunityProps & { selectPlant: (id: string) => void }) {
  const { plantId } = useParams();
  const plant = props.ownPlants.find((entry) => entry.id === plantId);
  const query = useGameSnapshot(props.client, plant?.id);
  const game = gameCopy[props.language];
  const care = query.data && { ...props, snapshot: query.data, changed: query.refresh, refreshing: query.pending };

  return (
    <div className="bv-stack">
      <Link className="bv-back" to="/online/garden">{game.backGarden}</Link>
      <ScreenHeading title={game.care} tools={plant && <RefreshButton copy={props.copy} pending={query.pending} onClick={query.refresh} />}>
        {plant ? plant.name + ' · ' + game.careIntro : game.choosePlantFirst}
      </ScreenHeading>
      {plant && <LoadState state={query} copy={props.copy} />}
      {care && plant && <div className="bv-stack" key={plant.id}>
        <SoilCheck {...care} />
        <CareStreak care={care.snapshot.care} activated={!!care.snapshot.plant.activatedAt} language={props.language} />
        <Link className="bv-feature-link" to="/online/photos" onClick={() => props.selectPlant(plant.id)}><Camera size={22} aria-hidden="true" /><strong>{game.weeklyPhoto}</strong><span>{game.photos}</span></Link>
        <Diary {...care} />
        <PlantOptions {...care} />
        <Vacation {...care} />
      </div>}
    </div>
  );
}
