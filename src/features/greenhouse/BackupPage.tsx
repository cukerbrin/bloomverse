import { useRef, useState, type ChangeEvent } from 'react'
import { Download, FileJson, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { MAX_GREENHOUSE_BACKUP_BYTES, summarizeGreenhouseBackup, type BackupError } from './greenhouseBackup'
import { exportGreenhouseBackup, prepareGreenhouseRestore, restoreGreenhouseBackup, useGreenhouseStorage } from './useGreenhouseStorage'
import './backup.css'

type Preview = Extract<ReturnType<typeof prepareGreenhouseRestore>, { ok: true }>['preview']
const errors: Record<BackupError, string> = {
  'too-large': 'Файл слишком большой. Выберите копию размером не более 9,1 МБ.',
  malformed: 'Не удалось прочитать JSON. Выберите файл резервной копии.',
  'wrong-format': 'Это не резервная копия BLOOMVERSE.',
  unsupported: 'Эта версия резервной копии пока не поддерживается.',
  'invalid-snapshot': 'Данные в копии повреждены или не поддерживаются.',
}

export function BackupPage() {
  const { status } = useGreenhouseStorage()
  const [candidate, setCandidate] = useState<{ preview: Preview; name: string } | null>(null)
  const [checked, setChecked] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const selection = useRef(0)

  function download() {
    const result = exportGreenhouseBackup()
    if (!result.ok) { setError(errors[result.error]); return }
    const url = URL.createObjectURL(new Blob([result.text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'bloomverse-backup.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setError('')
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    const request = ++selection.current
    setCandidate(null)
    setChecked(false)
    setError('')
    setSuccess(false)
    event.currentTarget.value = ''
    if (!file) return
    if (file.size > MAX_GREENHOUSE_BACKUP_BYTES) { setError(errors['too-large']); return }
    try {
      const text = await file.text()
      if (request !== selection.current) return
      const result = prepareGreenhouseRestore(text)
      if (!result.ok) { setError(errors[result.error]); return }
      setCandidate({ preview: result.preview, name: file.name })
    } catch {
      if (request === selection.current) setError('Не удалось прочитать файл. Попробуйте выбрать его снова.')
    }
  }

  function restore() {
    if (!candidate || !checked) return
    const result = restoreGreenhouseBackup(candidate.preview)
    if (result === 'restored') { setCandidate(null); setSuccess(true); setError(''); return }
    if (result === 'conflict') { setCandidate(null); setChecked(false); setError('Текущий сад изменился после просмотра. Выберите файл снова и проверьте копию перед восстановлением.'); return }
    setError(result === 'unavailable' ? 'Не удалось записать копию в браузер. Текущий сад не изменён.' : 'Не удалось восстановить эту копию. Текущий сад не изменён.')
  }

  const counts = candidate && summarizeGreenhouseBackup(candidate.preview.backup.snapshot)
  return <div className="gh-backup">
    <h1 className="gh-page-heading">Резервная копия</h1>
    <p className="gh-backup-intro">Сохраните свой сад в файл или восстановите его из копии.</p>
    <section className="gh-backup-card" aria-labelledby="gh-backup-save-title">
      <div className="gh-backup-card-heading"><span><Download size={24} /></span><div><small>ВАШ САД</small><h2 id="gh-backup-save-title">Сохранить копию</h2></div></div>
      <p>Файл содержит растения, заметки, фото, подписки, комментарии и сообщения. Текст в файле не зашифрован; храните его в безопасном месте.</p>
      {status !== 'ready' && status !== 'saved' && <p className="gh-backup-warning">В копию войдёт только сад из открытой сессии. Недоступные или повреждённые данные браузера в неё не включены.</p>}
      <button type="button" className="gh-backup-button" onClick={download}>Скачать копию</button>
    </section>
    <section className="gh-backup-card" aria-labelledby="gh-backup-restore-title">
      <div className="gh-backup-card-heading"><span><FileJson size={24} /></span><div><small>ИЗ ФАЙЛА</small><h2 id="gh-backup-restore-title">Восстановить сад</h2></div></div>
      <p>Файл обрабатывается только на этом устройстве и никуда не отправляется.</p>
      <label className="gh-backup-file">Выбрать файл копии<input type="file" accept=".json,application/json" onChange={chooseFile} /></label>
      <p>Файл JSON, до 9,1 МБ.</p>
      {error && <p className="gh-backup-error" role="alert">{error}</p>}
      {candidate && counts && <div className="gh-backup-preview">
        <h3>Проверьте копию</h3>
        <p className="gh-backup-filename">Файл: {candidate.name}</p>
        <p>Дата копии: {new Date(candidate.preview.backup.exportedAt).toLocaleString('ru-RU')}</p>
        <dl><div><dt>Растений</dt><dd>{counts.plants}</dd></div><div><dt>Заметок</dt><dd>{counts.notes}</dd></div><div><dt>Комментариев</dt><dd>{counts.comments}</dd></div><div><dt>Фото</dt><dd>{counts.photos}</dd></div><div><dt>Подписок</dt><dd>{counts.subscriptions}</dd></div><div><dt>Сообщений</dt><dd>{counts.messages}</dd></div></dl>
        <p className="gh-backup-warning">Восстановление заменит текущий сад данными из копии, без объединения. При необходимости сначала скачайте копию текущего сада.</p>
        <label className="gh-backup-confirm"><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.currentTarget.checked)} /> <span>Заменить текущий сад данными из копии</span></label>
        <button type="button" className="gh-backup-button" disabled={!checked} onClick={restore}>Восстановить сад</button>
      </div>}
      {success && <div className="gh-backup-success" role="status"><ShieldCheck size={26} /><strong>Сад восстановлен</strong><Link to="/greenhouse/garden">Перейти в сад</Link></div>}
    </section>
  </div>
}
