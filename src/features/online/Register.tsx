import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getPasswordIssue } from './api';
import type { OnlineCopy } from './copy';
import { Problem, WelcomeCard } from './parts';
import { pilotEvent } from './pilot';

const invitePattern = /^[A-Za-z0-9_-]{43}$/;
type RegisterError = 'passwordLength' | 'passwordTooLong' | 'passwordMismatch' | 'registerRejected' | 'registerLater' | 'registerRate';

function clearInviteFragment() {
  const current = new URL(window.location.href);
  if (!new URLSearchParams(current.hash.slice(1)).has('invite')) return;
  current.hash = '';
  window.history.replaceState(window.history.state, '', current);
}

export function Register({ client, copy }: { client: SupabaseClient; copy: OnlineCopy }) {
  const navigate = useNavigate();
  const location = useLocation();
  const linkedCode = new URLSearchParams(location.hash.slice(1)).get('invite')?.trim() ?? '';
  const [typedCode, setTypedCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [agrees, setAgrees] = useState(false);
  const [status, setStatus] = useState<'ready' | 'creating' | 'signing-in' | 'created'>('ready');
  const [error, setError] = useState<RegisterError>();
  const sending = useRef(false);
  const [uncertain, setUncertain] = useState(false);
  useEffect(() => { pilotEvent('registration_started'); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !agrees || uncertain) return;
    const passwordIssue = getPasswordIssue(password);
    if (passwordIssue) {
      setError(passwordIssue);
      return;
    }
    if (password !== confirmation) {
      setError('passwordMismatch');
      return;
    }
    const invite = linkedCode || typedCode.trim();
    if (!invitePattern.test(invite)) {
      setError('registerRejected');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    setError(undefined);
    sending.current = true;
    setStatus('creating');
    try {
      let response: Response;
      try {
        response = await fetch('/api/beta/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, password, invite, acceptedRules: true }),
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        setUncertain(true);
        setError('registerLater');
        setStatus('ready');
        return;
      }
      if (response.status !== 201) {
        setUncertain(response.status >= 500);
        setError(response.status === 429 ? 'registerRate' : response.status >= 500 || response.status === 404 ? 'registerLater' : 'registerRejected');
        setStatus('ready');
        return;
      }

      pilotEvent('registration_succeeded');
      setStatus('signing-in');
      clearInviteFragment();
      setTypedCode('');
      setPassword('');
      setConfirmation('');
      try {
        const { data, error: authError } = await client.auth.signInWithPassword({ email: normalizedEmail, password });
        if (authError || !data.session) {
          setStatus('created');
        } else {
          navigate('/online/garden', { replace: true });
        }
      } catch {
        setStatus('created');
      }
    } finally {
      sending.current = false;
    }
  }

  if (status === 'created') return (
    <WelcomeCard registration>
      <h1>{copy.accountCreated}</h1>
      <p role="status">{copy.autoSignInFailed}</p>
      <p>{copy.hostHelp}</p>
      <Link className="bv-button bv-primary bv-auth-switch" to="/online" replace>{copy.signIn}</Link>
    </WelcomeCard>
  );
  if (status === 'signing-in') return (
    <WelcomeCard registration>
      <h1>{copy.accountCreated}</h1>
      <p role="status">{copy.signingIn}</p>
    </WelcomeCard>
  );

  const busy = status === 'creating';
  return (
    <WelcomeCard registration>
      <h1>{copy.registerTitle}</h1>
      <p>{copy.registerIntro}</p>
      <form className="bv-form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
        {linkedCode ? (
          <div className="bv-invitation-source">
            <span>{copy.linkedInvitation}</span>
            <button
              className="bv-text-button"
              type="button"
              disabled={busy}
              onClick={() => { navigate({ pathname: location.pathname, search: location.search }, { replace: true }); setError(undefined); setUncertain(false); }}
            >{copy.useAnotherInvitation}</button>
          </div>
        ) : (
          <label>{copy.invitationCode}<input type="text" name="invitation-code" value={typedCode} onChange={(event) => setTypedCode(event.target.value)} maxLength={60} required autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
        )}
        <label>{copy.email}<input type="email" name="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} autoComplete="username" /></label>
        <label>{copy.password}<input type="password" name="password" value={password} onChange={(event) => { setPassword(event.target.value); setError(undefined); }} required minLength={12} autoComplete="new-password" aria-describedby="registration-password-hint" aria-invalid={error === 'passwordLength' || error === 'passwordTooLong' || undefined} /></label>
        <span id="registration-password-hint" className="bv-field-hint">{copy.passwordLength}</span>
        <label>{copy.confirmPassword}<input type="password" name="password-confirmation" value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(undefined); }} required autoComplete="new-password" aria-invalid={error === 'passwordMismatch' || undefined} /></label>
        <div id="registration-rules" className="bv-registration-rules">
          <p>{copy.registerRules}</p>
          <p>{copy.registerPrivacy}</p>
        </div>
        <label className="bv-check"><input type="checkbox" checked={agrees} onChange={(event) => setAgrees(event.target.checked)} aria-describedby="registration-rules" required />{copy.rulesCheck}</label>
        {error && <Problem title={copy[error]} error="" />}
        {(error === 'registerLater' || error === 'registerRejected' || error === 'registerRate') && <p>{copy.hostHelp}</p>}
        {uncertain ? <>
          <Link className="bv-button bv-primary" to="/online" replace>{copy.tryLogin}</Link>
          <button type="button" className="bv-text-button" onClick={() => { setUncertain(false); setError(undefined); }}>{copy.retryRegistration}</button>
        </> : <button className="bv-button bv-primary" type="submit" disabled={busy || !agrees}>{busy ? copy.creatingAccount : copy.createAccount}</button>}
      </form>
      {!busy && !uncertain && <Link className="bv-button bv-secondary bv-auth-switch" to="/online" replace>{copy.signIn}</Link>}
    </WelcomeCard>
  );
}
