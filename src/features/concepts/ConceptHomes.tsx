import { ConceptIcon } from './ConceptIcon';
import { decor, plant, residents, type ConceptId } from './conceptFixtures';
import {
  ActionNode, CareStrip, Chip, Experience, FriendsChip, LoveButton, Mood,
  RankChip, Resident, SeasonCard, SocialTeaser,
} from './ConceptWidgets';
import type { ConceptPlay } from './useConceptPlay';

const replies: Record<ConceptId, string[]> = {
  a: ['Привет! Я нашёл самое солнечное место.', 'Как хорошо, что ты заглянул!', 'Давай ещё минутку посидим у окна.'],
  b: ['Сегодня я готова к своему лучшему кадру!', 'Внимание, мой новый лист пока секрет.', 'С таким светом у нас всё получится.'],
  c: ['Слышишь? Сегодня луна шепчет листьям.', 'Я берег для тебя немного лунного света.', 'Посмотри, как светятся дорожки!'],
};

function FredReply({ concept, play }: { concept: ConceptId; play: ConceptPlay }) {
  const lines = replies[concept];
  return <p className="cx-fred-reply" aria-live="polite"><span key={play.greetings}>{lines[play.greetings % lines.length]}</span></p>;
}

function TryDecor({ play }: { play: ConceptPlay }) {
  const item = decor[play.equipped];
  return <button type="button" className="cx-decor-toggle cx-press" aria-label={`Сменить украшение. Сейчас: ${item.name}`} onClick={play.cycleDecor}><ConceptIcon name={item.icon} /><span>{item.name}</span></button>;
}

function EquippedPin({ play }: { play: ConceptPlay }) {
  if (play.equipped === 0) return null;
  const item = decor[play.equipped];
  return <span className="cx-equipped-pin" data-item={item.style} aria-hidden="true"><ConceptIcon name={item.icon} /></span>;
}

function GreetingEffects({ play }: { play: ConceptPlay }) {
  return play.greetings > 0
    ? <span className="cx-greet-effects" key={play.greetings} aria-hidden="true"><ConceptIcon name="heart" /><ConceptIcon name="spark" /><ConceptIcon name="heart" /></span>
    : null;
}

function ArenaPodium({ play }: { play: ConceptPlay }) {
  return <section className="cx-b-league">
    <header><ConceptIcon name="trophy" /><div><small>Сезон</small><h2>Лига первого листа</h2></div></header>
    <div className="cx-podium" aria-label="Пример подиума">
      {[residents[1], residents[0], residents[2]].map((resident, position) => <div className={`cx-podium-place place-${position}`} key={resident.name}><Resident resident={resident} /><span>{resident.name}</span><strong>{position === 0 ? 2 : position === 1 ? 1 : 3}</strong></div>)}
    </div>
    <div className="cx-b-season-prize"><ConceptIcon name="trophy" /><span>Медаль первого листа</span></div>
    <footer><RankChip play={play} /><button className="cx-button cx-press" type="button" onClick={() => play.open('season')}>К сезону</button></footer>
  </section>;
}

function CardMail({ play }: { play: ConceptPlay }) {
  return <section className="cx-b-mail">
    <h2>Почта и подарки</h2>
    <div>
      <button type="button" className="cx-b-postcard cx-press" onClick={() => play.open('mail')} aria-label={play.unread ? `Письма: ${play.unread}` : 'Письма'}>
        <span className="cx-b-postcard-art"><img src="/concept-art/a-room.png" alt="" /><ConceptIcon name="mail" />{play.unread > 0 && <span className="cx-node-count">{play.unread}</span>}</span><span>Письма</span>
      </button>
      <ActionNode icon="gift" label="Посылка" count={play.giftOpened ? 0 : 1} onClick={() => play.open('gift')} />
    </div>
  </section>;
}

export function RoomHome({ play }: { play: ConceptPlay }) {
  return <>
    <div className="cx-a-layout">
      <section className="cx-a-room" aria-labelledby="concept-heading" data-decor={decor[play.equipped].style}>
        <header className="cx-a-heading">
          <div><h1 id="concept-heading">Дом Фреда</h1><span className="cx-a-id"><i aria-hidden="true" />{play.character.mood}</span></div>
          <div className="cx-a-hud"><Chip icon="coin" label={`${plant.currency} монет`}>{plant.currency}</Chip><Chip icon="leaf">Ур. {plant.level}</Chip></div>
        </header>
        <div className="cx-a-stage">
          <FredReply concept="a" play={play} />
          <button className="cx-a-fred" type="button" aria-label="Поздороваться с Фредом" onClick={play.greet}><img src="/concept-art/a-room.png" alt="" fetchPriority="high" /></button>
          <EquippedPin play={play} /><GreetingEffects play={play} />
          <div className="cx-a-node-mail"><ActionNode icon="mail" label="Почта" count={play.unread} onClick={() => play.open('mail')} /></div>
          <div className="cx-a-node-gift"><ActionNode icon="gift" label="Посылка" count={play.giftOpened ? 0 : 1} onClick={() => play.open('gift')} /></div>
          <div className="cx-a-stage-tools"><TryDecor play={play} /><LoveButton play={play} /></div>
        </div>
        <div className="cx-a-status"><Experience play={play} /><Mood /></div>
      </section>
      <aside className="cx-a-board" aria-label="События Фреда">
        <div className="cx-a-board-meta"><FriendsChip play={play} /><RankChip play={play} /></div>
        <div className="cx-a-mail-task"><ConceptIcon name="mail" /><div><strong>На подоконнике почта</strong><span>{play.unread > 0 ? `Новых писем: ${play.unread}` : 'Всё прочитано'}</span></div><button type="button" className="cx-text-button" onClick={() => play.open('mail')}>Открыть</button></div>
        <SocialTeaser play={play} />
        <SeasonCard play={play} />
        <button type="button" className="cx-a-shelf cx-press" onClick={() => play.open('collection')}>
          <span className="cx-a-shelf-objects" aria-hidden="true">{decor.map((item) => <ConceptIcon key={item.style} name={item.icon} />)}</span><span>Украшения Фреда</span>
        </button>
      </aside>
      <div className="cx-a-care"><CareStrip play={play} /></div>
    </div>
  </>;
}

export function CardHome({ play }: { play: ConceptPlay }) {
  return <>
    <header className="cx-b-heading">
      <div><h1 id="concept-heading">Мона — будущая звезда</h1></div>
      <Chip icon="coin" label={`${plant.currency} монет`}>{plant.currency}</Chip>
    </header>
    <div className="cx-b-layout">
      <section className="cx-b-card" aria-label="Коллекционная карточка Моны" data-decor={decor[play.equipped].style}>
        <div className="cx-b-card-face">
          <div className="cx-b-name"><strong>МОНА</strong><span>Монстера · {play.character.mood}</span></div>
          <span className="cx-b-level">Ур.<strong>{plant.level}</strong></span>
          <button className="cx-b-fred" type="button" aria-label={`Поздороваться с ${play.character.with}`} onClick={play.greet}><img src="/concept-art/b-character.png" alt="" fetchPriority="high" /></button>
          <EquippedPin play={play} /><GreetingEffects play={play} />
          <div className="cx-b-card-actions"><TryDecor play={play} /><LoveButton play={play} /></div>
        </div>
        <FredReply concept="b" play={play} />
        <footer><Experience play={play} /><Mood /></footer>
      </section>
      <div className="cx-b-activity">
        <section className="cx-b-friends"><header><h2>Круг Моны</h2><FriendsChip play={play} /></header><SocialTeaser play={play} /></section>
        <CardMail play={play} />
        <ArenaPodium play={play} />
      </div>
      <div className="cx-b-care"><CareStrip play={play} /></div>
    </div>
  </>;
}

export function WorldHome({ play }: { play: ConceptPlay }) {
  return <>
    <section className="cx-c-world" aria-labelledby="concept-heading" data-decor={decor[play.equipped].style}>
      <img className="cx-c-background" src="/concept-art/c-world.png" alt="" fetchPriority="high" />
      <header className="cx-c-hud">
        <Chip icon="moon" label={`${plant.currency} лунных семян`}>{plant.currency}</Chip>
        <Chip icon="leaf">Ур. {plant.level}</Chip>
        <RankChip play={play} />
      </header>
      <div className="cx-c-heading"><span>{play.character.name} · {play.character.mood}</span><h1 id="concept-heading">Лунная<br />оранжерея</h1><FredReply concept="c" play={play} /></div>
      <button className="cx-c-fred cx-press" type="button" aria-label={`Поздороваться с ${play.character.with}`} onClick={play.greet}><ConceptIcon name="spark" /><span>{play.character.name}</span></button>
      <span className="cx-fireflies" aria-hidden="true"><i /><i /><i /></span>
      <EquippedPin play={play} /><GreetingEffects play={play} />
      <div className="cx-c-node-mail"><ActionNode icon="mail" label="Почта" count={play.unread} onClick={() => play.open('mail')} /></div>
      <div className="cx-c-node-gift"><ActionNode icon="gift" label="Посылка" count={play.giftOpened ? 0 : 1} onClick={() => play.open('gift')} /></div>
      <div className="cx-c-node-friends"><ActionNode icon="friends" label="Друзья" onClick={() => play.open('friends')} /></div>
      <div className="cx-c-node-season"><ActionNode icon="trophy" label="Сезон" onClick={() => play.open('season')} /></div>
      <div className="cx-c-world-meta"><Experience play={play} /><Mood /></div>
      <div className="cx-c-world-actions"><TryDecor play={play} /><LoveButton play={play} /></div>
    </section>
    <div className="cx-c-quay">
      <CareStrip play={play} />
      <div className="cx-c-social"><FriendsChip play={play} /><SocialTeaser play={play} /></div>
      <SeasonCard play={play} />
    </div>
  </>;
}
