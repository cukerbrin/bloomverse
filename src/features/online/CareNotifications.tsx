import { Bell } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CarePushError, disableCarePush, enableCarePush, getCarePushSupport, loadCarePush, testCarePush,
} from '../../lib/carePush';
import type { CommunityProps } from './contracts';
import { useOnlineQuery } from './hooks';

const messages = {
  en: {
    title: 'Care reminders',
    intro: 'Get a browser notification when a plant needs a soil check. Reminders arrive between 9 a.m. and 9 p.m. local time on the available device you enabled most recently while the garden server is running.',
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
  },
  ru: {
    title: 'Напоминания об уходе',
    intro: 'Браузер напомнит, когда пора проверить почву. Пока работает сервер сада, напоминания приходят с 9:00 до 21:00 по местному времени на доступное устройство, где вы включили их последним.',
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
  },
};

function DeviceSettings({ client, language }: Pick<CommunityProps, 'client' | 'language'>) {
  const copy = messages[language];
  const [permission, setPermission] = useState(() => Notification.permission);
  const [feedback, setFeedback] = useState<keyof typeof copy>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const load = useCallback(() => loadCarePush(client), [client]);
  const device = useOnlineQuery('care-push-device', load);
  const { data: state, refresh } = device;
  useEffect(() => {
    const check = () => { setPermission(Notification.permission); refresh(); };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [refresh]);

  async function run(kind: 'enable' | 'disable' | 'test') {
    if (!state || running.current) return;
    running.current = true;
    setBusy(true);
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
      } else {
        await testCarePush(client, state);
        setFeedback('testAccepted');
      }
    } catch (failure) {
      setFailed(true);
      switch (failure instanceof CarePushError ? failure.code : '') {
        case 'push-limit': setFeedback('limit'); break;
        case 'push-device-conflict': setFeedback('conflict'); break;
        case 'push-device-unavailable': setFeedback('missing'); break;
        default: setFeedback('failed');
      }
    } finally {
      refresh();
      setBusy(false);
      running.current = false;
    }
  }

  const unavailable = device.error !== undefined || state?.available === false;
  const locked = busy || device.pending;
  return <>
    {permission === 'denied' && <p>{copy.denied}</p>}
    {device.pending && !state && <p role="status">{copy.checking}</p>}
    {unavailable && <p>{copy.unavailable}</p>}
    {!device.pending && state?.available && permission !== 'denied' && feedback !== 'enabled' && feedback !== 'disabled' && feedback !== 'localOnly'
      && <p>{state.enabled ? copy.enabled : copy.disabled}</p>}
    <div className="bv-row">
      {state?.available && !state.enabled && permission !== 'denied' && <button className="bv-button bv-primary" type="button" disabled={locked} onClick={() => void run('enable')}>{copy.enable}</button>}
      {state?.hasSubscription && <button className="bv-button bv-secondary" type="button" disabled={locked} onClick={() => void run('disable')}>{copy.disable}</button>}
      {state?.enabled && permission === 'granted' && <button className="bv-button bv-secondary" type="button" disabled={locked} onClick={() => void run('test')}>{copy.test}</button>}
      {unavailable && <button className="bv-button bv-secondary" type="button" disabled={locked} onClick={refresh}>{copy.retry}</button>}
    </div>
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
