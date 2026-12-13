import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { GreenhouseIcon, type GreenhouseIconName } from './GreenhouseIcon';
import { greenhousePersonalities, plantEnvironment, plantRoom, plantSprite, type GreenhouseDecor, type GreenhousePlant } from './greenhousePlants';
import { greenhouseLimits, type GrowthNote, type GrowthNoteDraft, type RenamePlantResult, type growthKinds } from './greenhouseStorage';
import './profile.css';

const noteKinds = { note: 'Заметка', leaf: 'Новый лист', bloom: 'Цветение' } as const;
type NoteKind = (typeof growthKinds)[number];

type Milestone = { title: string; text: string; when: string; icon: GreenhouseIconName };

const history: Readonly<Record<string, readonly Milestone[]>> = {
  fred: [
    { title: 'Новый лист', text: 'На верхушке развернулся первый глянцевый лист.', when: '2 дня назад', icon: 'brand' },
    { title: 'Фото недели', text: 'Утренний свет на любимом подоконнике.', when: '5 дней назад', icon: 'collection' },
    { title: 'Три проверки почвы', text: 'Три плановых осмотра внесены в журнал ухода.', when: 'Неделю назад', icon: 'care' },
  ],
  bella: [
    { title: 'Цветение', text: 'На цветоносе открылся розовый бутон.', when: 'Вчера', icon: 'star' },
    { title: 'Фото недели', text: 'Белла в розовом свете у зеркала.', when: '4 дня назад', icon: 'collection' },
  ],
  spike: [
    { title: 'Три проверки почвы', text: 'Осмотры в солнечной мастерской добавлены в журнал.', when: 'Вчера', icon: 'care' },
    { title: 'Новая полка', text: 'Новый горшок занял место у окна.', when: '6 дней назад', icon: 'brand' },
  ],
  monti: [
    { title: 'Новый лист', text: 'На самом длинном стебле появился новый лист.', when: '3 дня назад', icon: 'brand' },
    { title: 'Фото недели', text: 'Первый снимок из зелёной оранжереи.', when: '6 дней назад', icon: 'collection' },
  ],
};

const achievements = [
  { id: 'leaf', title: 'Первый лист', condition: 'Сохрани запись «Новый лист» в истории роста растения.', earnedBy: ['fred', 'monti'] },
  { id: 'photo', title: 'Фото недели', condition: 'Добавь принятое фото растения в течение недели.', earnedBy: ['fred', 'bella', 'monti'] },
  { id: 'care', title: 'Ритм ухода', condition: 'Внеси в журнал три плановые проверки почвы этого растения.', earnedBy: ['fred', 'spike'] },
] as const;

type Achievement = (typeof achievements)[number];
type ProfileDialog = 'new-note' | Achievement['id'];
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });

function earned(achievement: Achievement, plant: GreenhousePlant, notes: readonly GrowthNote[]) {
  return achievement.earnedBy.some((id) => id === plant.id) || (achievement.id === 'leaf' && notes.some((note) => note.kind === 'leaf'));
}

function Medal({ kind }: { kind: Achievement['id'] }) {
  const metal = useId();

  return <svg className="gh-profile-medal" viewBox="0 0 80 88" aria-hidden="true" focusable="false">
    <defs><linearGradient id={metal} x2="0.9" y2="1"><stop stopColor="#fff6b0"/><stop offset=".46" stopColor="#ffc653"/><stop offset="1" stopColor="#c87724"/></linearGradient></defs>
    <path d="m22 45-6 34 13-6 7 12 7-35m15-5 6 34-13-6-7 12-7-35" fill={kind === 'leaf' ? '#619b5e' : kind === 'photo' ? '#cc8072' : '#609693'} stroke="#724d33" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="m24 56-4 15m36-15 4 15" fill="none" stroke="#fff3a5" strokeOpacity=".7" strokeWidth="1.5" strokeLinecap="round"/>
    <path d="m40 4 8 4 9 1 6 7 8 5 1 10 4 8-4 8-1 10-8 5-6 7-9 1-8 4-8-4-9-1-6-7-8-5-1-10-4-8 4-8 1-10 8-5 6-7 9-1Z" fill={`url(#${metal})`} stroke="#ae6421" strokeWidth="2.5" strokeLinejoin="round"/>
    <circle cx="40" cy="39" r="25" fill="#f5bd58" stroke="#a76523" strokeWidth="1.7"/>
    <circle cx="40" cy="38" r="21.5" fill="#ffe5a4" stroke="#fff5ce" strokeWidth="1.5"/>
    {kind === 'leaf' && <path d="M28 51c-3-14 5-24 20-25 3 14-5 22-20 25Zm0 0 14-15" fill="#66a350" stroke="#3e713d" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"/>}
    {kind === 'photo' && <g stroke="#92512f" strokeWidth="2.1" strokeLinejoin="round"><path d="M26 33h7l3-5h9l3 5h6v16H26Z" fill="#e99b72"/><circle cx="40" cy="41" r="5.7" fill="#fff2bd"/><path d="M48 36h2" strokeLinecap="round"/></g>}
    {kind === 'care' && <path d="M40 25c-5 8-11 13-11 19a11 11 0 0 0 22 0c0-6-6-11-11-19Zm-5 19q1 4 4 4" fill="#7cb3a8" stroke="#3a776e" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>}
    <path d="M12 35q2-11 9-16m40 36 6-7" fill="none" stroke="#fff4bd" strokeWidth="2.2" strokeLinecap="round"/>
  </svg>;
}

function NewNoteForm({ save, storageError }: { save: (draft: GrowthNoteDraft) => void; storageError?: string }) {
  const kindId = useId();
  const textId = useId();
  const [kind, setKind] = useState<NoteKind>('note');
  const [text, setText] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = text.trim();
    if (content) save({ kind, text: content });
  }

  return <form className="gh-dialog-content gh-profile-form" onSubmit={submit}>
    <div className="gh-profile-field"><label htmlFor={kindId}>Событие</label><select id={kindId} value={kind} onChange={(event) => {
      const next = Object.keys(noteKinds).find((key): key is NoteKind => key === event.currentTarget.value);
      if (next) setKind(next);
    }}>
      {Object.entries(noteKinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select></div>
    <div className="gh-profile-field"><label htmlFor={textId}>Заметка</label><textarea id={textId} autoFocus rows={4} maxLength={240} value={text} onChange={(event) => setText(event.currentTarget.value)} required /></div>
    {storageError ? <p className="gh-storage-alert" role="alert">{storageError}</p> : <p className="gh-dialog-note">Запись сохраняется в этом браузере.</p>}
    <button type="submit" className="gh-dialog-button" disabled={!text.trim()}>Сохранить запись</button>
  </form>;
}

function ProfileDialogContent({ panel, unlocked, close, addNote, storageError }: { panel: ProfileDialog; unlocked: boolean; close: () => void; addNote: (draft: GrowthNoteDraft) => void; storageError?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const achievement = achievements.find((item) => item.id === panel);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return <dialog ref={ref} className="gh-dialog gh-profile-dialog" aria-labelledby={title} onClose={close}>
    <header className="gh-dialog-header">
      <GreenhouseIcon name={achievement ? 'trophy' : 'brand'} />
      <div><small>{achievement ? 'Достижение' : 'История роста'}</small><h2 id={title}>{achievement?.title ?? 'Новая запись'}</h2></div>
      <button type="button" aria-label="Закрыть" className="gh-dialog-close" autoFocus={Boolean(achievement)} onClick={() => ref.current?.close()}><X size={22} aria-hidden="true" /></button>
    </header>
    {achievement ? <div className="gh-dialog-content gh-profile-achievement-detail" data-earned={unlocked}>
      <Medal kind={achievement.id} />
      <p className="gh-profile-medal-status">{unlocked ? 'Получено' : 'Ещё не получено'}</p>
      <div className="gh-dialog-card"><h3>Условие</h3><p>{achievement.condition}</p></div>
    </div> : <NewNoteForm storageError={storageError} save={(draft) => { addNote(draft); ref.current?.close(); }} />}
  </dialog>;
}

type RenamePlant = (expected: GreenhousePlant, name: string) => RenamePlantResult;

function RenamePlantForm({ plant, renamePlant, close }: { plant: GreenhousePlant; renamePlant: RenamePlant; close: () => void }) {
  const [original] = useState(plant);
  const [name, setName] = useState(original.name);
  const [error, setError] = useState('');
  const input = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = renamePlant(original, name);
    if (result === 'saved') {
      close();
      return;
    }
    setError(result === 'conflict'
      ? 'Данные растения изменились. Закройте форму и откройте её снова.'
      : result === 'unavailable' ? 'Не удалось сохранить имя. Попробуйте ещё раз.' : 'Введите имя растения.');
  }

  return <form className="gh-dialog-content gh-profile-form" onSubmit={submit}>
    <div className="gh-profile-field">
      <label htmlFor={input}>Имя растения</label>
      <input id={input} autoFocus value={name} onChange={(event) => setName(event.currentTarget.value)} maxLength={greenhouseLimits.plantNameLength} required />
    </div>
    {error && <p className="gh-storage-alert" role="alert">{error}</p>}
    <button type="submit" className="gh-dialog-button" disabled={!name.trim()}>Сохранить имя</button>
    <button type="button" className="gh-profile-note-button" onClick={close}>Отмена</button>
  </form>;
}

type ProfileProps = {
  renamePlant: RenamePlant;
  plant: GreenhousePlant;
  badge: GreenhouseDecor | null;
  notes: readonly GrowthNote[];
  addNote: (draft: GrowthNoteDraft) => void;
  storageError?: string;
};

export function PlantProfile({ plant, badge, notes, addNote, renamePlant, storageError }: ProfileProps) {
  const [panel, setPanel] = useState<ProfileDialog | null>(null);
  const [renaming, setRenaming] = useState(false);
  const milestones = history[plant.id] ?? [];
  const visibleAchievement = achievements.find((item) => item.id === panel);
  const canAddNote = notes.length < greenhouseLimits.notesPerPlant;

  return <div className="gh-profile-view">
    <h1 className="gh-page-heading">Профиль</h1>
    <section className="gh-profile-hero" style={plantEnvironment(plant.sprite)} aria-label={`Профиль растения ${plant.name}`}>
      <div className="gh-profile-identity">
        <p>{plant.species}</p><h2>{plant.name}</h2>
        <span>{greenhousePersonalities[plant.sprite]}</span>
        <Link to={plantRoom(plant)} className="gh-profile-room-link">В комнату<ChevronRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="gh-profile-portrait"><img src={plantSprite(plant)} alt="" />{badge && <span className="gh-profile-room-badge" aria-label="Надетое украшение" role="img"><GreenhouseIcon name={badge} /></span>}</div>
    </section>

    {renaming
      ? <RenamePlantForm plant={plant} renamePlant={renamePlant} close={() => setRenaming(false)} />
      : <button type="button" className="gh-profile-note-button" onClick={() => setRenaming(true)}>Переименовать</button>}

    <section className="gh-profile-stats" aria-label="Игровые показатели">
      <div className="gh-profile-experience"><div><GreenhouseIcon name="star" /><strong>Уровень {plant.level}</strong></div><span>{plant.experience} / 1000 XP</span><progress value={plant.experience} max={1000} aria-label={`Игровой опыт: ${plant.name}`} /></div>
      <div className="gh-profile-happiness"><GreenhouseIcon name="heart" /><strong>{plant.happiness}%</strong><span>Счастье в игре</span></div>
    </section>

    <p className="gh-profile-demo">Демонстрационная история и награды</p>
    <section className="gh-profile-section" aria-label="Достижения">
      <div className="gh-profile-section-heading"><h2>Достижения</h2><span>{achievements.filter((item) => earned(item, plant, notes)).length} из {achievements.length}</span></div>
      <ul className="gh-profile-achievements">{achievements.map((item) => <li key={item.id}>
        <button type="button" className="gh-profile-medal-button" data-earned={earned(item, plant, notes)} onClick={() => setPanel(item.id)}><Medal kind={item.id} /><strong>{item.title}</strong></button>
      </li>)}</ul>
    </section>

    <section className="gh-profile-section" aria-label="История роста">
      <div className="gh-profile-section-heading"><h2>История роста</h2><button type="button" className="gh-profile-note-button" disabled={!canAddNote} onClick={() => setPanel('new-note')}>Новая запись</button></div>
      {!canAddNote && <p className="gh-profile-empty">В дневнике растения сохранено {greenhouseLimits.notesPerPlant} записей. Достигнут предел хранения.</p>}
      {notes.length || milestones.length ? <ol className="gh-profile-timeline">
        {[...notes].reverse().map((note) => <li key={note.id}><span className="gh-profile-event-icon"><GreenhouseIcon name={note.kind === 'bloom' ? 'star' : 'brand'} /></span><div><strong>{noteKinds[note.kind]}</strong><time dateTime={new Date(note.createdAt).toISOString()}>{shortDate.format(note.createdAt)}</time><p>{note.text}</p></div></li>)}
        {milestones.map((item) => <li key={item.title}><span className="gh-profile-event-icon"><GreenhouseIcon name={item.icon} /></span><div><strong>{item.title}</strong><small>{item.when}</small><p>{item.text}</p></div></li>)}
      </ol> : <p className="gh-profile-empty">В истории роста пока нет записей.</p>}
    </section>
    <Link to={`/greenhouse/photos/${plant.id}`} className="gh-backup-profile-link"><span>Фотоистория</span><ChevronRight size={20} aria-hidden="true" /></Link>
    <Link to="/greenhouse/backup" state={{ plantId: plant.id }} className="gh-backup-profile-link"><span>Резервная копия</span><ChevronRight size={20} aria-hidden="true" /></Link>
    {panel && <ProfileDialogContent panel={panel} unlocked={Boolean(visibleAchievement && earned(visibleAchievement, plant, notes))} close={() => setPanel(null)} addNote={addNote} storageError={storageError} />}
  </div>;
}
