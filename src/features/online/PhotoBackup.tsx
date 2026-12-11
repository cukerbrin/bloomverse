import type { SupabaseClient } from '@supabase/supabase-js';
import { Download, FileJson } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { MAX_GREENHOUSE_BACKUP_BYTES, parseGreenhouseBackup } from '../greenhouse/greenhouseBackup';
import { greenhousePlants } from '../greenhouse/greenhousePlants';
import type { Plant } from './api';
import type { OnlineLanguage } from './copy';
import { useOnlineAction } from './hooks';
import { Problem } from './parts';
import { exportOnlineAlbum, OnlinePhotoError, restoreOnlineAlbum, type OnlineAlbum } from './PhotoApi';
import './photos.css';

const strings = {
  en: {
    title: 'Photo and diary backup', plant: 'Online plant', source: 'Plant in the local backup',
    intro: 'Download the selected plant’s photos and diary notes, or merge them from a backup into this plant.',
    privacy: 'The JSON file contains private photos and notes in plain text. Keep it somewhere private.', noPlant: 'Add a plant to use photo and diary backups.',
    download: 'Download album backup', file: 'Choose a backup file', restore: 'Restore photos and notes', waiting: 'Reading backup…', saving: 'Saving…',
    confirm: 'Merge the selected photos and diary notes into this plant.',
    fileError: 'This file does not contain a supported photo and diary backup.', restoreError: 'Could not restore the album. Review the backup and try again.',
    limit: 'The backup exceeds the current album limit.',
    exportError: 'Could not download the album backup.', photos: 'Photos', notes: 'Diary notes', added: 'Added', noChange: 'These photos and notes were already present.',
  },
  ru: {
    title: 'Копия фото и дневника', plant: 'Растение в онлайн-саду', source: 'Растение в локальной копии',
    intro: 'Скачайте фото и записи выбранного растения или добавьте их из резервной копии.',
    privacy: 'Файл JSON содержит личные фото и записи в открытом виде. Храните его в защищённом месте.', noPlant: 'Добавьте растение, чтобы создать или восстановить копию фото и дневника.',
    download: 'Скачать копию альбома', file: 'Выбрать файл копии', restore: 'Восстановить фото и записи', waiting: 'Читаем копию…', saving: 'Сохраняем…',
    confirm: 'Добавить выбранные фото и записи дневника к этому растению.',
    fileError: 'В этом файле нет поддерживаемой копии фото и дневника.', restoreError: 'Не удалось восстановить альбом. Проверьте копию и попробуйте снова.',
    limit: 'Копия превышает текущий лимит альбома.',
    exportError: 'Не удалось скачать копию альбома.', photos: 'Фото', notes: 'Записи дневника', added: 'Добавлено', noChange: 'Эти фото и записи уже есть в саду.',
  },
};

type Source = { id: string; name: string; album: OnlineAlbum };
type Candidate = { name: string; sources: Source[]; local: boolean };
type Props = { client: SupabaseClient; language: OnlineLanguage; ownPlants: readonly Plant[]; activePlant?: Plant; onRestored: () => void };

function albumFile(contents: string, name: string): Candidate | null {
  const parsed: unknown = JSON.parse(contents);
  if (parsed && typeof parsed === 'object' && 'format' in parsed && parsed.format === 'bloomverse.online.album') {
    if (!('version' in parsed) || parsed.version !== 1 || !('exportedAt' in parsed) || typeof parsed.exportedAt !== 'string'
      || !('photos' in parsed) || !Array.isArray(parsed.photos) || !('notes' in parsed) || !Array.isArray(parsed.notes)
      || parsed.photos.length > 30 || parsed.notes.length > 1000 || !(parsed.photos.length || parsed.notes.length)) return null;
    return { name, local: false, sources: [{ id: 'online', name, album: { format: 'bloomverse.online.album', version: 1, exportedAt: parsed.exportedAt, photos: parsed.photos, notes: parsed.notes } }] };
  }
  const local = parseGreenhouseBackup(contents);
  if (!local.ok) return null;
  const { snapshot, exportedAt } = local.backup;
  const sources = [...greenhousePlants, ...snapshot.addedPlants].flatMap(plant => {
    const photos = (snapshot.photos[plant.id] ?? []).map(photo => ({ date: photo.date, caption: photo.caption, inputBase64: photo.jpeg.split(',')[1] }));
    const notes = (snapshot.growthNotes[plant.id] ?? []).map(note => ({ kind: note.kind, text: note.text, createdAt: note.createdAt }));
    if (!(photos.length || notes.length)) return [];
    const album: OnlineAlbum = { format: 'bloomverse.online.album', version: 1, exportedAt, photos, notes };
    return [{ id: plant.id, name: plant.name, album }];
  });
  return sources.length ? { name, local: true, sources } : null;
}

function saveFile(album: OnlineAlbum) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(album, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bloomverse-album.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PhotoBackup({ client, language, ownPlants, activePlant, onRestored }: Props) {
  const text = strings[language];
  const titleId = useId();
  const plantPicker = useId();
  const sourcePicker = useId();
  const [target, setTarget] = useState('');
  const [source, setSource] = useState('');
  const [candidate, setCandidate] = useState<Candidate>();
  const [checked, setChecked] = useState(false);
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState(false);
  const [success, setSuccess] = useState<{ photosAdded: number; notesAdded: number }>();
  const selection = useRef(0);
  const action = useOnlineAction();
  const plant = ownPlants.find(item => item.id === target) ?? activePlant ?? ownPlants[0];
  const selected = candidate?.sources.find(item => item.id === source) ?? candidate?.sources[0];

  async function selectFile(file?: File) {
    const request = ++selection.current;
    setCandidate(undefined);
    setChecked(false);
    setSuccess(undefined);
    setFileError(false);
    setSource('');
    setReading(false);
    action.setError(null);
    if (!file) return;
    if (file.size > MAX_GREENHOUSE_BACKUP_BYTES) { setFileError(true); return; }
    setReading(true);
    try {
      const parsed = albumFile(await file.text(), file.name);
      if (request !== selection.current) return;
      if (parsed) setCandidate(parsed);
      else setFileError(true);
    } catch { if (request === selection.current) setFileError(true); }
    finally { if (request === selection.current) setReading(false); }
  }

  function exportAlbum() {
    if (!plant) return;
    void action.run(async () => {
      try { saveFile(await exportOnlineAlbum(client, plant.id)); }
      catch (error) { throw new Error(text.exportError, { cause: error }); }
    });
  }

  function restore() {
    if (!selected || !plant || !checked) return;
    void action.run(async () => {
      try { setSuccess(await restoreOnlineAlbum(client, plant.id, selected.album)); }
      catch (error) { throw new Error(error instanceof OnlinePhotoError && [413, 429].includes(error.status) ? text.limit : text.restoreError, { cause: error }); }
      setChecked(false);
      onRestored();
    });
  }

  return <section className="bv-card bv-photo-backup" aria-labelledby={titleId}>
    <h2 id={titleId}><FileJson size={21} aria-hidden="true" />{text.title}</h2>
    <p>{text.intro}</p>
    <p className="bv-field-hint">{text.privacy}</p>
    {plant ? <div className="bv-form">
      <div className="bv-field"><label htmlFor={plantPicker}>{text.plant}</label><select id={plantPicker} value={plant.id} disabled={action.busy} onChange={event => { setTarget(event.target.value); setChecked(false); setSuccess(undefined); }}>
        {ownPlants.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></div>
      <button className="bv-button bv-secondary bv-align-start" type="button" disabled={action.busy} onClick={exportAlbum}><Download size={17} aria-hidden="true" />{text.download}</button>
      <label>{text.file}<input type="file" accept=".json,application/json" disabled={action.busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        void selectFile(file);
      }} /></label>
      {reading && <p role="status">{text.waiting}</p>}
      {fileError && <Problem title={text.fileError} error="" />}
      {candidate && selected && <div className="bv-photo-backup-preview">
        <p className="bv-photo-filename">{candidate.name}</p>
        {candidate.local && <div className="bv-photo-backup-source"><label htmlFor={sourcePicker}>{text.source}</label><select id={sourcePicker} value={selected.id} disabled={action.busy} onChange={event => {
          setSource(event.target.value); setChecked(false); setSuccess(undefined);
        }}>{candidate.sources.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>}
        <p>{text.photos}: {selected.album.photos.length} · {text.notes}: {selected.album.notes.length}</p>
        <label className="bv-check"><input type="checkbox" checked={checked} disabled={action.busy} onChange={event => setChecked(event.target.checked)} />{text.confirm}</label>
        <button className="bv-button bv-primary bv-align-start" type="button" disabled={!checked || action.busy} onClick={restore}>{action.busy ? text.saving : text.restore}</button>
      </div>}
      {action.error !== null && <Problem title={action.error || text.restoreError} error="" />}
      {success && <p className="bv-success" role="status">{success.photosAdded || success.notesAdded ? `${text.added} — ${text.photos}: ${success.photosAdded} · ${text.notes}: ${success.notesAdded}` : text.noChange}</p>}
    </div> : <p className="bv-well">{text.noPlant}</p>}
  </section>;
}
