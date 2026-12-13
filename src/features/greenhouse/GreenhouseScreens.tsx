import { useEffect, useId, useRef, useState } from 'react';
import { Clock3, Crown, Plus, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { roster } from '../roster';
import { GreenhouseIcon } from './GreenhouseIcon';
import { greenhouseDecor, greenhousePlants, plantEnvironment, plantRoom, plantSprite, species, type GreenhouseDecor, type GreenhousePlant } from './greenhousePlants';
import { greenhouseLimits } from './greenhouseStorage';
import './greenhouse-screens.css';

type NewPlant = Pick<GreenhousePlant, 'name' | 'species' | 'sprite'>;

function AddPlantDialog({ addPlant, close, storageError }: { addPlant: (plant: NewPlant) => void; close: () => void; storageError?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [kind, setKind] = useState<NewPlant['species']>('Фикус');
  const [sprite, setSprite] = useState<NewPlant['sprite']>('fred');
  const [kindChosen, setKindChosen] = useState(false);
  const name = nameDraft ?? roster[sprite].name;

  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);

  return <dialog ref={dialog} className="gh-dialog" aria-labelledby={title} onClose={close}>
    <header className="gh-dialog-header"><GreenhouseIcon name="brand" /><div><small>Локальная демонстрация</small><h2 id={title}>Добавить растение</h2></div><button type="button" className="gh-dialog-close" aria-label="Закрыть" onClick={() => dialog.current?.close()}><X size={22} aria-hidden="true" /></button></header>
    <form className="gh-dialog-content gh-plant-form" onSubmit={(event) => {
      event.preventDefault();
      if (!name.trim()) return;
      addPlant({ name: name.trim(), species: kind, sprite });
      dialog.current?.close();
    }}>
      <label>Имя растения<input type="text" value={name} onChange={(event) => setNameDraft(event.currentTarget.value)} maxLength={greenhouseLimits.plantNameLength} required autoFocus /></label>
      <label>Вид растения<select value={kind} onChange={(event) => {
        const value = species.find((item) => item === event.currentTarget.value);
        if (value) {
          setKind(value);
          const matching = greenhousePlants.find((plant) => plant.species === value);
          if (matching) setSprite(matching.sprite);
          setKindChosen(true);
        }
      }}>{species.map((item) => <option key={item}>{item}</option>)}</select></label>
      <fieldset>
        <legend>Образ персонажа</legend>
        <div className="gh-form-avatars">{greenhousePlants.map((item) => (
          <label key={item.id}>
            <input type="radio" name="avatar" value={item.sprite} checked={sprite === item.sprite} onChange={() => {
              setSprite(item.sprite);
              if (!kindChosen) setKind(item.species);
            }} />
            <img src={plantSprite(item)} alt="" />
            <span>{item.name}</span>
          </label>
        ))}</div>
      </fieldset>
      {storageError ? <p className="gh-storage-alert" role="alert">{storageError}</p> : <p className="gh-dialog-note">Новая карточка сохраняется в этом браузере.</p>}
      <button type="submit" className="gh-dialog-button" disabled={!name.trim()}>Добавить в сад</button>
    </form>
  </dialog>;
}

type GardenProps = {
  plants: readonly GreenhousePlant[];
  favorites: readonly string[];
  plant: GreenhousePlant;
  giftOpened: boolean;
  badge: GreenhouseDecor | null;
  setBadge: (badge: GreenhouseDecor | null) => void;
  favorite: (id: string) => void;
  addPlant: (plant: NewPlant) => void;
  canAddPlant: boolean;
  storageError?: string;
};

export function GreenhouseGarden({ plants, favorites, plant, giftOpened, badge, setBadge, favorite, addPlant, canAddPlant, storageError }: GardenProps) {
  const [tab, setTab] = useState<'plants' | 'decor'>('plants');
  const [adding, setAdding] = useState(false);

  return <>
    <h1 className="gh-page-heading">Мой сад</h1>
    <div className="gh-segments" role="group" aria-label="Разделы сада">
      <button type="button" aria-pressed={tab === 'plants'} onClick={() => setTab('plants')}>Мои растения</button>
      <button type="button" aria-pressed={tab === 'decor'} onClick={() => setTab('decor')}>Коллекция</button>
    </div>
    {tab === 'plants' ? <ul className="gh-plant-list">
      {plants.map((item) => <li key={item.id} className={`gh-plant-card gh-plant-card-${item.sprite}`}>
        <Link to={plantRoom(item)} className="gh-plant-link" aria-label={`Комната растения ${item.name}`}>
          <div className="gh-plant-art" style={plantEnvironment(item.sprite)}><img src={plantSprite(item)} alt="" /></div>
          <div className="gh-plant-meta"><strong>{item.name}</strong><small>{item.species}</small><span>Ур. {item.level}</span></div>
        </Link>
        <button type="button" className="gh-plant-favorite" aria-label={`Избранное: ${item.name}`} aria-pressed={favorites.includes(item.id)} onClick={() => favorite(item.id)}><GreenhouseIcon name="heart" /></button>
      </li>)}
      <li>{canAddPlant ? <button type="button" className="gh-add-plant gh-press" onClick={() => setAdding(true)}><Plus size={31} strokeWidth={2.3} aria-hidden="true" /><span>Добавить<br />растение</span></button> : <p className="gh-add-plant">Достигнут предел хранения растений</p>}</li>
    </ul> : <section className="gh-collection-view" aria-label="Украшения">
      <p>Украшения для растения {plant.name}</p>
      <ul className="gh-plant-list">{greenhouseDecor.filter((item) => item.icon !== 'moon' || giftOpened).map((item) => <li key={item.icon}>
        <button className="gh-collection-item gh-press" type="button" aria-pressed={badge === item.icon} onClick={() => setBadge(badge === item.icon ? null : item.icon)}><GreenhouseIcon name={item.icon} /><strong>{item.title}</strong><span>{badge === item.icon ? 'Надето' : 'Примерить'}</span></button>
      </li>)}</ul>
      {!giftOpened && <p className="gh-collection-note">Лунный значок ждёт в почте.</p>}
    </section>}
    {adding && <AddPlantDialog addPlant={addPlant} close={() => setAdding(false)} storageError={storageError} />}
  </>;
}

function Laurel({ reverse = false }: { reverse?: boolean }) {
  return <svg className={reverse ? 'gh-laurel gh-laurel-right' : 'gh-laurel'} viewBox="0 0 42 97" fill="none" aria-hidden="true">
    <path d="M34 92C5 73 2 41 20 10" stroke="#dda144" strokeWidth="2.1" strokeLinecap="round" />
    <g fill="#f5bb5b" stroke="#ad7028" strokeWidth=".7">
      <path d="M17 20C13 12 17 6 24 2c2 8-1 14-7 18ZM11 33C4 29 4 22 7 16c6 3 9 12 4 17ZM11 45C2 43-1 37 1 29c7 1 11 8 10 16ZM14 59C5 61-1 55 1 48c7 0 13 4 13 11ZM20 73C10 76 5 71 3 64c8-2 14 1 17 9ZM29 85C20 90 13 88 9 81c7-4 16-3 20 4Z" />
      <path d="M13 35c0-9 6-13 14-14 0 8-6 13-14 14ZM11 47c4-9 10-12 17-11-2 8-8 12-17 11ZM15 61c3-9 9-12 16-12-1 8-7 13-16 12ZM23 75c0-8 6-13 12-14 2 8-4 13-12 14ZM32 86c-1-8 3-13 10-16 2 7-2 14-10 16Z" />
    </g>
  </svg>;
}

export function GreenhouseRanking({ plants }: { plants: readonly GreenhousePlant[] }) {
  const podium = [1, 0, 2];
  return <>
    <h1 className="gh-page-heading">Рейтинг</h1>
    <section className="gh-season-heading" aria-label="Чемпионат сезона">
      <Laurel /><div><h2>Чемпионат сезона</h2><p>Самое счастливое растение</p><span className="gh-season-time" title="Демонстрационный срок"><Clock3 size={15} aria-hidden="true" />Осталось 2 дня</span></div><Laurel reverse />
    </section>
    <div className="gh-podium" aria-label="Тройка лидеров">{podium.map((index) => {
      const plant = plants[index];
      const place = index + 1;
      return <Link key={plant.id} to={plantRoom(plant)} aria-label={`${place} место: ${plant.name}`} className={`gh-podium-plant gh-podium-${place}`}>
        {place === 1 && <Crown className="gh-podium-crown" size={49} strokeWidth={1.6} aria-hidden="true" />}
        <img src={plantSprite(plant)} alt="" /><span className="gh-podium-base">{place}</span>
      </Link>;
    })}</div>
    <ol className="gh-ranking-list">{plants.map((plant, index) => <li key={plant.id}>
      <Link to={plantRoom(plant)} aria-label={`${plant.name}, ${plant.happiness}% счастья в игре`}><span className="gh-ranking-place">{index + 1}</span><span className={`gh-ranking-avatar gh-plant-card-${plant.sprite}`}><img src={plantSprite(plant)} alt="" /></span><strong>{plant.name}</strong><span className="gh-ranking-score"><GreenhouseIcon name="heart" />{plant.happiness}%</span></Link>
    </li>)}</ol>
  </>;
}
