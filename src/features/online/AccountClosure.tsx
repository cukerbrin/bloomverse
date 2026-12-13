import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { OnlineLanguage } from './copy';
import './account-closure.css';

export type AccountClosureStatus = 'closed' | 'pending';
type Failure = 'verification' | 'rateLimited' | 'uncertain';

const confirmation = 'CLOSE';
const text = {
  en: {
    title: 'Close account',
    intro: 'Permanently close your BLOOMVERSE account. You will lose access to your garden, progress, photos, posts and messages.',
    backup: 'Copies you download stay with you. If a private server backup is restored, the deletion must be applied again.',
    photoExport: 'Back up photo albums',
    open: 'Review account closure',
    final: 'Permanently close my account',
    password: 'Current password',
    confirm: 'Type CLOSE to confirm',
    cancel: 'Cancel',
    working: 'Submitting closure request…',
    verification: 'We could not verify your account. Check your current password and sign-in session before trying again.',
    rateLimited: 'Too many attempts. Wait a few minutes, then try again.',
    uncertain: 'We could not confirm the outcome. Contact the beta host through your inviter before submitting again. Keep your password and invitation code private.',
    closed: 'Your account is closed',
    closedBody: 'Your request completed and you have been signed out on this device.',
    pending: 'Account closure in progress',
    pendingBody: 'Your request was accepted and you have been signed out on this device. Final cleanup is still pending.',
    continue: 'Continue to sign in',
  },
  ru: {
    title: 'Закрыть аккаунт',
    intro: 'Закройте аккаунт BLOOMVERSE навсегда. Вы потеряете доступ к саду, прогрессу, фотографиям, публикациям и переписке.',
    backup: 'Скачанные копии останутся у вас. Если сервер восстановят из закрытой резервной копии, удаление будет применено повторно.',
    photoExport: 'Сохранить копии фотоальбомов',
    open: 'Проверить условия закрытия аккаунта',
    final: 'Закрыть аккаунт навсегда',
    password: 'Текущий пароль',
    confirm: 'Введите CLOSE для подтверждения',
    cancel: 'Отмена',
    working: 'Отправляем запрос на закрытие…',
    verification: 'Не удалось подтвердить аккаунт. Проверьте текущий пароль и убедитесь, что вы вошли в аккаунт, затем попробуйте снова.',
    rateLimited: 'Слишком много попыток. Подождите несколько минут и попробуйте снова.',
    uncertain: 'Не удалось подтвердить результат. Перед повторной отправкой свяжитесь с организатором беты через пригласившего вас человека. Не передавайте пароль и код приглашения.',
    closed: 'Аккаунт закрыт',
    closedBody: 'Запрос выполнен. Вы вышли из аккаунта на этом устройстве.',
    pending: 'Аккаунт закрывается',
    pendingBody: 'Запрос принят. Вы вышли из аккаунта на этом устройстве. Удаление данных ещё продолжается.',
    continue: 'Перейти ко входу',
  },
};

async function requestClosure(accessToken: string, password: string): Promise<AccountClosureStatus | Failure> {
  if (!accessToken) return 'verification';
  const controller = new AbortController();
  const deadline = window.setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch('/api/beta/account/close', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, confirm: confirmation }),
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) return 'verification';
    if (response.status === 429) return 'rateLimited';
    if (response.status === 200 || response.status === 202) {
      const body: unknown = await response.json();
      const expected = response.status === 200 ? 'closed' : 'pending';
      if (body && typeof body === 'object' && 'status' in body && body.status === expected) return expected;
    }
    return 'uncertain';
  } catch {
    return 'uncertain';
  } finally {
    window.clearTimeout(deadline);
  }
}

export function AccountClosure({ language, accessToken, onAccepted, accountExport }: {
  language: OnlineLanguage;
  accessToken: string;
  accountExport: ReactNode;
  onAccepted: (status: AccountClosureStatus) => void;
}) {
  const copy = text[language];
  const title = useId();
  const dialogTitle = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [failure, setFailure] = useState<Failure>();
  const [busy, setBusy] = useState(false);

  function reset() {
    setPassword('');
    setTyped('');
    setFailure(undefined);
  }

  function close() {
    if (submitting.current) return;
    dialog.current?.close();
    reset();
    opener.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !password || typed !== confirmation || failure === 'uncertain') return;
    submitting.current = true;
    setBusy(true);
    setFailure(undefined);
    setPassword('');
    setTyped('');
    const result = await requestClosure(accessToken, password);
    submitting.current = false;
    setBusy(false);
    if (result === 'closed' || result === 'pending') {
      dialog.current?.close();
      onAccepted(result);
    } else {
      setFailure(result);
    }
  }

  return (
    <section className="bv-card bv-settings-card" aria-labelledby={title}>
      <h2 id={title}>{copy.title}</h2>
      <p>{copy.intro}</p>
      <p className="bv-field-hint">{copy.backup}</p>
      <ul className="bv-closure-exports">
        <li>{accountExport}</li>
        <li><a href="#online-backup">{copy.photoExport}</a></li>
      </ul>
      <button ref={opener} type="button" className="bv-button bv-danger bv-align-start" onClick={() => {
        reset();
        dialog.current?.showModal();
      }}>{copy.open}</button>

      <dialog ref={dialog} className="bv-dialog bv-closure-dialog" aria-labelledby={dialogTitle} onCancel={(event) => {
        event.preventDefault();
        close();
      }}>
        <h2 id={dialogTitle}>{copy.title}</h2>
        <p>{copy.intro}</p>
        <form className="bv-form" onSubmit={submit}>
          <label>{copy.password}<input type="password" autoComplete="current-password" name="closure-password" required disabled={busy || failure === 'uncertain'} value={password} onChange={event => setPassword(event.target.value)} /></label>
          <label>{copy.confirm}<input name="closure-confirmation" autoComplete="off" autoCapitalize="off" spellCheck={false} required disabled={busy || failure === 'uncertain'} value={typed} onChange={event => setTyped(event.target.value)} /></label>
          {failure && <p className="bv-closure-error" role="alert">{copy[failure]}</p>}
          {busy && <p role="status">{copy.working}</p>}
          <div className="bv-row bv-closure-actions">
            <button type="button" className="bv-button bv-secondary" disabled={busy} onClick={close}>{copy.cancel}</button>
            <button type="submit" className="bv-button bv-danger" disabled={busy || !password || typed !== confirmation || failure === 'uncertain'}>{copy.final}</button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

export function AccountClosureNotice({ language, status, dismiss }: {
  language: OnlineLanguage;
  status: AccountClosureStatus;
  dismiss: () => void;
}) {
  const copy = text[language];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="bv-card bv-gate">
      <h1 ref={heading} tabIndex={-1}>{copy[status]}</h1>
      <p role="status">{status === 'closed' ? copy.closedBody : copy.pendingBody}</p>
      <button type="button" className="bv-button bv-secondary bv-align-start" onClick={dismiss}>{copy.continue}</button>
    </section>
  );
}
