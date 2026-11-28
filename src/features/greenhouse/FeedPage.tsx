import { useEffect, useRef, useState } from 'react'
import { Heart, MessageCircle, X } from 'lucide-react'
import { plantEnvironment } from './greenhousePlants'
import { greenhouseLimits, type FeedPostId, type FeedState } from './greenhouseStorage'
import './feed.css'

type FeedFilter = 'Все' | 'Друзья' | 'Избранное'
type PostId = FeedPostId

const posts: { id: PostId; name: string; time: string; text: string; likes: number; comments: number; friend: boolean }[] = [
  { id: 'bella', name: 'Белла', time: '2 ч назад', text: 'Новая полка, новый образ! 💅\nКак вам мой стиль?', likes: 142, comments: 28, friend: true },
  { id: 'monti', name: 'Монти', time: '5 ч назад', text: 'Сегодня исследую новые 🌿\nджунгли в гостиной! 🌿', likes: 96, comments: 14, friend: false },
]

export function GreenhouseFeed({ author, active, feed, storageError, update }: { author: string; active: boolean; feed: FeedState; storageError?: string; update: (change: (current: FeedState) => FeedState) => void }) {
  const [filter, setFilter] = useState<FeedFilter>('Все')
  const [activePost, setActivePost] = useState<PostId>('bella')
  const [draft, setDraft] = useState('')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { liked, favorites, comments } = feed
  const toggle = (id: PostId, field: 'liked' | 'favorites') => update((current) => ({ ...current, [field]: current[field].includes(id) ? current[field].filter((value) => value !== id) : [...current[field], id] }))
  const visiblePosts = posts.filter((post) => filter === 'Все' || (filter === 'Друзья' ? post.friend : favorites.includes(post.id)))
  const selectedPost = posts.find((post) => post.id === activePost)!

  useEffect(() => {
    if (!active && dialogRef.current?.open) dialogRef.current.close()
  }, [active])

  function openComments(id: PostId) {
    setActivePost(id)
    setDraft('')
    dialogRef.current?.showModal()
  }

  function addComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || !author.trim() || author.trim().length > 28) return
    let added = false
    update((current) => {
      if (current.comments[activePost].length >= greenhouseLimits.commentsPerPost) return current
      added = true
      return { ...current, comments: { ...current.comments, [activePost]: [...current.comments[activePost], { author: author.trim(), text }] } }
    })
    if (added) setDraft('')
  }

  return (
    <div className="gh-feed">
      <h1 className="gh-page-heading">Лента</h1>
      <div className="gh-segments" role="group" aria-label="Фильтр ленты">
        {(['Все', 'Друзья', 'Избранное'] as FeedFilter[]).map((item) => (
          <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
        ))}
      </div>
      {storageError && <p role="status">{storageError}</p>}
      <div className="gh-feed-list">
        {visiblePosts.map((post) => (
          <article className="gh-feed-card" key={post.id}>
            <div className="gh-feed-author">
              <div className="gh-feed-avatar"><img src={`/greenhouse/${post.id}.png`} alt="" /></div>
              <div><strong>{post.name} <span aria-hidden="true">{post.id === 'bella' ? '🌸' : '🌿'}</span></strong><small>{post.time}</small></div>
            </div>
            <p className="gh-feed-copy">{post.text}</p>
            <div className={`gh-feed-picture gh-feed-picture-${post.id}`} style={post.id === 'monti' ? plantEnvironment(post.id) : undefined}>
              {post.id === 'bella' ? <img src="/greenhouse/bella-post.png" alt="Белла на новой полке" /> : <img src="/greenhouse/monti.png" alt="Монти исследует комнату" />}
            </div>
            <div className="gh-feed-actions">
              <button type="button" aria-label={`${liked.includes(post.id) ? 'Убрать отметку нравится' : 'Нравится'}: ${post.name}`} aria-pressed={liked.includes(post.id)} onClick={() => toggle(post.id, 'liked')}><Heart size={21} fill={liked.includes(post.id) ? 'currentColor' : '#ef6463'} /> <span>{post.likes + Number(liked.includes(post.id))}</span></button>
              <button type="button" aria-label={`Комментарии: ${post.name}`} onClick={() => openComments(post.id)}><MessageCircle size={21} /> <span>{post.comments + comments[post.id].length}</span></button>
              <button className="gh-feed-favorite" type="button" aria-label={`${favorites.includes(post.id) ? 'Убрать из избранного' : 'В избранное'}: ${post.name}`} aria-pressed={favorites.includes(post.id)} onClick={() => toggle(post.id, 'favorites')}><Heart size={20} fill={favorites.includes(post.id) ? 'currentColor' : 'none'} /></button>
            </div>
          </article>
        ))}
        {visiblePosts.length === 0 && <div className="gh-feed-empty"><Heart size={28} /><strong>Здесь пока пусто</strong><span>Добавьте понравившиеся публикации в избранное.</span></div>}
      </div>
      <dialog className="gh-feed-dialog" ref={dialogRef} aria-labelledby="gh-feed-comments-title">
        <div className="gh-feed-dialog-head"><h2 id="gh-feed-comments-title">Комментарии · {selectedPost.name}</h2><button type="button" aria-label="Закрыть комментарии" onClick={() => dialogRef.current?.close()}><X size={21} /></button></div>
        <small>Локальная демонстрация</small>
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
