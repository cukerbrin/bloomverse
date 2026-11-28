import { useEffect, useId, useRef, useState } from 'react';
import { Bell, ChevronRight, Crown, House, Newspaper, Plus, Trophy, UserRound, X } from 'lucide-react';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/cyrillic-700.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/nunito/cyrillic-900.css';
import { GreenhouseIcon, type GreenhouseIconName } from './GreenhouseIcon';
import './greenhouse.css';

const mail = [
  { sender: 'Белла', subject: 'Открытка от Беллы', body: 'Фред, привет! С моей новой полки видно весь сад. Заглядывай в гости!', avatar: '🌸' },
  { sender: 'Монти', subject: 'Письмо с подоконника', body: 'Привет, Фред! У меня развернулся новый лист. По-моему, он уже больше меня.', avatar: '🌿' },
] as const;

const ranking = [
  { name: 'Фред', avatar: '🪴', happiness: 96 },
  { name: 'Белла', avatar: '🌸', happiness: 94 },
  { name: 'Спайк', avatar: '🌵', happiness: 92 },
  { name: 'Монти', avatar: '🌿', happiness: 90 },
] as const;

const panels = {
  care: { title: 'Уход за Фредом', icon: 'care' },
  mail: { title: 'Почта', icon: 'mail' },
  friends: { title: 'Друзья', icon: 'friends' },
  collection: { title: 'Коллекция', icon: 'collection' },
  season: { title: 'Чемпионат недели', icon: 'trophy' },
  rank: { title: 'Рейтинг сада', icon: 'trophy' },
  feed: { title: 'Лента', icon: 'friends' },
  profile: { title: 'Профиль Фреда', icon: 'brand' },
  balances: { title: 'Монеты и сердечки', icon: 'coin' },
} as const;

const replies = ['Сегодня ты выглядишь счастливым!', 'Как хорошо, что ты заглянул!', 'Мне нравится эта солнечная минутка.', 'А я как раз думал о новом листочке!'];
const decor = [{ title: 'Золотая звезда', icon: 'star' }, { title: 'Лунный значок', icon: 'moon' }] as const;
const soilResults = { damp: 'Почва ещё влажная', dry: 'Почва сухая' } as const;

type Panel = keyof typeof panels;
type Decor = (typeof decor)[number]['icon'];
type Soil = keyof typeof soilResults;

function useGreenhouse() {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [greetings, setGreetings] = useState(0);
  const [read, setRead] = useState<number[]>([]);
  const [giftOpened, setGiftOpened] = useState(false);
  const [badge, setBadge] = useState<Decor | null>(null);
  const [soil, setSoil] = useState<Soil | null>(null);

  function markRead(index: number) {
    setRead((current) => current.includes(index) ? current : [...current, index]);
  }

  return { panel, setPanel, greetings, greet: () => setGreetings((count) => count + 1), read, markRead, giftOpened, setGiftOpened, badge, setBadge, soil, setSoil };
}

type Greenhouse = ReturnType<typeof useGreenhouse>;

const actions = [
  { panel: 'care', label: 'Уход', icon: 'care' },
  { panel: 'mail', label: 'Почта', icon: 'mail' },
  { panel: 'friends', label: 'Друзья', icon: 'friends' },
  { panel: 'collection', label: 'Коллекция', icon: 'collection' },
] as const satisfies ReadonlyArray<{ panel: Panel; label: string; icon: GreenhouseIconName }>;

const navigation = [
  { label: 'Сад', icon: House, panel: null },
  { label: 'Лента', icon: Newspaper, panel: 'feed' },
  { label: 'Конкурсы', icon: Trophy, panel: 'season' },
  { label: 'Рейтинг', icon: Crown, panel: 'rank' },
  { label: 'Профиль', icon: UserRound, panel: 'profile' },
] as const;

function GreenhouseDialog({ game, panel }: { game: Greenhouse; panel: Panel }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const details = panels[panel];

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return <dialog ref={ref} className="gh-dialog" aria-labelledby={title} onClose={() => game.setPanel(null)}>
    <header className="gh-dialog-header">
      <GreenhouseIcon name={details.icon} />
      <div><small>Локальная демонстрация</small><h2 id={title}>{details.title}</h2></div>
      <button type="button" className="gh-dialog-close" aria-label="Закрыть" autoFocus onClick={() => ref.current?.close()}><X size={22} aria-hidden="true" /></button>
    </header>
    <div className="gh-dialog-content">
      {panel === 'care' && <>
        <span className="gh-care-eyebrow">Реальный уход</span>
        <h3>Проверка почвы</h3>
        {game.soil ? <p className="gh-dialog-card" role="status">Проверка отмечена. {soilResults[game.soil]}.</p> : <>
          <p>Осмотри почву настоящего фикуса и выбери, что заметил.</p>
          <div className="gh-dialog-buttons">
            <button type="button" className="gh-dialog-button" onClick={() => game.setSoil('damp')}>Почва влажная</button>
            <button type="button" className="gh-dialog-button" onClick={() => game.setSoil('dry')}>Почва сухая</button>
          </div>
        </>}
        <p className="gh-dialog-note">Отметка осмотра не означает, что нужно поливать.</p>
      </>}
      {panel === 'mail' && <>
        <div className="gh-message-list">{mail.map((letter, index) => <details key={letter.subject} className="gh-dialog-card" onToggle={(event) => { if (event.currentTarget.open) game.markRead(index); }}>
          <summary><span className="gh-avatar" aria-hidden="true">{letter.avatar}</span><span><strong>{letter.subject}</strong><small>{letter.sender}</small></span>{!game.read.includes(index) && <span className="gh-message-new">Новое</span>}</summary>
          <p>{letter.body}</p>
        </details>)}</div>
        <section className="gh-gift gh-dialog-card" aria-label="Подарок для Фреда">
          <GreenhouseIcon name={game.giftOpened ? 'moon' : 'gift'} />
          <div><h3>{game.giftOpened ? 'Лунный значок' : 'Подарок от Беллы'}</h3><p>{game.giftOpened ? 'Украшение добавлено в коллекцию.' : 'Белла прислала маленький сюрприз.'}</p></div>
          {game.giftOpened ? <button type="button" className="gh-dialog-button" disabled={game.badge === 'moon'} onClick={() => game.setBadge('moon')}>{game.badge === 'moon' ? 'Значок надет' : 'Примерить'}</button>
            : <button type="button" className="gh-dialog-button" onClick={() => game.setGiftOpened(true)}>Распаковать</button>}
        </section>
      </>}
      {panel === 'friends' && <ul className="gh-preview-list">{ranking.slice(1).map((friend) => <li key={friend.name} className="gh-dialog-card"><span className="gh-avatar" aria-hidden="true">{friend.avatar}</span><strong>{friend.name}</strong></li>)}</ul>}
      {panel === 'collection' && <>
        <p>Выбери украшение для Фреда.</p>
        <div className="gh-dialog-buttons">{decor.map((item) => <button key={item.icon} type="button" className="gh-dialog-button gh-decor-button" aria-pressed={game.badge === item.icon} disabled={item.icon === 'moon' && !game.giftOpened} onClick={() => game.setBadge(game.badge === item.icon ? null : item.icon)}><GreenhouseIcon name={item.icon} />{item.title}</button>)}</div>
        {!game.giftOpened && <p className="gh-dialog-note">Лунный значок ждёт в почте.</p>}
      </>}
      {panel === 'season' && <div className="gh-season-preview gh-dialog-card"><GreenhouseIcon name="trophy" /><h3>Самый счастливый фикус</h3><p>До конца чемпионата 2 дня.</p><button type="button" className="gh-dialog-button" onClick={() => game.setPanel('rank')}>Посмотреть рейтинг</button></div>}
      {panel === 'rank' && <ol className="gh-preview-list">{ranking.map((plant, index) => <li key={plant.name} className="gh-dialog-card"><span className="gh-rank-place">{index + 1}</span><span className="gh-avatar" aria-hidden="true">{plant.avatar}</span><strong>{plant.name}</strong><span className="gh-rank-score"><GreenhouseIcon name="heart" />{plant.happiness}%</span></li>)}</ol>}
      {panel === 'feed' && <article className="gh-dialog-card gh-feed-preview"><h3>🌿 Монти</h3><p>Сегодня исследую новые джунгли в гостиной!</p></article>}
      {panel === 'profile' && <dl className="gh-profile gh-dialog-card"><div><dt>Растение</dt><dd>Фикус</dd></div><div><dt>Уровень</dt><dd>12</dd></div><div><dt>Опыт</dt><dd>740 / 1000 XP</dd></div><div><dt>Счастье в игре</dt><dd>96%</dd></div></dl>}
      {panel === 'balances' && <dl className="gh-profile gh-dialog-card"><div><dt>Монеты</dt><dd>1 250</dd></div><div><dt>Доступные сердечки</dt><dd>5</dd></div></dl>}
    </div>
  </dialog>;
}

export default function GreenhouseHome() {
  const game = useGreenhouse();
  const unread = mail.length - game.read.length;

  return <main id="main-content" className="gh-root" tabIndex={-1}>
    <div className="gh-phone">
      <header className="gh-hud">
        <div className="gh-brand"><GreenhouseIcon name="brand" /><span>BLOOMVERSE</span></div>
        <div className="gh-wallet">
          <span className="gh-chip" aria-label="1 250 монет"><GreenhouseIcon name="coin" /><b>1 250</b></span>
          <span className="gh-chip" aria-label="5 доступных сердечек"><GreenhouseIcon name="heart" /><b>5</b></span>
          <button type="button" className="gh-hud-plus" aria-label="Монеты и сердечки" onClick={() => game.setPanel('balances')}><span><Plus size={19} strokeWidth={3} aria-hidden="true" /></span></button>
        </div>
      </header>

      <section className="gh-scene" aria-label="Комната Фреда">
        <div className="gh-speech"><h1>Привет, Фред!</h1><p aria-live="polite">{replies[game.greetings % replies.length]} <span aria-hidden="true">☀️</span></p></div>
        <button type="button" className="gh-bell" aria-label="Уведомления" onClick={() => game.setPanel('mail')}><Bell size={24} strokeWidth={1.7} aria-hidden="true" /></button>
        <button type="button" className="gh-fred" aria-label="Поздороваться с Фредом" onClick={game.greet}>
          <img key={game.greetings} className={game.greetings ? 'gh-fred-bounce' : undefined} src="/greenhouse/fred.png" alt="" fetchPriority="high" />
          {game.badge && <span className="gh-fred-badge"><GreenhouseIcon name={game.badge} /></span>}
        </button>
        <div className="gh-scene-light" aria-hidden="true"><span>✧</span><span>✦</span><span>✧</span></div>
      </section>

      <section className="gh-controls" aria-label="Фред и действия">
        <div className="gh-stats">
          <div className="gh-experience">
            <div className="gh-level"><strong>Фред</strong><span><GreenhouseIcon name="star" />Уровень 12</span></div>
            <div className="gh-experience-value"><GreenhouseIcon name="star" /><span>740 / 1000 XP</span></div>
            <progress value={740} max={1000} aria-label="Игровой опыт Фреда" />
          </div>
          <div className="gh-happiness" aria-label="Счастье в игре 96 процентов"><GreenhouseIcon name="heart" /><span>Счастье</span><strong>96%</strong><small>в игре</small></div>
        </div>
        <div className="gh-actions">
          {actions.map(({ panel, label, icon }) => <button key={panel} type="button" className="gh-action gh-press" aria-label={panel === 'mail' && unread > 0 ? `Почта, непрочитанных: ${unread}` : label} onClick={() => game.setPanel(panel)}>
            <span className="gh-action-art"><GreenhouseIcon name={icon} />{panel === 'mail' && unread > 0 && <span className="gh-unread" aria-hidden="true">{unread}</span>}{panel === 'care' && game.soil && <span className="gh-checked" aria-hidden="true">✓</span>}</span>
            <span>{label}</span>
          </button>)}
        </div>
        <button type="button" className="gh-championship gh-press" onClick={() => game.setPanel('season')}>
          <span className="gh-championship-art"><span aria-hidden="true">✦</span><GreenhouseIcon name="trophy" /><span aria-hidden="true">✦</span></span>
          <span><strong>Чемпионат недели</strong><small>Самый счастливый фикус</small></span>
          <ChevronRight className="gh-championship-arrow" strokeWidth={3} aria-hidden="true" />
        </button>
      </section>

      <nav className="gh-nav" aria-label="Меню игры">{navigation.map(({ label, icon: Icon, panel }) => <button key={label} type="button" aria-current={panel === null ? 'page' : undefined} onClick={panel ? () => game.setPanel(panel) : undefined}><Icon size={24} strokeWidth={1.65} aria-hidden="true" /><span>{label}</span></button>)}</nav>
    </div>

    <footer className="gh-footnote">Локальный прототип · демонстрационные данные</footer>
    {game.panel && <GreenhouseDialog game={game} panel={game.panel} />}
  </main>;
}
