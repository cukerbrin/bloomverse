import type { SupabaseClient } from '@supabase/supabase-js';
import { Camera, ImagePlus, LockKeyhole } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GREENHOUSE_PHOTO_INPUT_ACCEPT, processGreenhousePhoto } from '../greenhouse/greenhousePhotoProcessing';
import type { Plant } from './api';
import type { OnlineCopy, OnlineLanguage } from './copy';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { Problem, RefreshButton, ScreenHeading } from './parts';
import { addOnlinePhoto, deleteOnlinePhoto, editOnlinePhoto, getOnlinePhotoBlob, listOnlinePhotos, OnlinePhotoError, type OnlinePhoto } from './PhotoApi';
import { useRoomFeedback } from '../monstera/roomFeedback';
import './photos.css';

const strings = {
  en: {
    title: 'Photo history', intro: 'Keep dated photos of your plant and compare how it has changed.', missing: 'Add a plant to start a photo history.',
    processing: 'Preparing and saving your private photo…', savedPrivate: 'Saved privately. Open your garden to see your plant’s reaction.', retry: 'Your selection is still here. Check the file or try saving again.',
    titleAdd: 'Add a photo', date: 'Photo date', caption: 'Caption (optional)', file: 'Choose a photo', submit: 'Save photo',
    types: 'JPEG, PNG or WebP. New photos start private.', loading: 'Loading photos…', empty: 'No photos yet.', error: 'Could not complete the photo action.',
    invalid: 'Choose a readable JPEG, PNG or WebP image up to 12 MB.', limit: 'The photo limit was reached. Try again later or remove a photo if the album is full.',
    compare: 'Compare', selection: 'Select two photos to compare.', comparison: 'Photo comparison', photo: 'Plant photo', imageError: 'Photo unavailable', retryImage: 'Retry photo',
    edit: 'Edit photo', saveEdit: 'Save changes', delete: 'Delete photo', confirmDelete: 'Permanently delete this photo from its history?',
    private: 'Private', pending: 'Awaiting review', approved: 'Approved for sharing', request: 'Request photo review', withdraw: 'Make photo private',
    confirmShare: 'Submit this photo for review? Once approved, invited members can see it while this plant is public.',
  },
  ru: {
    title: 'Фотоистория', intro: 'Сохраняйте снимки растения с датами и сравнивайте изменения.', missing: 'Добавьте растение, чтобы начать фотоисторию.',
    processing: 'Обрабатываем и сохраняем приватное фото…', savedPrivate: 'Фото сохранено. Оно видно только вам. Загляните в сад за реакцией растения.', retry: 'Выбранный файл остался в форме. Проверьте его или повторите сохранение.',
    titleAdd: 'Добавить фото', date: 'Дата снимка', caption: 'Подпись (необязательно)', file: 'Выбрать фото', submit: 'Сохранить фото',
    types: 'JPEG, PNG или WebP. Новые фото видны только вам.', loading: 'Загружаем фотографии…', empty: 'Снимков пока нет.', error: 'Не удалось выполнить действие с фотографией.',
    invalid: 'Выберите читаемое изображение JPEG, PNG или WebP до 12 МБ.', limit: 'Достигнут лимит фотографий. Попробуйте позже или удалите снимок, если альбом заполнен.',
    compare: 'Сравнить', selection: 'Выберите два снимка для сравнения.', comparison: 'Сравнение снимков', photo: 'Фото растения', imageError: 'Снимок недоступен', retryImage: 'Загрузить ещё раз',
    edit: 'Редактировать фото', saveEdit: 'Сохранить изменения', delete: 'Удалить фото', confirmDelete: 'Удалить этот снимок из фотоистории?',
    private: 'Только вам', pending: 'На проверке', approved: 'Публикация одобрена', request: 'Отправить фото на проверку', withdraw: 'Закрыть доступ к фото',
    confirmShare: 'Отправить этот снимок на проверку? После одобрения его смогут увидеть приглашённые участники, пока профиль растения открыт.',
  },
};

type Text = typeof strings.en;
type Props = { client: SupabaseClient; language: OnlineLanguage; copy: OnlineCopy; activePlant?: Plant };

function today() {
  const local = new Date();
  return new Date(local.getTime() - local.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function captionDate(date: string, language: OnlineLanguage) {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

function photoFailure(error: unknown, text: Text) {
  if (error instanceof OnlinePhotoError && error.status === 429) return new Error(text.limit);
  if (error instanceof OnlinePhotoError && error.status === 422) return new Error(text.invalid);
  return new Error(text.error);
}

function PhotoImage({ client, photo, text, eager = false }: { client: SupabaseClient; photo: OnlinePhoto; text: Text; eager?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [image, setImage] = useState<string | false>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    let observer: IntersectionObserver | undefined;
    const load = () => {
      observer?.disconnect();
      void getOnlinePhotoBlob(client, photo.id, controller.signal).then(blob => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImage(url);
      }, () => { if (!controller.signal.aborted) setImage(false); });
    };
    if (eager || !ref.current || typeof IntersectionObserver !== 'function') load();
    else {
      observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) load(); });
      observer.observe(ref.current);
    }
    return () => {
      observer?.disconnect();
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt, client, eager, photo.id]);

  return <div ref={ref} className="bv-photo-image">
    {image ? <img src={image} alt={photo.caption || text.photo} /> : image === false ? <div className="bv-photo-retry">
      <span role="status">{text.imageError}</span>
      <button className="bv-text-button" type="button" onClick={() => { setImage(undefined); setAttempt(value => value + 1); }}>{text.retryImage}</button>
    </div> : <Camera aria-hidden="true" size={24} />}
  </div>;
}

function AddPhoto({ client, plantId, text, copy, saved }: { client: SupabaseClient; plantId: string; text: Text; copy: OnlineCopy; saved: () => void }) {
  const { publish } = useRoomFeedback();
  const [uploaded, setUploaded] = useState(false);
  const [date, setDate] = useState(today);
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File>();
  const input = useRef<HTMLInputElement>(null);
  const action = useOnlineAction();

  return <section className="bv-card bv-photo-form">
    <h2>{text.titleAdd}</h2>
    <p>{text.types}</p>
    <form className="bv-form" onSubmit={event => {
      event.preventDefault();
      if (!file) return;
      setUploaded(false);
      void action.run(async () => {
        const prepared = await processGreenhousePhoto(file);
        if (!prepared.ok) throw new Error(text.invalid);
        try {
          const photo = await addOnlinePhoto(client, { plantId, date, caption, inputBase64: prepared.image.jpeg.split(',')[1] });
          if (photo.id && photo.plantId === plantId) publish(plantId, 'photo', photo.id);
        } catch (error) { throw photoFailure(error, text); }
        setFile(undefined);
        setCaption('');
        if (input.current) input.current.value = '';
        setUploaded(true);
        saved();
      });
    }}>
      <label>{text.file}<input ref={input} type="file" accept={GREENHOUSE_PHOTO_INPUT_ACCEPT} required disabled={action.busy} onChange={event => { setUploaded(false); action.setError(null); setFile(event.target.files?.[0]); }} /></label>
      <div className="bv-form-grid"><label>{text.date}<input type="date" required min="1900-01-01" max="9999-12-31" value={date} onChange={event => setDate(event.target.value)} disabled={action.busy} /></label>
      <label>{text.caption}<input maxLength={100} value={caption} onChange={event => setCaption(event.target.value)} disabled={action.busy} /></label></div>
      {action.busy && <p role="status">{text.processing}</p>}
      {uploaded && !action.busy && <p role="status" className="bv-success">{text.savedPrivate} <Link to="/online/garden">{copy.toGarden}</Link></p>}
      {action.error !== null && <><Problem title={action.error || text.error} error="" /><p>{text.retry}</p></>}
      <button className="bv-button bv-primary bv-align-start" type="submit" disabled={action.busy || !file || !date}><ImagePlus size={17} aria-hidden="true" />{action.busy ? copy.saving : text.submit}</button>
    </form>
  </section>;
}

function DateAndCaption({ photo, language }: { photo: OnlinePhoto; language: OnlineLanguage }) {
  return <div className="bv-photo-label"><time dateTime={photo.date}>{captionDate(photo.date, language)}</time>{photo.caption && <p>{photo.caption}</p>}</div>;
}

function PhotoCard({ client, photo, text, copy, language, selected, full, compare, changed }: {
  client: SupabaseClient; photo: OnlinePhoto; text: Text; copy: OnlineCopy; language: OnlineLanguage;
  selected: boolean; full: boolean; compare: () => void; changed: () => void;
}) {
  const [edit, setEdit] = useState<{ date: string; caption: string }>();
  const action = useOnlineAction();
  const sharing = photo.publicReady ? text.approved : photo.shareRequested ? text.pending : text.private;

  async function change(operation: () => Promise<unknown>) {
    if (await action.run(async () => {
      try { await operation(); } catch (error) { throw photoFailure(error, text); }
    })) {
      setEdit(undefined);
      changed();
    }
  }

  return <article className="bv-card bv-photo-card">
    <PhotoImage client={client} photo={photo} text={text} />
    <DateAndCaption photo={photo} language={language} />
    <span className="bv-photo-visibility"><LockKeyhole size={14} aria-hidden="true" />{sharing}</span>
    <label className="bv-check"><input type="checkbox" checked={selected} disabled={full && !selected} onChange={compare} />{text.compare}</label>
    {edit ? <form className="bv-form" onSubmit={event => {
      event.preventDefault();
      void change(() => editOnlinePhoto(client, photo.id, edit));
    }}>
      <label>{text.date}<input type="date" required min="1900-01-01" max="9999-12-31" value={edit.date} onChange={event => setEdit({ ...edit, date: event.target.value })} /></label>
      <label>{text.caption}<input maxLength={100} value={edit.caption} onChange={event => setEdit({ ...edit, caption: event.target.value })} /></label>
      <div className="bv-row"><button className="bv-button bv-primary" type="submit" disabled={action.busy}>{text.saveEdit}</button><button className="bv-text-button" type="button" disabled={action.busy} onClick={() => { setEdit(undefined); action.setError(null); }}>{copy.cancel}</button></div>
    </form> : <div className="bv-row">
      <button className="bv-text-button" type="button" disabled={action.busy} onClick={() => { action.setError(null); setEdit({ date: photo.date, caption: photo.caption }); }}>{text.edit}</button>
      <button className="bv-text-button" type="button" disabled={action.busy} onClick={() => { if (window.confirm(text.confirmDelete)) void change(() => deleteOnlinePhoto(client, photo.id)); }}>{text.delete}</button>
      {photo.canShare && <button className="bv-text-button" type="button" disabled={action.busy} onClick={() => {
        if (photo.shareRequested || window.confirm(text.confirmShare)) void change(() => editOnlinePhoto(client, photo.id, { requestPublication: !photo.shareRequested }));
      }}>{photo.shareRequested ? text.withdraw : text.request}</button>}
    </div>}
    {action.error !== null && <Problem title={action.error || text.error} error="" />}
  </article>;
}

function Album({ client, activePlant, language, copy }: Props & { activePlant: Plant }) {
  const text = strings[language];
  const [selection, setSelection] = useState<string[]>([]);
  const load = useCallback(() => listOnlinePhotos(client, activePlant.id), [client, activePlant.id]);
  const album = useOnlineQuery(activePlant.id, load);
  const photos = album.data ?? [];
  const comparing = photos.filter(photo => selection.includes(photo.id)).reverse();

  return <div className="bv-stack">
    <ScreenHeading title={text.title} tools={<RefreshButton copy={copy} pending={album.pending} onClick={album.refresh} />}>{activePlant.name} · {text.intro}</ScreenHeading>
    <AddPhoto key={activePlant.id} client={client} plantId={activePlant.id} text={text} copy={copy} saved={album.refresh} />
    {album.pending && album.data === undefined && <p className="bv-well" role="status">{text.loading}</p>}
    {album.error !== undefined && <Problem title={text.error} error="" />}
    {album.data && !photos.length && <p className="bv-well">{text.empty}</p>}
    {photos.length > 1 && comparing.length < 2 && <p className="bv-well">{text.selection}</p>}
    {comparing.length === 2 && <section className="bv-card bv-photo-compare">
      <h2>{text.comparison}</h2>
      <div className="bv-photo-pair">{comparing.map(photo => <figure key={photo.id}><PhotoImage client={client} photo={photo} text={text} eager /><figcaption><DateAndCaption photo={photo} language={language} /></figcaption></figure>)}</div>
    </section>}
    {!!photos.length && <div className="bv-photo-grid">{photos.map(photo => <PhotoCard key={photo.id} client={client} photo={photo} text={text} copy={copy} language={language}
      selected={selection.includes(photo.id)} full={comparing.length === 2} changed={album.refresh}
      compare={() => setSelection(current => current.includes(photo.id) ? current.filter(id => id !== photo.id) : [...current.filter(id => photos.some(entry => entry.id === id)), photo.id])} />)}</div>}
  </div>;
}

export function PhotoHistory(props: Props) {
  if (props.activePlant) return <Album key={props.activePlant.id} {...props} activePlant={props.activePlant} />;
  const text = strings[props.language];
  return <div className="bv-stack"><ScreenHeading title={text.title}>{text.intro}</ScreenHeading><div className="bv-well"><p>{text.missing}</p><Link to="/online/garden">{props.copy.toGarden}</Link></div></div>;
}
