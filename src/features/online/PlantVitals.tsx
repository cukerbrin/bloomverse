import { Bell, ChevronRight, Droplet, Sprout } from 'lucide-react';
import { Link } from 'react-router-dom';
import { GreenhouseIcon } from '../greenhouse/GreenhouseIcon';
import { CareStreak } from './CareStreak';
import type { OnlineLanguage } from './copy';
import type { GameSnapshot } from './gameApi';
import type { GameCopy } from './gameCopy';
import { derivePlantVitals } from './plantVitalsState';
import './plant-vitals.css';

const labels = {
  en: {
    title: 'Plant at a glance',
    popularity: 'Hearts received',
    level: 'Level',
    happiness: 'Game happiness',
    gameNote: 'Game score, not health',
    soil: 'Soil check',
    water: 'Last recorded watering',
    noWater: 'No entry yet',
    reminders: 'Care reminders',
    soilStatus: {
      ready: 'Ready to check',
      completed: 'Checked',
      expired: 'Window closed',
      vacation: 'Care paused',
      needsPhoto: 'Add the first photo',
      unavailable: 'Schedule unavailable',
    },
    dateLabel: { ready: 'Until', completed: 'Next', expired: 'Next', vacation: 'Until' },
  },
  ru: {
    title: 'Характеристики растения',
    popularity: 'Получено сердечек',
    level: 'Уровень',
    happiness: 'Счастье в игре',
    gameNote: 'Игровая оценка, не здоровье',
    soil: 'Проверка почвы',
    water: 'Последний полив',
    noWater: 'Пока нет записей',
    reminders: 'Напоминания об уходе',
    soilStatus: {
      ready: 'Пора проверить',
      completed: 'Проверка отмечена',
      expired: 'Окно проверки закрыто',
      vacation: 'Уход на паузе',
      needsPhoto: 'Добавить первое фото',
      unavailable: 'Расписание недоступно',
    },
    dateLabel: { ready: 'До', completed: 'Следующая', expired: 'Следующая', vacation: 'До' },
  },
};

function VitalsDate({ when, language }: { when: string; language: OnlineLanguage }) {
  const date = new Date(when);
  const day = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
  const full = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'short' }).format(date);
  return <time dateTime={when} title={full}><span aria-hidden="true">{day}</span><span className="bv-sr-only">{full}</span></time>;
}

export function PlantVitals({ snapshot, language, game, careUrl, photosUrl }: {
  snapshot: Pick<GameSnapshot, 'plant' | 'progress' | 'care' | 'journal'>;
  language: OnlineLanguage;
  game: GameCopy;
  careUrl: string;
  photosUrl: string;
}) {
  const words = labels[language];
  const { progress } = snapshot;
  const { soil, lastWateredAt } = derivePlantVitals({
    activatedAt: snapshot.plant.activatedAt,
    care: snapshot.care,
    journal: snapshot.journal,
  });
  const dateLabel = soil.status in words.dateLabel
    ? words.dateLabel[soil.status as keyof typeof words.dateLabel]
    : null;
  const checkUrl = soil.status === 'needsPhoto' ? photosUrl : careUrl;
  const percent = progress.happiness === null
    ? null
    : new Intl.NumberFormat(language, { style: 'percent' }).format(progress.happiness / 100);

  return (
    <section className="bv-plant-vitals" aria-label={words.title}>
      <header className="bv-vitals-heading">
        <h2>{words.title}</h2>
        <span className="bv-vitals-hearts" title={words.popularity}>
          <GreenhouseIcon name="heart" />
          <span className="bv-sr-only">{words.popularity} </span>
          {progress.heartCount}
        </span>
      </header>
      <dl className="bv-vitals-grid">
        <div className="bv-vital bv-vital-level">
          <dt><GreenhouseIcon name="star" />{words.level}</dt>
          <dd>
            <div className="bv-vital-score"><strong>{progress.level}</strong><span>{progress.xp} XP</span></div>
            <progress aria-label={game.nextLevel} max={100} value={progress.levelXp} />
          </dd>
        </div>
        <div className="bv-vital bv-vital-happiness" title={game.moodInfo}>
          <dt><GreenhouseIcon name="care" />{words.happiness}</dt>
          <dd>
            <div className="bv-vital-score">
              <strong>{percent ?? game.unscored}</strong>
              {percent && <span>{game.moods[progress.mood]}</span>}
            </div>
            <small>{words.gameNote}</small>
          </dd>
        </div>
        <div className="bv-vital bv-vital-soil" data-status={soil.status}>
          <dt><Sprout size={19} aria-hidden="true" />{words.soil}</dt>
          <dd>
            <Link className="bv-vital-care-link" to={checkUrl}>{words.soilStatus[soil.status]}<ChevronRight size={14} aria-hidden="true" /></Link>
            {soil.date && dateLabel && <small>{dateLabel} <VitalsDate when={soil.date} language={language} /></small>}
          </dd>
        </div>
        <div className="bv-vital bv-vital-water">
          <dt><Droplet size={19} aria-hidden="true" />{words.water}</dt>
          <dd>{lastWateredAt
            ? <strong><VitalsDate when={lastWateredAt} language={language} /></strong>
            : <span className="bv-vital-empty">{words.noWater}</span>}
          </dd>
        </div>
      </dl>
      <CareStreak care={snapshot.care} activated={!!snapshot.plant.activatedAt} language={language} careUrl={careUrl} />
      <Link className="bv-vitals-reminders" to="/online/settings#care-notifications"><Bell size={16} aria-hidden="true" />{words.reminders}<ChevronRight size={14} aria-hidden="true" /></Link>
    </section>
  );
}
