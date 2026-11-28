import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronRight } from 'lucide-react'
import { GreenhouseIcon } from './GreenhouseIcon'
import { plantEnvironment, plantSprite, type GreenhousePlant } from './greenhousePlants'
import './contests.css'

const topics = [
  { id: 'shelf', title: 'Уютная полка', votes: 42 },
  { id: 'jungle', title: 'Мини-джунгли', votes: 35 },
  { id: 'studio', title: 'Солнечная мастерская', votes: 23 },
] as const

type Topic = (typeof topics)[number]['id']

export function GreenhouseContests({ plant }: { plant: GreenhousePlant; active: boolean }) {
  const [tab, setTab] = useState<'contest' | 'vote'>('contest')
  const [entry, setEntry] = useState<{ plantId: string; name: string; caption: string; sprite: GreenhousePlant['sprite'] } | null>(null)
  const [caption, setCaption] = useState('Мой уютный уголок')
  const [selected, setSelected] = useState<Topic | null>(null)
  const [vote, setVote] = useState<Topic | null>(null)
  const participating = entry !== null
  const totalVotes = topics.reduce((total, topic) => total + topic.votes, 0) + Number(vote !== null)

  return <div className="gh-contests">
    <h1 className="gh-page-heading">Конкурсы</h1>
    <p className="gh-contests-demo">Локальная демонстрация</p>
    <div className="gh-segments" role="group" aria-label="Разделы конкурсов"><button type="button" aria-pressed={tab === 'contest'} onClick={() => setTab('contest')}>Конкурс</button><button type="button" aria-pressed={tab === 'vote'} onClick={() => setTab('vote')}>Голосование</button></div>
    <div hidden={tab !== 'contest'}>
    <section className="gh-contests-hero" aria-labelledby="gh-contests-season">
      <div className="gh-contests-sparkle" aria-hidden="true">✦ &nbsp; ✧ &nbsp; ✦</div>
      <p className="gh-contests-eyebrow">КОНКУРС СЕЗОНА</p>
      <h2 id="gh-contests-season">Самый уютный уголок</h2>
      <p>Покажите, как уютно вашему растению!</p>
      <div className="gh-contests-art" style={plantEnvironment(entry?.sprite ?? plant.sprite)}>
        <img src={plantSprite(entry ? { ...plant, sprite: entry.sprite } : plant)} alt="" />
        <GreenhouseIcon name="trophy" className="gh-contests-trophy" />
        <span>Демо-иллюстрация</span>
      </div>
      <div className="gh-contests-entry" aria-live="polite">
        <div><small>{entry ? 'Ваша заявка' : 'Ваш участник'}</small><strong>{entry ? entry.name : `${plant.name} · ${plant.species}`}</strong>{entry && <small>{entry.caption}</small>}</div>
        {participating && <span className="gh-contests-joined"><Check size={16} /> Участвует</span>}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); if (!participating && caption.trim()) setEntry({ plantId: plant.id, name: plant.name, caption: caption.trim(), sprite: plant.sprite }) }}>
      {!participating && <label className="gh-contests-caption">Подпись к заявке<input value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={100} /></label>}
      <button className="gh-contests-primary" type="submit" disabled={participating || !caption.trim()}>{participating ? 'Заявка добавлена' : 'Подтвердить участие'}</button>
      </form>
      <p className="gh-contests-note">В демо участвует иллюстрация, не настоящее фото.</p>
    </section>
    <details className="gh-contests-info"><summary><GreenhouseIcon name="star" className="gh-contests-info-icon" /><strong id="gh-contests-rules">Правила и награды</strong></summary>
      <div><p>Демо: подача заявок 1–3 декабря, голосование 4–6 декабря. Одна заявка и один голос на аккаунт; за себя голосовать нельзя. В настоящем конкурсе нужны фото и модерация. Демо-награда — символический кубок; очки и монеты не начисляются.</p></div>
    </details>
    <Link aria-label="Посмотреть рейтинг" className="gh-contests-ranking" to="/greenhouse/ranking" state={{ plantId: plant.id }}><GreenhouseIcon name="trophy" className="gh-contests-ranking-icon" /><span><strong>Рейтинг сезона</strong><small>Посмотреть рейтинг</small></span><ChevronRight size={23} /></Link>
    </div>
    <div hidden={tab !== 'vote'}>
    <section className="gh-contests-poll" aria-labelledby="gh-contests-poll-title">
      <p className="gh-contests-eyebrow">ВЫБИРАЕМ ВМЕСТЕ</p>
      <h2 id="gh-contests-poll-title">Тема следующего конкурса</h2>
      <p aria-live="polite">{vote ? 'Спасибо! Ваш голос учтён в этой демонстрации.' : 'Какая тема вам нравится больше?'}</p>
      {!vote ? <fieldset className="gh-contests-options"><legend className="gh-contests-visually-hidden">Выберите тему</legend>{topics.map((topic) => <label key={topic.id} className={selected === topic.id ? 'gh-contests-option gh-contests-option-selected' : 'gh-contests-option'}><input type="radio" name="gh-contest-topic" value={topic.id} checked={selected === topic.id} onChange={() => setSelected(topic.id)} /><span className={`gh-contests-topic-art gh-contests-topic-${topic.id}`} aria-hidden="true" /><span>{topic.title}</span></label>)}</fieldset> : <div className="gh-contests-results" aria-label="Результаты голосования">{topics.map((topic) => {
        const count = topic.votes + Number(vote === topic.id)
        const percent = Math.round(count / totalVotes * 100)
        return <div key={topic.id} className="gh-contests-result"><div><strong>{topic.title}{vote === topic.id ? ' ✓' : ''}</strong><span>{percent}% · {count}</span></div><div className="gh-contests-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div></div>
      })}<small>Демо-голоса: {totalVotes}</small></div>}
      {!vote && <button className="gh-contests-primary" type="button" disabled={!selected} onClick={() => setVote(selected)}>Отдать голос</button>}
      <p className="gh-contests-note">Один голос в локальной демонстрации.</p>
    </section>
    </div>
  </div>
}




