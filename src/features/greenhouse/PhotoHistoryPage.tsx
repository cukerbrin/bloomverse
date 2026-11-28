import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { type GreenhousePlant } from './greenhousePlants'
import { photoLimits, prepareGreenhousePhoto, type GreenhousePhoto, type PhotoDraft } from './greenhousePhotos'
import { saveGreenhousePhoto, useGreenhouseStorage } from './useGreenhouseStorage'
import './photo-history.css'

function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const photoErrors = { 'too-large': 'Файл слишком большой.', 'wrong-format': 'Выберите изображение JPEG, PNG или WebP.', 'decode-failed': 'Не удалось прочитать изображение.', 'invalid-date': 'Проверьте дату снимка.', 'invalid-caption': 'Проверьте подпись.', 'compression-failed': 'Не удалось подготовить изображение для сохранения.' } as const
const saveErrors = { limit: 'Достигнут предел: 12 фотографий в саду.', invalid: 'Проверьте дату и подпись фотографии.', unavailable: 'Браузер не сохранил фотографию. Черновик остался на экране.', conflict: 'Сад изменился в другой вкладке. Проверьте данные и попробуйте снова.', 'missing-plant': 'Растение больше не найдено в саду.' } as const

export function PhotoHistoryPage({ plant }: { plant: GreenhousePlant }) {
  const { data } = useGreenhouseStorage()
  const photos = data.photos[plant.id] ?? []
  const total = Object.values(data.photos).reduce((sum, entries) => sum + (entries?.length ?? 0), 0)
  const [formOpen, setFormOpen] = useState(photos.length === 0)
  const [date, setDate] = useState(localToday)
  const [caption, setCaption] = useState('')
  const [draft, setDraft] = useState<PhotoDraft | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [viewed, setViewed] = useState<GreenhousePhoto | null>(null)
  const sequence = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const ordered = [...photos].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id, undefined, { numeric: true }))
  const compared = ordered.filter((photo) => selected.includes(photo.id))

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    const request = ++sequence.current
    event.currentTarget.value = ''
    setDraft(null); setError(''); setBusy(false)
    if (!file) return
    if (file.size > photoLimits.inputBytes) { setError(photoErrors['too-large']); return }
    setBusy(true)
    try {
      const result = await prepareGreenhousePhoto(file, date, caption.trim())
      if (request !== sequence.current) return
      if (result.ok) setDraft(result.photo)
      else setError(photoErrors[result.error])
    } catch { if (request === sequence.current) setError('Не удалось подготовить изображение.') }
    finally { if (request === sequence.current) setBusy(false) }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !date) return
    const result = saveGreenhousePhoto(plant.id, { ...draft, date, caption: caption.trim() })
    if (result === 'saved') { setDraft(null); setCaption(''); setError(''); setFormOpen(false) }
    else setError(saveErrors[result])
  }
  function show(photo: GreenhousePhoto) { setViewed(photo); dialog.current?.showModal() }
  function toggle(id: string) { setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length < 2 ? [...current, id] : current) }

  return <div className="gh-photo">
    <h1 className="gh-page-heading">Фотоистория</h1>
    <p className="gh-photo-intro">{plant.name} · ваши снимки хранятся только в этом браузере.</p>
    <section className="gh-photo-card" aria-labelledby="gh-photo-add-title">
      <h2 id="gh-photo-add-title"><ImagePlus size={23} /> Добавить фотографию</h2>
      <p>Изображение подготавливается на устройстве. Фото в саду: {total} / {photoLimits.total}. Фото входят в резервную копию.</p>
      <p>JPEG, PNG или WebP до 12 МБ. Сохраняется уменьшенная копия до 1280 пикселей; оригинал остаётся у вас.</p>
      <button className="gh-photo-toggle" type="button" aria-expanded={formOpen} aria-controls="gh-photo-add-form" onClick={() => setFormOpen((open) => !open)}>Добавить фото</button>
      <form id="gh-photo-add-form" className="gh-photo-form" onSubmit={save} hidden={!formOpen}>
        <label className="gh-photo-file">Выбрать фото<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={choose} disabled={total >= photoLimits.total} /></label>
        {busy && <p role="status">Подготавливаем фото…</p>}
        <label>Дата снимка<input type="date" required value={date} onChange={(event) => setDate(event.currentTarget.value)} /></label>
        <label>Подпись (необязательно)<input value={caption} maxLength={photoLimits.captionLength} onChange={(event) => setCaption(event.currentTarget.value)} /></label>
        {draft && <div className="gh-photo-draft"><strong>Предварительный просмотр</strong><small>После обработки: {Math.ceil((draft.jpeg.split(',')[1].length * 3 / 4 - (draft.jpeg.endsWith('==') ? 2 : draft.jpeg.endsWith('=') ? 1 : 0)) / 1000)} КБ (максимум 120 КБ)</small><img src={draft.jpeg} alt="Предварительный просмотр фотографии" /></div>}
        {error && <p className="gh-photo-error" role="alert">{error}</p>}
        {total >= photoLimits.total && <p role="status">Достигнут предел фотографий для сада.</p>}
        <button className="gh-photo-button" type="submit" disabled={!draft || busy || !date || total >= photoLimits.total}>Сохранить фото</button>
      </form>
    </section>
    <section className="gh-photo-card" aria-labelledby="gh-photo-history-title">
      <h2 id="gh-photo-history-title">История снимков</h2>
      {photos.length === 0 ? <p>Здесь пока нет фотографий. Добавьте первый снимок.</p> : <><p>{photos.length === 1 ? 'Добавьте ещё один снимок, чтобы сравнить два момента.' : 'Выберите два снимка для сравнения.'}</p><div className="gh-photo-grid">{ordered.map((photo) => <article className="gh-photo-item" key={photo.id}><button type="button" className="gh-photo-open" onClick={() => show(photo)} aria-label={`Открыть фото от ${photo.date}`}><img src={photo.jpeg} alt="" /><span>{photo.date}</span></button><label><input type="checkbox" checked={selected.includes(photo.id)} disabled={!selected.includes(photo.id) && selected.length >= 2} onChange={() => toggle(photo.id)} /> Сравнить</label></article>)}</div></>}
    </section>
    {compared.length === 2 && <section className="gh-photo-card" aria-labelledby="gh-photo-compare-title"><h2 id="gh-photo-compare-title">Было — стало</h2><p>Сравнение снимков вручную, без автоматической оценки роста.</p><div className="gh-photo-comparison">{compared.map((photo, index) => <div key={photo.id}><strong>{index === 0 ? 'Было' : 'Стало'}</strong><img src={photo.jpeg} alt={`${index === 0 ? 'Было' : 'Стало'}: фото от ${photo.date}`} /><time dateTime={photo.date}>{photo.date}</time>{photo.caption && <p>{photo.caption}</p>}</div>)}</div></section>}
    <Link className="gh-photo-back" to={`/greenhouse/profile/${plant.id}`}>Вернуться в профиль</Link>
    <dialog ref={dialog} className="gh-photo-dialog" aria-labelledby="gh-photo-view-title"><div className="gh-photo-dialog-head"><h2 id="gh-photo-view-title">Фото от {viewed?.date}</h2><button type="button" aria-label="Закрыть фото" onClick={() => dialog.current?.close()}><X size={22} /></button></div>{viewed && <><img src={viewed.jpeg} alt={`Фото растения ${plant.name} от ${viewed.date}`} />{viewed.caption && <p>{viewed.caption}</p>}</>}</dialog>
  </div>
}
