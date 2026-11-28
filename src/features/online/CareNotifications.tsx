import { Bell } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CarePushError, disableCarePush, enableCarePush, getCarePushSupport, loadCarePush, testCarePush,
  updateCarePushPreferences, type CarePushPreferences, type CarePushState,
} from '../../lib/carePush';
import type { CommunityProps } from './contracts';
import { useOnlineQuery } from './hooks';
import './care-notifications.css';

const messages = {
  en: {
    title: 'Notifications',
    intro: 'While the garden server is running, notifications are sent between 9 a.m. and 9 p.m. local time to your most recently enabled eligible device.',
    install: 'In Safari, tap Share and Add to Home Screen. Open Bloomverse from your Home Screen, then return to these settings.',
    unsupported: 'This browser does not support notifications for Bloomverse.',
    denied: 'Notifications are blocked. You can allow them in this browser’s site settings.',
    checking: 'Checking this browser…',
    unavailable: 'Could not connect to the reminder service.',
    enabled: 'Reminders are on for this browser.',
    disabled: 'Reminders are off for this browser.',
    localOnly: 'Reminders are off in this browser. The server could not confirm removal.',
    enable: 'Enable reminders',
    disable: 'Turn off reminders',
    test: 'Send a test notification',
    testAccepted: 'The push service accepted the test notification.',
    retry: 'Retry',
    limit: 'Too many reminder requests. Try again later.',
    conflict: 'This browser’s subscription was linked to another account. Try enabling reminders again.',
    missing: 'The browser’s subscription is no longer active. Enable reminders again.',
    failed: 'Could not update reminders. Try again.',
    categories: 'Categories on this device',
    enableFirst: 'Enable reminders on this device to choose categories.',
    savePreferences: 'Save notification settings',
    savingPreferences: 'Saving settings…',
    preferencesSaved: 'Notification settings saved.',
    preferencesFailed: 'Could not save notification settings. Try again.',
  },
  ru: {
    title: 'Уведомления',
    intro: 'Пока работает сервер сада, уведомления отправляются с 9:00 до 21:00 по местному времени на доступное устройство, где вы включили их последним.',
    install: 'В Safari нажмите «Поделиться» и «На экран Домой». Откройте Bloomverse с экрана «Домой» и вернитесь в настройки.',
    unsupported: 'Этот браузер не поддерживает уведомления Bloomverse.',
    denied: 'Уведомления заблокированы. Их можно разрешить в настройках сайта в браузере.',
    checking: 'Проверяем уведомления…',
    unavailable: 'Не удалось связаться с сервисом напоминаний.',
    enabled: 'Напоминания включены в этом браузере.',
    disabled: 'Напоминания выключены в этом браузере.',
    localOnly: 'Напоминания в браузере выключены. Сервер не подтвердил удаление подписки.',
    enable: 'Включить напоминания',
    disable: 'Выключить напоминания',
    test: 'Отправить пробное уведомление',
    testAccepted: 'Сервис уведомлений принял пробное уведомление.',
    retry: 'Повторить',
    limit: 'Слишком много запросов. Попробуйте позже.',
    conflict: 'Подписка этого браузера была связана с другой учётной записью. Попробуйте включить напоминания ещё раз.',
    missing: 'Подписка браузера больше не активна. Включите напоминания снова.',
    failed: 'Не удалось обновить напоминания. Попробуйте ещё раз.',
    categories: 'Категории на этом устройстве',
    enableFirst: 'Включите напоминания на этом устройстве, чтобы выбрать категории.',
    savePreferences: 'Сохранить настройки уведомлений',
    savingPreferences: 'Сохраняем настройки…',
    preferencesSaved: 'Настройки уведомлений сохранены.',
    preferencesFailed: 'Не удалось сохранить настройки уведомлений. Попробуйте ещё раз.',
  },
};

const categoryKeys = ['care', 'photo', 'gifts', 'messages', 'comments'] as const satisfies readonly (keyof CarePushPreferences)[];
const categoryLabels = {
  en: {
    care: { name: 'Soil checks', detail: 'When the soil check window opens.' },
    photo: { name: 'Weekly photo', detail: 'Seven days after the last photo you added.' },
    gifts: { name: 'Gifts from friends', detail: 'When a friend sends a decoration to your mailbox.' },
    messages: { name: 'Private messages', detail: 'When a friend sends your plant a message.' },
    comments: { name: 'Comments from friends', detail: 'On your posts, from plants you follow who follow you back.' },
  },
  ru: {
    care: { name: 'Проверка почвы', detail: 'Когда открывается окно проверки почвы.' },
    photo: { name: 'Фото недели', detail: 'Через семь дней после последнего добавленного фото.' },
    gifts: { name: 'Подарки от друзей', detail: 'Когда от друга приходит украшение в почту.' },
    messages: { name: 'Личные сообщения', detail: 'Когда друг пишет вашему растению.' },
    comments: { name: 'Комментарии друзей', detail: 'Под вашими публикациями, если растения подписаны друг на друга.' },
  },
};

function DeviceSettings({ client, language }: Pick<CommunityProps, 'client' | 'language'>) {
  const copy = messages[language];
  const [permission, setPermission] = useState(() => Notification.permission);
  const [feedback, setFeedback] = useState<keyof typeof copy>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<'enable' | 'disable' | 'test' | 'preferences' | null>(null);
  const [draft, setDraft] = useState<{ key: string; preferences: CarePushPreferences }>();
  const [verified, setVerified] = useState<{ loaded: CarePushState; preferences: CarePushPreferences }>();
  const running = useRef(false);
  const load = useCallback(() => loadCarePush(client), [client]);
  const device = useOnlineQuery('care-push-device', load);
  const { data: state, refresh } = device;
  const saved = state && (verified?.loaded === state ? verified.preferences : state.preferences);
  const preferenceKey = state && saved ? state.ownerId + '/' + categoryKeys.map(key => String(saved[key])).join('/') : '';
  const preferences = draft?.key === preferenceKey ? draft.preferences : saved;
  const dirty = !!saved && !!preferences && categoryKeys.some(key => saved[key] !== preferences[key]);
  useEffect(() => {
    const check = () => { setPermission(Notification.permission); refresh(); };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [refresh]);

  async function run(intent: { kind: 'enable' | 'disable' | 'test' } | { kind: 'preferences'; preferences: CarePushPreferences }) {
    if (!state || running.current) return;
    const { kind } = intent;
    running.current = true;
    setBusy(kind);
    setFailed(false);
    setFeedback(undefined);
    try {
      if (kind === 'enable') {
        const choice = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
        setPermission(choice);
        if (choice !== 'granted') return;
        await enableCarePush(client, state, language);
        setFeedback('enabled');
      } else if (kind === 'disable') {
        setFeedback(await disableCarePush(client, state) ? 'disabled' : 'localOnly');
        setDraft(undefined);
      } else if (kind === 'preferences') {
        await updateCarePushPreferences(client, state, intent.preferences);
        setVerified({ loaded: state, preferences: intent.preferences });
        setDraft(undefined);
        setFeedback('preferencesSaved');
      } else {
        await testCarePush(client, state);
        setFeedback('testAccepted');
      }
    } catch (failure) {
      setFailed(true);
      if (kind === 'preferences') setDraft(undefined);
      switch (failure instanceof CarePushError ? failure.code : '') {
        case 'push-limit': setFeedback('limit'); break;
        case 'push-device-conflict': setFeedback('conflict'); break;
        case 'push-device-unavailable': setFeedback('missing'); break;
        default: setFeedback(kind === 'preferences' ? 'preferencesFailed' : 'failed');
      }
    } finally {
      refresh();
      setBusy(null);
      running.current = false;
    }
  }

  const unavailable = device.error !== undefined || state?.available === false;
  const locked = busy !== null || device.pending;
  return <>
    {permission === 'denied' && <p>{copy.denied}</p>}
    {device.pending && !state && <p role="status">{copy.checking}</p>}
    {unavailable && <p>{copy.unavailable}</p>}
    {!device.pending && state?.available && permission !== 'denied' && feedback !== 'enabled' && feedback !== 'disabled' && feedback !== 'localOnly'
      && <p>{state.enabled ? copy.enabled : copy.disabled}</p>}
    <div className="bv-row">
      {state?.available && !state.enabled && permission !== 'denied' && <button className="bv-button bv-primary" type="button" disabled={locked} onClick={() => void run({ kind: 'enable' })}>{copy.enable}</button>}
      {state?.hasSubscription && <button className="bv-button bv-secondary" type="button" disabled={locked} onClick={() => void run({ kind: 'disable' })}>{copy.disable}</button>}
      {state?.enabled && permission === 'granted' && <button className="bv-button bv-secondary" type="button" disabled={locked} onClick={() => void run({ kind: 'test' })}>{copy.test}</button>}
      {unavailable && <button className="bv-button bv-secondary" type="button" disabled={locked} onClick={refresh}>{copy.retry}</button>}
    </div>
    {state?.enabled && permission === 'granted' && preferences ? (
      <form className="bv-push-preferences" onSubmit={(event) => {
        event.preventDefault();
        if (!locked && dirty) void run({ kind: 'preferences', preferences });
      }}>
        <fieldset disabled={locked}>
          <legend>{copy.categories}</legend>
          {categoryKeys.map(key => {
            const label = categoryLabels[language][key];
            return <label className="bv-push-category" key={key}>
              <input type="checkbox" checked={preferences[key]} aria-labelledby={'care-push-label-' + key} aria-describedby={'care-push-detail-' + key} onChange={event => {
                setFeedback(undefined);
                setDraft({ key: preferenceKey, preferences: { ...preferences, [key]: event.currentTarget.checked } });
              }} />
              <span><strong id={'care-push-label-' + key}>{label.name}</strong><small id={'care-push-detail-' + key}>{label.detail}</small></span>
            </label>;
          })}
        </fieldset>
        <button type="submit" className="bv-button bv-primary" disabled={locked || !dirty}>
          {busy === 'preferences' ? copy.savingPreferences : copy.savePreferences}
        </button>
      </form>
    ) : state?.available && permission !== 'denied' && !state.enabled && <small className="bv-push-enable-first">{copy.enableFirst}</small>}
    {feedback && <p role={failed ? 'alert' : 'status'} className={failed ? undefined : 'bv-success'}>{copy[feedback]}</p>}
  </>;
}

export function CareNotifications({ client, language }: Pick<CommunityProps, 'client' | 'language'>) {
  const copy = messages[language];
  const support = getCarePushSupport();
  return <section id="care-notifications" tabIndex={-1} className="bv-card bv-settings-card" aria-labelledby="care-notifications-heading">
    <h2 className="bv-row" id="care-notifications-heading"><Bell size={20} aria-hidden="true" />{copy.title}</h2>
    <p>{copy.intro}</p>
    {support === 'supported' ? <DeviceSettings client={client} language={language} /> : <p>{copy[support]}</p>}
  </section>;
}
