import { useEffect, useId, useRef, useState } from 'react';
import { Bell, ChevronLeft, ChevronRight, Crown, House, Newspaper, Plus, Trophy, UserRound, X } from 'lucide-react';
import { Link, Navigate, useLocation, useMatch, useNavigate } from 'react-router-dom';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/cyrillic-700.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/nunito/cyrillic-900.css';
import { GreenhouseIcon, type GreenhouseIconName } from './GreenhouseIcon';
import { GreenhouseGarden, GreenhouseRanking } from './GreenhouseScreens';
import { greenhouseDecor, greenhousePlants, plantEnvironment, plantRoom, plantSprite, type GreenhouseDecor, type GreenhousePlant } from './greenhousePlants';
import { GreenhouseFeed } from './FeedPage';
import { GreenhouseContests } from './ContestPage';
import { PlantProfile } from './PlantProfile';
import { BackupPage } from './BackupPage';
import { PhotoHistoryPage } from './PhotoHistoryPage';
import { SocialFriends, SocialFriend, SocialMessages } from './SocialPages';
import { addedPlantId, greenhouseLimits, greenhouseStarterPlants, hasGreenhousePlant, type GreenhouseSnapshot, type SoilResult, type StorageStatus } from './greenhouseStorage';
import { renameGreenhousePlant, updateGreenhouseStorage, useGreenhouseStorage } from './useGreenhouseStorage';
import './greenhouse.css';
import { RoomCompanion } from '../monstera/RoomCompanion';
import { RoomFeedbackProvider } from '../monstera/RoomFeedbackProvider';
import { useRoomFeedback } from '../monstera/roomFeedback';

const mail = [
  { sender: 'Белла', subject: 'Открытка от Беллы', body: 'Привет! С моей новой полки видно весь сад. Заглядывай в гости!', sprite: 'bella' },
  { sender: 'Монти', subject: 'Письмо с подоконника', body: 'Привет! У меня развернулся новый лист. По-моему, он уже больше меня.', sprite: 'monti' },
] as const;

const panels = {
  care: { title: 'Уход за Фредом', icon: 'care' },
  mail: { title: 'Почта', icon: 'mail' },
  friends: { title: 'Друзья', icon: 'friends' },
  collection: { title: 'Коллекция', icon: 'collection' },
  balances: { title: 'Монеты и сердечки', icon: 'coin' },
} as const;

const welcome: Partial<Record<GreenhousePlant['sprite'], string>> = {
  gera: 'Чай уже заварен. Садись у окошка!',
  sana: 'Вдох. Выдох. Слышишь, как шуршит клён?',
  ivy: 'Угадай, где я спрятала сердечко!',
  zizi: 'Ваш билет, пожалуйста! Место у окна свободно.',
  lily: 'Тише… Озеро подпевает моему вальсу.',
  arlo: 'Очки на лоб, карту в карман. В путь!',
  curly: 'Смотри, я нарисовал ветер одной кудряшкой!',
};

const replies = ['Сегодня ты выглядишь счастливым!', 'Как хорошо, что ты заглянул!', 'Мне нравится эта солнечная минутка.', 'А я как раз думал о новом листочке!'];
const soilResults = { damp: 'Почва ещё влажная', dry: 'Почва сухая' } as const;

type Panel = keyof typeof panels;

const storageMessages: Record<Exclude<StorageStatus, 'ready' | 'saved'>, string> = {
  invalid: 'Локальные данные повреждены. Изменения доступны только до закрытия или обновления страницы.',
  unsupported: 'Версия локальных данных не поддерживается. Изменения доступны только до закрытия или обновления страницы.',
  unavailable: 'Браузер не сохранил изменения. Они доступны только до закрытия или обновления страницы.',
};

function updatePlant(plantId: string, change: (current: GreenhouseSnapshot) => GreenhouseSnapshot) {
  updateGreenhouseStorage((current) => hasGreenhousePlant(current, plantId) ? change(current) : current);
}

function useGreenhouse(plantId: string, data: GreenhouseSnapshot) {
  const feedback = useRoomFeedback();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [greetings, setGreetings] = useState<Partial<Record<string, number>>>({});

  return {
    panel, setPanel,
    read: data.readMail,
    markRead: (index: number) => updateGreenhouseStorage((current) => current.readMail.includes(index) ? current : { ...current, readMail: [...current.readMail, index] }),
    giftOpened: data.giftOpened,
    openGift: () => updateGreenhouseStorage((current) => current.giftOpened ? current : { ...current, giftOpened: true }),
    greetings: greetings[plantId] ?? 0,
    greet: () => setGreetings((current) => ({ ...current, [plantId]: (current[plantId] ?? 0) + 1 })),
    badge: data.badges[plantId] ?? null,
    setBadge: (badge: GreenhouseDecor | null) => {
      updatePlant(plantId, (current) => (badge === 'moon' && !current.giftOpened) || (current.badges[plantId] ?? null) === badge
        ? current : { ...current, badges: { ...current.badges, [plantId]: badge } });
      if (badge && badge !== data.badges[plantId] && (badge !== 'moon' || data.giftOpened)) feedback.publish(plantId, 'accessory');
    },
    soil: data.soil[plantId],
    setSoil: (result: SoilResult) => {
      updatePlant(plantId, (current) => current.soil[plantId] ? current : { ...current, soil: { ...current.soil, [plantId]: result } });
      if (!data.soil[plantId]) feedback.publish(plantId, 'care');
    },
  };
}

type Greenhouse = ReturnType<typeof useGreenhouse>;

const actions = [
  { panel: 'care', label: 'Уход', icon: 'care' },
  { panel: 'mail', label: 'Почта', icon: 'mail' },
  { panel: 'friends', label: 'Друзья', icon: 'friends' },
  { panel: 'collection', label: 'Коллекция', icon: 'collection' },
] as const satisfies ReadonlyArray<{ panel: Panel; label: string; icon: GreenhouseIconName }>;

const navigation = [
  { label: 'Сад', icon: House, section: 'garden' },
  { label: 'Лента', icon: Newspaper, section: 'feed' },
  { label: 'Конкурсы', icon: Trophy, section: 'contests' },
  { label: 'Рейтинг', icon: Crown, section: 'ranking' },
  { label: 'Профиль', icon: UserRound, section: 'profile' },
] as const;

function GreenhouseDialog({ game, panel, plant, storageError }: { game: Greenhouse; panel: Panel; plant: GreenhousePlant; storageError?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const details = panels[panel];
  const label = panel === 'care' && (plant.id !== 'fred' || plant.name !== 'Фред') ? `Уход · ${plant.name}` : details.title;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return <dialog ref={ref} className="gh-dialog" aria-labelledby={title} onClose={() => game.setPanel(null)}>
    <header className="gh-dialog-header">
      <GreenhouseIcon name={details.icon} />
      <div><small>Локальная демонстрация</small><h2 id={title}>{label}</h2></div>
      <button type="button" className="gh-dialog-close" aria-label="Закрыть" autoFocus onClick={() => ref.current?.close()}><X size={22} aria-hidden="true" /></button>
    </header>
    <div className="gh-dialog-content">
      {storageError && <p className="gh-storage-alert" role="alert">{storageError}</p>}
      {panel === 'care' && <>
        <span className="gh-care-eyebrow">Реальный уход</span>
        <h3>Проверка почвы</h3>
        {game.soil ? <p className="gh-dialog-card" role="status">Проверка отмечена. {soilResults[game.soil]}.</p> : <>
          <p>Осмотри почву своего растения и выбери, что заметил.</p>
          <div className="gh-dialog-buttons">
            <button type="button" className="gh-dialog-button" onClick={() => game.setSoil('damp')}>Почва влажная</button>
            <button type="button" className="gh-dialog-button" onClick={() => game.setSoil('dry')}>Почва сухая</button>
          </div>
        </>}
        <p className="gh-dialog-note">Отметка осмотра не означает, что нужно поливать.</p>
      </>}
      {panel === 'mail' && <>
        <Link className="gh-dialog-button" to="/greenhouse/messages" state={{ plantId: plant.id }} onClick={() => game.setPanel(null)}>Перейти к сообщениям</Link>
        <div className="gh-message-list">{mail.map((letter, index) => <details key={letter.subject} className="gh-dialog-card" onToggle={(event) => { if (event.currentTarget.open) game.markRead(index); }}>
          <summary onClick={() => game.markRead(index)}><span className={`gh-avatar gh-ranking-avatar gh-plant-card-${letter.sprite}`}><img src={`/greenhouse/${letter.sprite}.png`} alt="" /></span><span><strong>{letter.subject}</strong><small>{letter.sender}</small></span>{!game.read.includes(index) && <span className="gh-message-new">Новое</span>}</summary>
          <p>{letter.body}</p>
        </details>)}</div>
        <section className="gh-gift gh-dialog-card" aria-label="Подарок от Беллы">
          <GreenhouseIcon name={game.giftOpened ? 'moon' : 'gift'} />
          <div><h3>{game.giftOpened ? 'Лунный значок' : 'Подарок от Беллы'}</h3><p>{game.giftOpened ? 'Украшение добавлено в коллекцию.' : 'Белла прислала маленький сюрприз.'}</p></div>
          {game.giftOpened ? <button type="button" className="gh-dialog-button" disabled={game.badge === 'moon'} onClick={() => game.setBadge('moon')}>{game.badge === 'moon' ? 'Значок надет' : 'Примерить'}</button>
            : <button type="button" className="gh-dialog-button" onClick={game.openGift}>Распаковать</button>}
        </section>
      </>}
      {panel === 'friends' && <ul className="gh-preview-list">{greenhousePlants.filter((friend) => friend.id !== plant.id).map((friend) => <li key={friend.id} className="gh-dialog-card"><Link className="gh-friend-link" to={plantRoom(friend)} onClick={() => game.setPanel(null)}><span className={`gh-ranking-avatar gh-plant-card-${friend.sprite}`}><img src={plantSprite(friend)} alt="" /></span><strong>{friend.name}</strong></Link></li>)}</ul>}
      {panel === 'collection' && <>
        <p>Выбери украшение для растения {plant.name}.</p>
        <div className="gh-dialog-buttons">{greenhouseDecor.map((item) => <button key={item.icon} type="button" className="gh-dialog-button gh-decor-button" aria-pressed={game.badge === item.icon} disabled={item.icon === 'moon' && !game.giftOpened} onClick={() => game.setBadge(game.badge === item.icon ? null : item.icon)}><GreenhouseIcon name={item.icon} />{item.title}</button>)}</div>
        {!game.giftOpened && <p className="gh-dialog-note">Лунный значок ждёт в почте.</p>}
      </>}
      {panel === 'balances' && <dl className="gh-profile gh-dialog-card"><div><dt>Монеты</dt><dd>1 250</dd></div><div><dt>Доступные сердечки</dt><dd>5</dd></div></dl>}
    </div>
  </dialog>;
}

function GreenhouseRoom({ game, plant, linked }: { game: Greenhouse; plant: GreenhousePlant; linked: boolean }) {
  const navigate = useNavigate();
  const unread = mail.length - game.read.length;
  const isFred = plant.id === 'fred' && plant.name === 'Фред';
  const replyIndex = game.greetings % replies.length;
  const reply = replyIndex === 0 && plant.sprite === 'bella' ? 'Сегодня ты выглядишь счастливой!' : replies[replyIndex];

  return <RoomCompanion key={`${plant.id}:${plant.sprite}`} plantId={plant.id} character={plant.sprite} name={plant.name} locale="ru"
    touchLabel={isFred ? 'Поздороваться с Фредом' : `Поздороваться: ${plant.name}`} onTouch={game.greet} suspended={Boolean(game.panel)}
    badge={game.badge ? <GreenhouseIcon name={game.badge}/> : undefined} badgeClass="gh-fred-badge">
    {({ art, speech, controls }) => <>
      <header className="gh-hud">
        <div className="gh-brand"><GreenhouseIcon name="brand" /><span>BLOOMVERSE</span></div>
        <div className="gh-wallet">
          <span className="gh-chip" aria-label="1 250 монет"><GreenhouseIcon name="coin" /><b>1 250</b></span>
          <span className="gh-chip" aria-label="5 доступных сердечек"><GreenhouseIcon name="heart" /><b>5</b></span>
          <button type="button" className="gh-hud-plus" aria-label="Монеты и сердечки" onClick={() => game.setPanel('balances')}><span><Plus size={19} strokeWidth={3} aria-hidden="true" /></span></button>
        </div>
      </header>

      <section className="gh-scene" data-tabletop={!!welcome[plant.sprite]} aria-label={isFred ? 'Комната Фреда' : `Комната растения ${plant.name}`}>
        {linked && <Link to="/greenhouse/garden" state={{ plantId: plant.id }} className="gh-room-back" aria-label="В сад"><ChevronLeft size={23} strokeWidth={2.2} aria-hidden="true" /></Link>}
        <div className="gh-speech"><h1 title={plant.name}>Привет, {plant.name}!</h1><p aria-live="polite">{speech ?? welcome[plant.sprite] ?? reply} <span aria-hidden="true">☀️</span></p></div>
        <button type="button" className="gh-bell" aria-label="Уведомления" onClick={() => game.setPanel('mail')}><Bell size={24} strokeWidth={1.7} aria-hidden="true" /></button>
        <div className="gh-fred">{art}</div>
        <div className="gh-scene-light" aria-hidden="true"><span>✧</span><span>✦</span><span>✧</span></div>
      </section>

      <section className="gh-controls" aria-label="Растение и действия">
        <div className="gh-stats">
          <div className="gh-experience">
            <div className="gh-level"><strong title={plant.name}>{plant.name}</strong><span><GreenhouseIcon name="star" />Уровень {plant.level}</span></div>
            <div className="gh-experience-value"><GreenhouseIcon name="star" /><span>{plant.experience} / 1000 XP</span></div>
            <progress value={plant.experience} max={1000} aria-label={isFred ? 'Игровой опыт Фреда' : `Игровой опыт: ${plant.name}`} />
          </div>
          <div className="gh-happiness" role="group" aria-label={`Счастье в игре ${plant.happiness} процентов`}><GreenhouseIcon name="heart" /><span>Счастье</span><strong>{plant.happiness}%</strong><small>в игре</small></div>
        </div>
        <div className="gh-actions">
          {actions.map(({ panel, label, icon }) => <button key={panel} type="button" className="gh-action gh-press" aria-label={panel === 'mail' && unread > 0 ? `Почта, непрочитанных: ${unread}` : label} onClick={() => panel === 'friends' ? navigate('/greenhouse/friends', { state: { plantId: plant.id } }) : game.setPanel(panel)}>
            <span className="gh-action-art"><GreenhouseIcon name={icon} />{panel === 'mail' && unread > 0 && <span className="gh-unread" aria-hidden="true">{unread}</span>}{panel === 'care' && game.soil && <span className="gh-checked" aria-hidden="true">✓</span>}</span>
            <span>{label}</span>
          </button>)}
        </div>
        <Link to="/greenhouse/contests" state={{ plantId: plant.id }} className="gh-championship gh-press">
          <span className="gh-championship-art"><span aria-hidden="true">✦</span><GreenhouseIcon name="trophy" /><span aria-hidden="true">✦</span></span>
          <span><strong>Чемпионат недели</strong><small>Самый счастливый фикус</small></span>
          <ChevronRight className="gh-championship-arrow" strokeWidth={3} aria-hidden="true" />
        </Link>
        {controls}
      </section>

  </>}
  </RoomCompanion>;
}

export default function GreenhouseHome() {
  return <RoomFeedbackProvider><GreenhouseRoutes/></RoomFeedbackProvider>;
}

function GreenhouseRoutes() {
  const location = useLocation();
  const section = useMatch('/greenhouse/:section')?.params.section;
  const roomId = useMatch('/greenhouse/plant/:plantId')?.params.plantId;
  const profileId = useMatch('/greenhouse/profile/:plantId')?.params.plantId;
  const photoId = useMatch('/greenhouse/photos/:plantId')?.params.plantId;
  const friendId = useMatch('/greenhouse/friend/:peerId')?.params.peerId;
  const messagePeerId = useMatch('/greenhouse/messages/:peerId')?.params.peerId;
  const baseRoute = useMatch('/greenhouse');
  const { data, status } = useGreenhouseStorage();
  const starters = greenhouseStarterPlants(data);
  const plants: readonly GreenhousePlant[] = [...starters, ...data.addedPlants.map((item) => ({ ...item, level: 1, experience: 0, happiness: 50 }))];
  const isRoom = Boolean(baseRoute || roomId);
  const page = isRoom ? 'room' : profileId ? 'profile' : photoId ? 'photos' : friendId ? 'friend' : messagePeerId ? 'messages' : section;
  const locationPlant: unknown = location.state?.plantId;
  const routePlantId = roomId ?? profileId ?? photoId;
  const activeId = baseRoute ? 'fred' : routePlantId ?? (typeof locationPlant === 'string' ? locationPlant : 'fred');
  const plant = plants.find(({ id }) => id === activeId) ?? starters[0];
  const game = useGreenhouse(plant.id, data);
  const storageError = status === 'ready' || status === 'saved' ? undefined : storageMessages[status];
  const validPage = ['garden', 'feed', 'ranking', 'contests', 'backup', 'photos', 'room', 'friends', 'friend', 'messages'].includes(page ?? '') || Boolean(profileId);

  if (!validPage || (routePlantId && !plants.some(({ id }) => id === routePlantId))) return <Navigate to="/greenhouse/garden" replace />;

  return <main id="main-content" className="gh-root" tabIndex={-1}>
    {storageError && !(isRoom && game.panel) && <p className="gh-storage-alert" role="alert">{storageError}</p>}
    <div className={`gh-phone${isRoom ? '' : ' gh-phone-pages'}`} style={isRoom ? plantEnvironment(plant.sprite) : undefined}>
      {isRoom && <GreenhouseRoom game={game} plant={plant} linked={Boolean(roomId)} />}
      {page === 'garden' && <div className="gh-screen gh-screen-garden">
        <GreenhouseGarden plants={plants} favorites={data.favorites} plant={plant} giftOpened={game.giftOpened} badge={game.badge} setBadge={game.setBadge}
          canAddPlant={data.addedPlants.length < greenhouseLimits.addedPlants} storageError={storageError}
          favorite={(id) => updatePlant(id, (current) => ({ ...current, favorites: current.favorites.includes(id) ? current.favorites.filter((item) => item !== id) : [...current.favorites, id] }))}
          addPlant={(item) => updateGreenhouseStorage((current) => current.addedPlants.length >= greenhouseLimits.addedPlants ? current
            : { ...current, addedPlants: [...current.addedPlants, { ...item, id: addedPlantId(current.addedPlants.length) }] })} />
      </div>}
      <div className="gh-screen gh-screen-feed" hidden={page !== 'feed'}><GreenhouseFeed key={`${plant.id}:${plant.name}:${plant.species}:${plant.sprite}`} plant={plant} plants={plants} active={page === 'feed'} feed={data.feed} social={data.social} storageError={storageError}
        update={(change) => updateGreenhouseStorage((current) => { const feed = change(current.feed); return feed === current.feed ? current : { ...current, feed }; })} /></div>
      <div className="gh-screen gh-screen-contests" hidden={page !== 'contests'}><GreenhouseContests plant={plant} plants={plants} contest={data.contest}
        join={(caption) => updatePlant(plant.id, (current) => current.contest.entry ? current : { ...current, contest: { ...current.contest, entry: { plantId: plant.id, caption } } })}
        voteFor={(vote) => updateGreenhouseStorage((current) => current.contest.vote ? current : { ...current, contest: { ...current.contest, vote } })} /></div>
      {page === 'photos' && <div key={plant.id} className="gh-screen gh-screen-photos"><PhotoHistoryPage plant={plant} /></div>}
      {page === 'backup' && <div className="gh-screen gh-screen-backup"><BackupPage /></div>}
      {page === 'friends' && <div key={plant.id} className="gh-screen gh-screen-social"><SocialFriends plant={plant} plants={plants} /></div>}
      {page === 'friend' && <div key={`${plant.id}:${friendId}`} className="gh-screen gh-screen-social"><SocialFriend plant={plant} plants={plants} peerId={friendId!} /></div>}
      {page === 'messages' && <div key={`${plant.id}:${messagePeerId ?? 'inbox'}`} className="gh-screen gh-screen-social"><SocialMessages plant={plant} plants={plants} peerId={messagePeerId} /></div>}
      {page === 'ranking' && <div className="gh-screen gh-screen-ranking"><GreenhouseRanking plants={starters} /></div>}
      {page === 'profile' && <div key={plant.id} className="gh-screen gh-screen-profile">
        <PlantProfile plant={plant} renamePlant={renameGreenhousePlant} badge={game.badge} notes={data.growthNotes[plant.id] ?? []} storageError={storageError} addNote={(draft) => {
          const createdAt = Date.now();
          updatePlant(plant.id, (current) => {
            const notes = current.growthNotes[plant.id] ?? [];
            return notes.length >= greenhouseLimits.notesPerPlant ? current
              : { ...current, growthNotes: { ...current.growthNotes, [plant.id]: [...notes, { ...draft, id: notes.length + 1, createdAt }] } };
          });
        }} />
      </div>}
      <nav className="gh-nav" aria-label="Меню игры">{navigation.map(({ label, icon: Icon, section }) => <Link key={section}
        to={section === 'profile' ? `/greenhouse/profile/${plant.id}` : `/greenhouse/${section}`} state={{ plantId: plant.id }}
        aria-current={page === section || (section === 'feed' && ['friends', 'friend', 'messages'].includes(page ?? '')) ? 'page' : undefined} className={isRoom && section === 'garden' ? 'gh-nav-selected' : undefined}>
        <Icon size={24} strokeWidth={1.65} aria-hidden="true" /><span>{label}</span>
      </Link>)}</nav>
    </div>
    <footer className="gh-footnote">Локальный прототип · демонстрационные данные{!storageError && <span className="gh-storage-caption">{status === 'saved' ? 'Сохранено на этом устройстве' : 'Сохранение на этом устройстве'}</span>}</footer>
    {isRoom && game.panel && <GreenhouseDialog game={game} panel={game.panel} plant={plant} storageError={storageError} />}
  </main>;
}
