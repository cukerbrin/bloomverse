import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { ConceptIcon, type ConceptIconName } from './ConceptIcon';
import { decor, messages, panels, plant, residents, type PanelId } from './conceptFixtures';
import type { ConceptPlay } from './useConceptPlay';

export function Chip({ icon, children, label }: { icon: ConceptIconName; children: ReactNode; label?: string }) {
  return <span className="cx-chip" aria-label={label}><ConceptIcon name={icon} /><span>{children}</span></span>;
}

export function Experience({ play }: { play: ConceptPlay }) {
  return <div className="cx-experience"><div className="cx-experience-label"><button className="cx-history-link" type="button" onClick={() => play.open('history')} aria-label={`Уровень ${plant.level}. Открыть историю роста`}>Уровень {plant.level}</button><span>{plant.experience} / 100 XP</span></div><progress value={plant.experience} max={100} aria-label="Игровой опыт" /></div>;
}

export function Mood() {
  return <span className="cx-mood"><ConceptIcon name="heart" /><span><strong>{plant.happiness}%</strong><small>Счастье в игре</small></span></span>;
}

export function Resident({ resident }: { resident: (typeof residents)[number] }) {
  const silhouette = resident.tone === 'ivy' ? 'M24 8C20 13 7 9 9 21c1 7 8 12 15 16 7-4 14-9 15-16C41 9 28 13 24 8Z' : resident.tone === 'monty' ? 'M24 8C10 8 6 19 10 27l6-3-2 7c9 7 19 4 25-2l-6-3 7-2C42 14 34 8 24 8Z' : 'M23 7c6 7 17 13 14 24-3 9-21 10-25 1C8 21 18 13 23 7Z';
  return <span className={`cx-resident ${resident.tone}`} aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><ellipse cx="24" cy="39" rx="13" ry="3" fill="#314234" opacity=".2" /><path className="cx-resident-leaf" d={silhouette} stroke="#325544" strokeWidth="2.2" strokeLinejoin="round" /><path d="M16 21q2-6 6-8" fill="none" stroke="#ffffff" strokeOpacity=".64" strokeWidth="2.2" strokeLinecap="round" /><circle cx="19" cy="25" r="2" fill="#303d31" /><circle cx="29" cy="25" r="2" fill="#303d31" /><path d="M21 30q3 3 6 0" stroke="#303d31" fill="none" strokeWidth="1.55" strokeLinecap="round" /><path d="M14 28h2m16 0h2" stroke="#f29f93" strokeWidth="2" strokeLinecap="round" /></svg></span>;
}

export function FriendsChip({ play }: { play: ConceptPlay }) {
  return <button type="button" className="cx-friends-chip cx-press" onClick={() => play.open('friends')}><span className="cx-friends-stack">{residents.map((resident) => <Resident key={resident.name} resident={resident} />)}</span><span>{plant.friends} друзей</span></button>;
}

export function RankChip({ play }: { play: ConceptPlay }) {
  return <button type="button" className="cx-rank cx-press" onClick={() => play.open('rank')}><ConceptIcon name="trophy" /><span><strong>№ {plant.rank}</strong><small>В сезоне</small></span></button>;
}

export function LoveButton({ play }: { play: ConceptPlay }) {
  return <button type="button" className="cx-love cx-press" onClick={play.like} aria-label={`Сердечко для ${play.character.of}`} aria-pressed={play.liked}><ConceptIcon name="heart" /><span>{play.liked ? 13 : 12}</span></button>;
}

export function ActionNode({ icon, label, count, onClick }: { icon: ConceptIconName; label: string; count?: number; onClick: () => void }) {
  return <button type="button" className="cx-node cx-press" onClick={onClick} aria-label={count ? `${label}: ${count}` : label}><span className="cx-node-art"><ConceptIcon name={icon} />{count !== undefined && count > 0 && <span className="cx-node-count">{count}</span>}</span><span>{label}</span></button>;
}

export function CareStrip({ play }: { play: ConceptPlay }) {
  return <section className="cx-care" aria-label="Реальный уход">
    <ConceptIcon name={play.checked ? 'check' : 'leaf'} /><div><strong>Реальный уход</strong><span>{play.checked ? 'Отметка сделана' : 'Проверка почвы'}</span></div>
    <button className="cx-button cx-press" type="button" onClick={() => play.open('care')}>{play.checked ? 'Посмотреть' : 'Проверить почву'}</button>
  </section>;
}

export function SocialTeaser({ play, inPanel = false }: { play: ConceptPlay; inPanel?: boolean }) {
  return <section className="cx-social"><Resident resident={residents[0]} /><div><small>В гостях у Луны</small><h2>У Луны новый лист!</h2>{!inPanel && <button type="button" className="cx-text-button" onClick={() => play.open('friends')}>Посмотреть событие</button>}</div><button type="button" className="cx-reaction cx-press" aria-label="Сердечко Луне" aria-pressed={play.friendReaction} onClick={play.reactToFriend}><ConceptIcon name="heart" /></button></section>;
}

export function SeasonCard({ play }: { play: ConceptPlay }) {
  return <section className="cx-season"><ConceptIcon name="trophy" /><div><h2>Лига первого листа</h2><span>№ {plant.rank} в сезоне</span></div><button type="button" className="cx-text-button" onClick={() => play.open('season')}>К сезону</button></section>;
}

export function GameDock({ play }: { play: ConceptPlay }) {
  const links = [
    { label: 'Дом', icon: 'home' },
    { label: 'Друзья', icon: 'friends', panel: 'friends' },
    { label: 'Сезон', icon: 'trophy', panel: 'season' },
    { label: 'Коллекция', icon: 'collection', panel: 'collection' },
  ] as const;
  return (
    <nav className="cx-dock" aria-label="Меню игры">
      {links.map((link) => 'panel' in link
        ? <button key={link.label} type="button" className="cx-press" onClick={() => play.open(link.panel)}><ConceptIcon name={link.icon} /><span>{link.label}</span></button>
        : <a key={link.label} href="#main-content" className="cx-press" aria-current="page"><ConceptIcon name={link.icon} /><span>{link.label}</span></a>)}
    </nav>
  );
}

export function ConceptPanel({ play, panel }: { play: ConceptPlay; panel: PanelId }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const title = panel === 'gift' ? `Посылка для ${play.character.of}` : panels[panel].title;
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} className="cx-dialog" aria-labelledby={headingId} onClose={play.close} onCancel={(event) => {
    event.preventDefault();
    dialog.current?.close();
  }}>
    <header><ConceptIcon name={panels[panel].icon} /><div><small>Предпросмотр</small><h2 id={headingId}>{title}</h2></div><button autoFocus type="button" className="cx-dialog-close cx-press" aria-label="Закрыть" onClick={() => dialog.current?.close()}><X size={21} aria-hidden="true" /></button></header>
    {panel === 'mail' && <div className="cx-message-list">
      {messages.map((message, index) => <details key={message.subject} onToggle={(event) => { if (event.currentTarget.open) play.markRead(index); }}>
        <summary onClick={() => play.markRead(index)}><Resident resident={message.sender} /><span><strong>{message.subject}</strong><small>{message.sender.name}</small></span>{!play.readMail.includes(index) && <span className="cx-new-mail">Новое</span>}</summary><p>{play.character.name}, привет! {message.body}</p>
      </details>)}
    </div>}
    {panel === 'gift' && <div className="cx-gift-result">
      <ConceptIcon name={play.giftOpened ? 'moon' : 'gift'} />
      {play.giftOpened
        ? <><p role="status">В посылке — лунный значок.</p><button type="button" className="cx-button cx-press" disabled={play.equipped === 2} onClick={() => play.equip(2)}>{play.equipped === 2 ? 'Значок надет' : 'Примерить'}</button></>
        : <button type="button" className="cx-button cx-press" onClick={play.openGift}>Распаковать</button>}
    </div>}
    {panel === 'friends' && <><ul className="cx-friends-list">{residents.map((resident) => <li key={resident.name}><Resident resident={resident} /><span>{resident.name}</span></li>)}</ul><SocialTeaser play={play} inPanel /></>}
    {(panel === 'season' || panel === 'rank') && <div className="cx-season-preview"><strong>№ {plant.rank}</strong><span>{play.character.name} · Лига первого листа</span><ol>{residents.map((resident) => <li key={resident.name}><Resident resident={resident} /><span>{resident.name}</span></li>)}</ol></div>}
    {panel === 'history' && <ol className="cx-history-list">
      <li><ConceptIcon name="home" /><div><strong>Первый подоконник</strong><span>Уровень 1</span></div></li>
      <li><ConceptIcon name="friends" /><div><strong>Первая открытка от Луны</strong><span>Уровень 3</span></div></li>
      <li><ConceptIcon name="trophy" /><div><strong>Первый сезон</strong><span>Уровень 7</span></div></li>
    </ol>}
    {panel === 'collection' && <div className="cx-decor-choices" aria-label="Украшение">
      {decor.map((item, index) => <button key={item.style} type="button" className="cx-button cx-press" aria-pressed={play.equipped === index} disabled={index === 2 && !play.giftOpened} onClick={() => play.equip(index)}><ConceptIcon name={item.icon} />{item.name}</button>)}
    </div>}
    {panel === 'care' && <div className="cx-care-dialog">
      <p>{play.checked ? 'Проверка отмечена в этом примере.' : 'Осмотр почвы — пример записи о реальном уходе.'}</p>
      <button className="cx-button cx-press" type="button" disabled={play.checked} onClick={play.markChecked}>{play.checked ? 'Проверка отмечена' : 'Отметить проверку'}</button>
    </div>}
  </dialog>;
}
