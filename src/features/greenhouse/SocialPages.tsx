import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Heart, MessageCircle, Send, Shield } from 'lucide-react'
import { greenhousePersonalities, greenhousePlants, plantEnvironment, plantSprite, type GreenhousePlant } from './greenhousePlants'
import { socialLimits, socialThreadKey } from './greenhouseSocial'
import { deleteGreenhouseMessage, sendGreenhouseMessage, setGreenhouseBlocked, setGreenhouseFollowing, useGreenhouseStorage } from './useGreenhouseStorage'
import './social.css'

type Props = { plant: GreenhousePlant; plants: readonly GreenhousePlant[] }
type PeerProps = Props & { peerId?: string }
type Peer = (typeof greenhousePlants)[number]
const descriptions: Record<GreenhousePlant['sprite'], string> = {
  fred: 'Любит солнечные утра и тихие разговоры.',
  bella: 'Находит красоту в каждом уголке сада.',
  spike: 'Ценит солнце и всегда остаётся собой.',
  monti: 'Исследует новые места и мечтает о джунглях.',
  sana: 'Любит придумывать, как помочь соседям по полке.',
  ivy: 'Превращает обычный день в игру.',
  zizi: 'Встречает друзей с неизменной вежливостью.',
  lily: 'Любит тихие вечера и придумывает истории.',
  arlo: 'Замечает маленькие открытия даже на знакомой полке.',
  curly: 'Всегда находит повод выглянуть из горшка.',
  gera: 'Любит встречать гостей на своём подоконнике.',
}
const peerById = (id?: string) => greenhousePlants.find((item) => item.id === id)
const errorText: Record<string, string> = { unavailable: 'Браузер не сохранил изменение. Попробуйте снова.', conflict: 'Данные изменились в другой вкладке. Проверьте их и попробуйте снова.', invalid: 'Не удалось выполнить действие. Проверьте данные.', limit: 'Достигнут предел: 50 сообщений в переписке.' }

function ActorSelect({ plant, plants }: Props) {
  const location = useLocation()
  const navigate = useNavigate()
  return <label className="gh-social-actor">Пишу от имени<select value={plant.id} onChange={(event) => navigate(location.pathname, { replace: true, state: { plantId: event.currentTarget.value } })}>{plants.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
}
export function SocialIdentity(props: Props) { return <ActorSelect {...props} /> }
function DemoNotice() { return <p className="gh-social-demo">Демо: сообщения сохраняются здесь и не отправляются другим людям.</p> }
function Avatar({ peer }: { peer: GreenhousePlant }) { return <span className="gh-social-avatar" style={plantEnvironment(peer.sprite)}><img src={plantSprite(peer)} alt="" /></span> }
function Header({ title, ...props }: Props & { title: string }) { return <><h1 className="gh-page-heading">{title}</h1><ActorSelect {...props} /><DemoNotice /></> }

export function SocialFriends({ plant, plants }: Props) {
  const { data } = useGreenhouseStorage()
  const following = data.social.following[plant.id] ?? []
  const blocked = data.social.blocked[plant.id] ?? []
  return <div className="gh-social"><Header title="Друзья" plant={plant} plants={plants} /><div className="gh-social-title-row"><h2>Наш сад</h2><span>Подписки: {following.length}</span></div><div className="gh-social-list">{greenhousePlants.filter((peer) => peer.id !== plant.id).map((peer) => <article className="gh-social-person" key={peer.id}><Avatar peer={peer} /><div><strong>{peer.name}</strong><small>{peer.species} · {greenhousePersonalities[peer.sprite]}</small>{blocked.includes(peer.id) && <small>Заблокирован</small>}</div><Link to={`/greenhouse/friend/${peer.id}`} state={{ plantId: plant.id }} aria-label={`Профиль: ${peer.name}`}><ChevronRight size={22} /></Link><Link to={`/greenhouse/messages/${peer.id}`} state={{ plantId: plant.id }} aria-label={`Сообщение: ${peer.name}`}><MessageCircle size={20} /></Link></article>)}</div><Link className="gh-social-wide-link" to="/greenhouse/messages" state={{ plantId: plant.id }}><MessageCircle size={21} /> Мои сообщения <ChevronRight size={20} /></Link></div>
}

export function SocialFriend({ plant, plants, peerId }: PeerProps) {
  const { data } = useGreenhouseStorage()
  const [error, setError] = useState('')
  const peer = peerById(peerId)
  if (!peer || peer.id === plant.id) return <div className="gh-social"><Header title="Друзья" plant={plant} plants={plants} /><p className="gh-social-card">Выберите другого персонажа в саду друзей.</p><Link className="gh-social-back" to="/greenhouse/friends" state={{ plantId: plant.id }}>К друзьям</Link></div>
  const id = peer.id
  const following = (data.social.following[plant.id] ?? []).includes(id)
  const blocked = (data.social.blocked[plant.id] ?? []).includes(id)
  function action(result: string) { setError(result === 'saved' ? '' : errorText[result] ?? 'Не удалось выполнить действие.') }
  return <div className="gh-social"><h1 className="gh-page-heading">Друг</h1><ActorSelect plant={plant} plants={plants} /><DemoNotice /><Link className="gh-social-back" to="/greenhouse/friends" state={{ plantId: plant.id }}><ArrowLeft size={17} /> Все друзья</Link><section className="gh-social-hero" style={plantEnvironment(peer.sprite)}><img src={plantSprite(peer)} alt="" /><div><small>{peer.species} · {greenhousePersonalities[peer.sprite]}</small><h2>{peer.name}</h2></div></section><section className="gh-social-card"><p>{descriptions[peer.sprite]}</p>{blocked && <p className="gh-social-note"><Shield size={17} /> Персонаж заблокирован. История сохранена, отправка отключена.</p>}{error && <p className="gh-social-error" role="alert">{error}</p>}<div className="gh-social-buttons"><button type="button" disabled={blocked} onClick={() => action(setGreenhouseFollowing(plant.id, id, !following))}><Heart size={19} fill={following ? 'currentColor' : 'none'} />{following ? 'Отписаться' : 'Подписаться'}</button><Link to={`/greenhouse/messages/${peer.id}`} state={{ plantId: plant.id }}><MessageCircle size={19} /> Написать сообщение</Link></div><button className="gh-social-block" type="button" onClick={() => action(setGreenhouseBlocked(plant.id, id, !blocked))}>{blocked ? 'Разблокировать' : 'Заблокировать'}</button></section></div>
}

export function SocialMessages({ plant, plants, peerId }: PeerProps) {
  const { data } = useGreenhouseStorage()
  const peer = peerById(peerId)
  if (peerId && peer && peer.id !== plant.id) return <Thread key={`${plant.id}:${plant.name}:${plant.species}:${plant.sprite}:${peer.id}`} plant={plant} plants={plants} peer={peer} />
  if (peerId) return <div className="gh-social"><Header title="Сообщения" plant={plant} plants={plants} /><p className="gh-social-card">Выберите другого персонажа для переписки.</p><Link className="gh-social-back" to="/greenhouse/messages" state={{ plantId: plant.id }}>Все сообщения</Link></div>
  return <div className="gh-social"><Header title="Сообщения" plant={plant} plants={plants} /><p className="gh-social-subtitle">Ваши локальные переписки</p><div className="gh-social-list">{greenhousePlants.filter((item) => item.id !== plant.id).map((item) => {
    const thread = data.social.threads[socialThreadKey(plant.id, item.id)] ?? []
    return <Link className="gh-social-person gh-social-thread-link" key={item.id} to={`/greenhouse/messages/${item.id}`} state={{ plantId: plant.id }} aria-label={`Переписка: ${item.name}`}><Avatar peer={item} /><div><strong>{item.name}</strong><small>{thread.length ? thread[thread.length - 1].text : 'Пока нет сообщений'}</small></div><ChevronRight size={21} /></Link>
  })}</div><Link className="gh-social-back" to="/greenhouse/friends" state={{ plantId: plant.id }}>К друзьям</Link></div>
}

function Thread({ plant, plants, peer }: Props & { peer: Peer }) {
  const { data } = useGreenhouseStorage()
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const id = peer.id
  const messages = data.social.threads[socialThreadKey(plant.id, id)] ?? []
  const blocked = (data.social.blocked[plant.id] ?? []).includes(id)
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.trim()) return
    const result = sendGreenhouseMessage(plant.id, id, draft.trim(), plant)
    if (result === 'saved') { setDraft(''); setError('') } else setError(errorText[result] ?? 'Не удалось сохранить сообщение.')
  }
  function remove(messageId: string) {
    const result = deleteGreenhouseMessage(plant.id, id, messageId)
    if (result === 'saved') { setRemoving(null); setError('') } else setError(errorText[result] ?? 'Не удалось удалить сообщение.')
  }
  return <div className="gh-social"><h1 className="gh-page-heading">Сообщения</h1><ActorSelect plant={plant} plants={plants} /><DemoNotice /><Link className="gh-social-back" to="/greenhouse/messages" state={{ plantId: plant.id }}><ArrowLeft size={17} /> Все сообщения</Link><div className="gh-social-conversation"><Link className="gh-social-conversation-head" to={`/greenhouse/friend/${peer.id}`} state={{ plantId: plant.id }}><Avatar peer={peer} /><span><strong>{peer.name}</strong><small>{peer.species} · {greenhousePersonalities[peer.sprite]}</small></span><ChevronRight size={20} /></Link><div className="gh-social-messages" aria-live="polite">{messages.length === 0 ? <p className="gh-social-empty">Здесь пока нет сообщений. Напишите первое!</p> : messages.map((message) => <article className="gh-social-message" key={message.id}><p>{message.text}</p><small>{new Date(message.createdAt).toLocaleString('ru-RU')}</small>{removing === message.id ? <div className="gh-social-confirm"><span>Удалить это сообщение?</span><button type="button" onClick={() => remove(message.id)}>Удалить</button><button type="button" onClick={() => setRemoving(null)}>Отмена</button></div> : <button type="button" className="gh-social-delete" onClick={() => setRemoving(message.id)}>Удалить сообщение</button>}</article>)}</div>{blocked && <p className="gh-social-note">Персонаж заблокирован. Чтобы написать, сначала разблокируйте его в профиле.</p>}{error && <p className="gh-social-error" role="alert">{error}</p>}{messages.length >= socialLimits.messagesPerThread && <p className="gh-social-note">Достигнут предел: 50 сообщений в переписке.</p>}<form className="gh-social-compose" onSubmit={send}><label htmlFor="gh-social-message">Сообщение</label><textarea id="gh-social-message" rows={3} maxLength={socialLimits.messageLength} value={draft} onChange={(event) => setDraft(event.currentTarget.value)} placeholder="Напишите что-нибудь доброе…" /><div><small>{draft.length} / {socialLimits.messageLength}</small><button type="submit" disabled={!draft.trim() || blocked || messages.length >= socialLimits.messagesPerThread}><Send size={17} /> Сохранить сообщение</button></div></form></div></div>
}
