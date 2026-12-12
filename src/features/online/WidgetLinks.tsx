import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, MonitorSmartphone, RefreshCw, X } from 'lucide-react';
import catalog from '../../../widgets/shared/catalog.json';
import { readResult, type Plant } from './api';
import type { CommunityProps } from './contracts';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { Time } from './parts';
import './widgetLinks.css';

type Props = Pick<CommunityProps, 'client' | 'language'> & { plant: Plant };
const platforms = { android: 'Android', ios: 'iPhone', windows: 'Windows' };
type Platform = keyof typeof platforms;
type Issue = { id: string; expiresAt: string };
type Device = Issue & { plantId: string; platform: Platform; issuedAt: string; claimedAt: string | null };
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

const strings = {
  ru: {
    title: 'Виджет растения', close: 'Закрыть', silent: 'Фраза раз в час · можно отключить',
    hint: 'Откройте приложение виджета на своём устройстве и вставьте туда одноразовую ссылку. Не пересылайте её другим людям.',
    privacy: 'Доступ на 90 дней только к ID, образу и характеру. Фото, дневник и имя остаются в саду. После отзыва образ может быть виден до следующей проверки, до 7 дней.',
    create: 'Создать ссылку', copy: 'Скопировать ссылку', copied: 'Скопировано', expires: 'Осталось',
    devices: 'Устройства', active: 'Подключено', pending: 'Ждёт подключения', revoke: 'Отозвать',
    empty: 'Для этого растения пока нет подключений.', refresh: 'Обновить', loading: 'Проверяем подключения…',
    failed: 'Не удалось выполнить запрос. Обновите список и попробуйте ещё раз.',
    replace: 'Новая ссылка заменит ожидающую для этой платформы.', test: 'Локальный просмотр. Для подключения нужен сад с HTTPS.',
  },
  en: {
    title: 'Plant widget', close: 'Close', silent: 'Hourly lines · mute anytime',
    hint: 'Open the widget app on your device and paste the single-use link. Keep it private.',
    privacy: 'The widget gets the plant ID, avatar and personality for 90 days. Photos, journal and name stay in your garden. An offline copy of the avatar may remain visible for up to 7 days after revocation.',
    create: 'Create link', copy: 'Copy link', copied: 'Copied', expires: 'Time left',
    devices: 'My devices', active: 'Connected', pending: 'Waiting', revoke: 'Revoke',
    empty: 'No devices for this plant yet.', refresh: 'Refresh', loading: 'Checking devices…',
    failed: 'Request failed. Refresh the list and try again.',
    replace: 'This replaces the pending link for this platform.', test: 'Local preview. Linking requires an HTTPS garden.',
  },
};

export function WidgetLinks(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="bv-button bv-secondary bv-widget-open" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <MonitorSmartphone size={20} aria-hidden />{strings[props.language].title}
    </button>
    {open && <LinkDialog {...props} close={() => setOpen(false)} />}
  </>;
}

function LinkDialog({ client, language, plant, close }: Props & { close: () => void }) {
  const text = strings[language];
  const dialog = useRef<HTMLDialogElement>(null);
  const [platform, select] = useState<Platform>('android');
  const [issued, setIssued] = useState<(Issue & { url: string })>();
  const [copy, setCopy] = useState<'ready' | 'copied' | 'manual'>('ready');
  const [now, tick] = useState(Date.now);
  const action = useOnlineAction();
  const load = useCallback(() => readResult<Device[]>(client.rpc('bv_widget_list')), [client]);
  const { data, error, pending, refresh } = useOnlineQuery(plant.id, load);
  const devices = data?.filter(device => device.plantId === plant.id && Date.parse(device.expiresAt) > now);
  const waiting = devices?.some(device => !device.claimedAt);
  const remaining = issued ? Math.ceil((Date.parse(issued.expiresAt) - now) / 1000) : 0;
  const preview = catalog.characters.find(character => character.id === plant.avatar);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    if (!issued && !waiting) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      tick(time);
      if (issued && Date.parse(issued.expiresAt) <= time) setIssued(undefined);
    }, 1000);
    const poll = waiting ? window.setInterval(refresh, 10000) : undefined;
    return () => { clearInterval(timer); clearInterval(poll); };
  }, [issued, waiting, refresh]);
  const showLink = remaining > 0 && devices?.some(device => device.id === issued?.id && !device.claimedAt);

  function issue() {
    void action.run(async () => {
      const code = hex(crypto.getRandomValues(new Uint8Array(32)));
      const digest = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))));
      const result = await readResult<Issue>(client.rpc('bv_widget_issue', {
        p_plant: plant.id, p_platform: platform, p_digest: digest,
      }));
      setCopy('ready');
      tick(Date.now());
      setIssued({ ...result, url: 'https://' + location.host + '/online/garden#widget=' + code });
      refresh();
    });
  }

  function revoke(id: string) {
    void action.run(async () => {
      await readResult(client.rpc('bv_widget_revoke', { p_id: id }));
      if (issued?.id === id) setIssued(undefined);
      refresh();
    });
  }

  return <dialog ref={dialog} className="bv-dialog bv-widget-dialog" aria-labelledby="bv-widget-title"
    onCancel={event => { event.preventDefault(); if (!action.busy) close(); }}>
    <div className="bv-row bv-spread">
      <h2 id="bv-widget-title">{text.title}</h2>
      <button type="button" className="bv-icon-button" disabled={action.busy} onClick={close} aria-label={text.close}><X size={20}/></button>
    </div>
    <div className="bv-widget-preview" style={{ backgroundImage: 'url(/greenhouse/room-' + plant.avatar + '.png)' }}>
      <img src={'/greenhouse/' + plant.avatar + '.png'} alt="" />
      <div><strong>{preview?.name[language]}</strong><p>{preview?.lines[0][language]}</p></div>
    </div>
    <small>{text.silent}</small>
    <div className="bv-platforms">
      {(Object.keys(platforms) as Platform[]).map(key =>
        <button type="button" key={key} aria-pressed={platform === key} disabled={action.busy}
          onClick={() => { if (platform !== key) { select(key); setIssued(undefined); } }}>{platforms[key]}</button>)}
    </div>
    <p>{text.hint}</p>
    {location.protocol !== 'https:' && <small>{text.test}</small>}
    {issued && showLink ? <>
      <button type="button" className="bv-button bv-primary" onClick={async () => {
        try { await navigator.clipboard.writeText(issued.url); setCopy('copied'); }
        catch { setCopy('manual'); }
      }}>{copy === 'copied' ? <Check size={18}/> : <Copy size={18}/>}{copy === 'copied' ? text.copied : text.copy}</button>
      {copy === 'manual' && <input readOnly aria-label={text.copy} value={issued.url} onFocus={event => event.target.select()} />}
      <small>{text.expires} · {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</small>
    </> : <>
      {devices?.some(d => d.platform === platform && !d.claimedAt) && <small>{text.replace}</small>}
      <button type="button" className="bv-button bv-primary" disabled={action.busy || pending || !devices || !!error} onClick={issue}>{text.create}</button>
    </>}
    <small>{text.privacy}</small>
    <div className="bv-row bv-spread">
      <strong>{text.devices} · {plant.name}</strong>
      <button type="button" className="bv-icon-button" aria-label={text.refresh} disabled={pending || action.busy}
        onClick={() => { action.setError(null); refresh(); }}><RefreshCw size={18}/></button>
    </div>
    {(error || action.error) ? <p role="alert">{text.failed}</p> :
      !devices?.length && <small>{pending ? text.loading : text.empty}</small>}
    {devices?.map(device => <div key={device.id} className="bv-row bv-spread bv-device">
      <div>{platforms[device.platform]} · {device.claimedAt ? text.active : text.pending}
        <small><Time value={device.claimedAt ?? device.issuedAt} language={language}/></small></div>
      <button type="button" className="bv-button bv-secondary" disabled={action.busy} onClick={() => revoke(device.id)}>{text.revoke}</button>
    </div>)}
  </dialog>;
}
