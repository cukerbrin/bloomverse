import { useEffect, useRef, useState } from 'react'
import { Heart, MessageCircle, UsersRound, Mail, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { plantEnvironment, type GreenhousePlant } from './greenhousePlants'
import { greenhouseLimits, type FeedPostId, type FeedState } from './greenhouseStorage'
import type { SocialState } from './greenhouseSocial'
import { setGreenhouseFollowing, addGreenhouseFeedComment } from './useGreenhouseStorage'
import { SocialIdentity } from './SocialPages'
import './feed.css'

type FeedFilter = 'Все' | 'Друзья' | 'Избранное'
type PostId = FeedPostId

const posts: { id: PostId; name: string; text: string; likes: number; comments: number }[] = [
  { id: 'bella', name: 'Белла', text: 'Новая полка, новый образ! 💅\nКак вам мой стиль?', likes: 142, comments: 28 },
  { id: 'monti', name: 'Монти', text: 'Сегодня исследую новые 🌿\nджунгли в гостиной! 🌿', likes: 96, comments: 14 },
  { id: 'spike', name: 'Спайк', text: 'Открыл мастерскую на солнечном окне.\nЗаходите. Только без лишней воды! 🌵', likes: 73, comments: 9 },
]

export function GreenhouseFeed({ plant, plants, active, feed, social, storageError, update }: { plant: GreenhousePlant; plants: readonly GreenhousePlant[]; active: boolean; feed: FeedState; social: SocialState; storageError?: string; update: (change: (current: FeedState) => FeedState) => void }) {
  const [filter, setFilter] = useState<FeedFilter>('Все')
  const [activePost, setActivePost] = useState<PostId>('bella')
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [commentError, setCommentError] = useState('')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { liked, favorites, comments } = feed
  const toggle = (id: PostId, field: 'liked' | 'favorites') => update((current) => ({ ...current, [field]: current[field].includes(id) ? current[field].filter((value) => value !== id) : [...current[field], id] }))
  const following = social.following[plant.id] ?? []
  const blocked = social.blocked[plant.id] ?? []
  const visiblePosts = posts.filter((post) => !blocked.includes(post.id) && (filter === 'Все' || (filter === 'Друзья' ? following.includes(post.id) : favorites.includes(post.id))))
  const selectedPost = posts.find((post) => post.id === activePost)!
  const selectedBlocked = blocked.includes(activePost)

  useEffect(() => {
    if ((!active || selectedBlocked) && dialogRef.current?.open) dialogRef.current.close()
  }, [active, selectedBlocked])

  function openComments(id: PostId) {
    setActivePost(id)
    setDraft('')
    setCommentError('')
    dialogRef.current?.showModal()
  }

  function addComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    const result = addGreenhouseFeedComment(plant.id, activePost, text, plant)
    if (result === 'saved') { setDraft(''); setCommentError('') }
    else setCommentError(result === 'limit' ? 'В этой публикации уже 50 комментариев.' : 'Комментарий не сохранён. Проверьте доступность публикации и попробуйте снова.')
  }

  function follow(id: PostId) {
    const result = setGreenhouseFollowing(plant.id, id, !following.includes(id))
    setError(result === 'saved' ? '' : 'Не удалось сохранить подписку. Попробуйте снова.')
  }

  return (
    <div className="gh-feed">
      <h1 className="gh-page-heading">Лента</h1>
      <div className="gh-feed-social-links"><Link to="/greenhouse/friends" state={{ plantId: plant.id }}><UsersRound size={20} />Растения друзей</Link><Link to="/greenhouse/messages" state={{ plantId: plant.id }}><Mail size={20} />Сообщения</Link></div>
      <SocialIdentity plant={plant} plants={plants} />
      <p className="gh-feed-demo">Демо сада · публикации-примеры и локальные комментарии</p>
      <div className="gh-segments" role="group" aria-label="Фильтр ленты">
        {(['Все', 'Друзья', 'Избранное'] as FeedFilter[]).map((item) => (
          <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
        ))}
      </div>
      {storageError && <p role="status">{storageError}</p>}
      {error && <p className="gh-feed-error" role="alert">{error}</p>}
      <div className="gh-feed-list">
        {visiblePosts.map((post) => (
          <article className="gh-feed-card" key={post.id}>
            <div className="gh-feed-author">
              <Link className="gh-feed-peer" to={`/greenhouse/friend/${post.id}`} state={{ plantId: plant.id }} aria-label={`Профиль друга: ${post.name}`}><span className="gh-feed-avatar"><img src={`/greenhouse/${post.id}.png`} alt="" /></span><span><strong>{post.name} <span aria-hidden="true">{post.id === 'bella' ? '🌸' : post.id === 'spike' ? '🌵' : '🌿'}</span></strong><small>История из демо-сада</small></span></Link>
              {plant.id !== post.id && <button className="gh-feed-follow" type="button" aria-label={`${following.includes(post.id) ? 'Отписаться' : 'Подписаться'}: ${post.name}`} aria-pressed={following.includes(post.id)} onClick={() => follow(post.id)}>{following.includes(post.id) ? 'Вы подписаны' : '+ Подписаться'}</button>}
            </div>
            <p className="gh-feed-copy">{post.text}</p>
            <div className={`gh-feed-picture gh-feed-picture-${post.id}`} style={post.id !== 'bella' ? plantEnvironment(post.id) : undefined}>
              {post.id === 'bella' ? <img src="/greenhouse/bella-post.png" alt="Белла на новой полке" loading="lazy" /> : <img src={`/greenhouse/${post.id}.png`} alt={post.id === 'monti' ? 'Монти исследует комнату' : 'Спайк в солнечной мастерской'} loading="lazy" />}
            </div>
            <div className="gh-feed-actions">
              <button type="button" aria-label={`${liked.includes(post.id) ? 'Убрать отметку нравится' : 'Нравится'}: ${post.name}`} aria-pressed={liked.includes(post.id)} onClick={() => toggle(post.id, 'liked')}><Heart size={21} fill={liked.includes(post.id) ? 'currentColor' : '#ef6463'} /> <span>{post.likes + Number(liked.includes(post.id))}</span></button>
              <button type="button" aria-label={`Комментарии: ${post.name}`} onClick={() => openComments(post.id)}><MessageCircle size={21} /> <span>{post.comments + comments[post.id].length}</span></button>
              <button className="gh-feed-favorite" type="button" aria-label={`${favorites.includes(post.id) ? 'Убрать из избранного' : 'В избранное'}: ${post.name}`} aria-pressed={favorites.includes(post.id)} onClick={() => toggle(post.id, 'favorites')}><Heart size={20} fill={favorites.includes(post.id) ? 'currentColor' : 'none'} /></button>
            </div>
          </article>
        ))}
        {visiblePosts.length === 0 && <div className="gh-feed-empty"><Heart size={28} /><strong>Здесь пока пусто</strong><span>{filter === 'Друзья' ? 'Подпишитесь на растения, чтобы собрать ленту их историй.' : filter === 'Избранное' ? 'Добавьте понравившиеся публикации в избранное.' : 'Публикации заблокированных растений скрыты.'}</span><Link to="/greenhouse/friends" state={{ plantId: plant.id }}>Найти растения</Link></div>}
      </div>
      <dialog className="gh-feed-dialog" ref={dialogRef} aria-labelledby="gh-feed-comments-title">
        <div className="gh-feed-dialog-head"><h2 id="gh-feed-comments-title">Комментарии · {selectedPost.name}</h2><button type="button" aria-label="Закрыть комментарии" onClick={() => dialogRef.current?.close()}><X size={21} /></button></div>
        <small>От имени: {plant.name} · комментарии сохраняются только здесь</small>
        {commentError && <p className="gh-feed-error" role="alert">{commentError}</p>}
        {storageError && <p role="status">{storageError}</p>}
        {comments[activePost].length >= greenhouseLimits.commentsPerPost && <p role="status">Достигнут лимит: 50 локальных комментариев к публикации.</p>}
        <div className="gh-feed-comments" aria-live="polite">
          {comments[activePost].length === 0 ? <p>Пока нет новых комментариев. Напишите первый!</p> : comments[activePost].map((comment, index) => <p key={`${index}-${comment.text}`}><strong>{comment.author}</strong><br />{comment.text}</p>)}
        </div>
        <form className="gh-feed-comment-form" onSubmit={addComment}><label htmlFor="gh-feed-comment">Ваш комментарий</label><textarea id="gh-feed-comment" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={300} rows={3} placeholder="Напишите что-нибудь доброе…" /><button type="submit" disabled={!draft.trim() || comments[activePost].length >= greenhouseLimits.commentsPerPost}>Отправить</button></form>
      </dialog>
    </div>
  )
}
