import { Award, ChevronRight, Moon, Sprout } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import type { OnlineLanguage } from './copy';
import type { CareOptions } from './gameApi';
import { gameCopy } from './gameCopy';
import { Time } from './parts';
import './care-streak.css';

const medalIds = { 3: 'care_streak_3', 7: 'care_streak_7', 14: 'care_streak_14' } as const;
const milestones = [3, 7, 14] as const;

const labels = {
  en: {
    title: 'Care streak', planned: 'Planned checks', current: 'Current streak', best: 'Best streak',
    nextMedal: 'Next medal', progress: 'Progress to next medal', earned: 'Earned', locked: 'To earn',
    paused: 'Streak saved while on vacation.', resumes: 'Vacation until', next: 'Next check',
    activeBy: 'Current check due by', zero: 'Your first on-time check starts a streak.',
    restart: 'Your next on-time check starts a new streak. You keep your best streak and medals.',
    firstPhoto: 'Add the first accepted photo to start your care streak.', unavailable: 'Streak details are unavailable.',
    allMedals: 'All care medals earned!', noWater: 'An on-time check counts even when the soil needs no water.',
    careLink: 'Open care schedule', credited: 'Check added to your streak.', newMedal: 'New medal',
  },
  ru: {
    title: 'Серия ухода', planned: 'Плановые проверки', current: 'Текущая серия', best: 'Лучшая серия',
    nextMedal: 'Следующая медаль', progress: 'Прогресс до следующей медали', earned: 'Получено', locked: 'Впереди',
    paused: 'Серия сохранена на время отпуска.', resumes: 'Отпуск до', next: 'Следующая проверка',
    activeBy: 'Текущая проверка до', zero: 'Серию начнёт первая проверка в срок.',
    restart: 'Следующая проверка в срок начнёт новую серию. Ваш рекорд и медали сохранены.',
    firstPhoto: 'Добавьте первое принятое фото, чтобы начать серию ухода.', unavailable: 'Данные о серии недоступны.',
    allMedals: 'Все медали за уход получены!', noWater: 'Проверка в срок засчитывается, даже если полив не нужен.',
    careLink: 'Открыть расписание ухода', credited: 'Проверка зачтена в серию.', newMedal: 'Новая медаль',
  },
};

function medalName(language: OnlineLanguage, threshold: number): string {
  const id = medalIds[threshold as keyof typeof medalIds];
  return id ? gameCopy[language].badges[id] : String(threshold);
}

export function CareStreak({ care, activated, language, careUrl }: {
  care: CareOptions; activated: boolean; language: OnlineLanguage; careUrl?: string;
}) {
  const titleId = useId();
  const words = labels[language];
  const streak = activated ? care.streak : null;
  const compact = careUrl !== undefined;
  const emptyText = activated ? words.unavailable : words.firstPhoto;
  const award = streak?.nextMilestone;
  const number = new Intl.NumberFormat(language);
  const window = care.window;
  const date = streak?.paused ? care.vacationUntil : window?.nextDueAt;
  const Heading = compact ? 'h3' : 'h2';

  return (
    <section className={'bv-care-streak' + (compact ? ' bv-care-streak-compact' : '')} aria-labelledby={titleId}>
      <header className="bv-streak-heading">
        <span className="bv-streak-emblem" aria-hidden="true"><Sprout size={23} strokeWidth={2.2} /></span>
        <div><Heading id={titleId}>{words.title}</Heading><small>{words.planned}</small></div>
      </header>
      {!streak ? <p className="bv-streak-context">{emptyText}</p> : <>
        <dl className="bv-streak-stats">
          <div><dt>{words.current}</dt><dd data-current={streak.current}>{number.format(streak.current)}</dd></div>
          <div><dt>{words.best}</dt><dd data-best={streak.best}>{number.format(streak.best)}</dd></div>
        </dl>
        {award != null && <div className="bv-streak-progress">
          <div><span>{words.nextMedal}{!compact && ' · ' + medalName(language, award)}</span><strong>{number.format(streak.current)} / {number.format(award)}</strong></div>
          <progress aria-label={words.progress} max={award} value={streak.current} />
        </div>}
        {streak.paused && <p className="bv-streak-pause"><Moon size={16} aria-hidden="true" />{words.paused}</p>}
        {award === null && <p className="bv-streak-all"><Award size={17} aria-hidden="true" />{words.allMedals}</p>}
        {!compact && <>
          <div className="bv-streak-schedule">
            {!streak.paused && window?.status === 'pending' && <p>{words.activeBy} <Time value={window.endsAt} language={language} /></p>}
            {date && <p>{streak.paused ? words.resumes : words.next} <Time value={date} language={language} /></p>}
            {streak.current === 0 && !streak.paused && <p>{streak.best > 0 ? words.restart : words.zero}</p>}
            <p>{words.noWater}</p>
          </div>
          <ul className="bv-streak-medals" aria-label={gameCopy[language].achievements}>
            {milestones.map((milestone) => {
              const earned = streak.earnedMilestones.includes(milestone);
              return <li key={milestone} data-earned={earned}>
                <Award size={21} aria-hidden="true" />
                <div><strong>{medalName(language, milestone)}</strong><small>{number.format(milestone)} · {earned ? words.earned : words.locked}</small></div>
              </li>;
            })}
          </ul>
        </>}
      </>}
      {careUrl && streak && <Link className="bv-streak-open" to={careUrl} aria-label={words.careLink}><ChevronRight size={18} aria-hidden="true" /></Link>}
    </section>
  );
}

export function StreakCelebration({ language, medals }: { language: OnlineLanguage; medals: number[] }) {
  const words = labels[language];
  return <span className="bv-streak-celebration" data-new-medal={medals.length > 0}>
    <Award size={18} aria-hidden="true" />
    <span>{words.credited}{medals.map((threshold) => ' ' + words.newMedal + ': ' + medalName(language, threshold) + '.')}</span>
  </span>;
}
