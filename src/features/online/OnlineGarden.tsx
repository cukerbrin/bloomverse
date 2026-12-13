import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { House, Leaf, LogOut, MessagesSquare, Newspaper, Settings, UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, NavLink, Route, Routes, useMatch, useNavigate } from 'react-router-dom';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/cyrillic-700.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/nunito/cyrillic-900.css';
import { getOnlineClient } from '../../lib/onlineSupabase';
import { disconnectCarePush, observeCarePushAccount } from '../../lib/carePush';
import { confirmResult, readResult, type BetaStatus, type Plant, type ReportTarget } from './api';
import { AccountClosureNotice, type AccountClosureStatus } from './AccountClosure';
import { Care } from './Care';
import { Contests, Rankings } from './Contests';
import { onlineCopy, type OnlineCopy, type OnlineLanguage } from './copy';
import { Feed } from './Feed';
import { Friends } from './Friends';
import { Garden } from './Garden';
import { gameCopy } from './gameCopy';
import { Collection, Mailbox } from './GameSocial';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { Messages } from './Messages';
import { LoadState, Problem, ReportDialog, WelcomeCard } from './parts';
import { PhotoHistory } from './PhotoHistory';
import { Profile } from './Profile';
import { Register } from './Register';
import { OnlineSettings } from './Settings';
import './online.css';
import { Trial } from './Trial';
import { pilotEvent } from './pilot';
import { RoomFeedbackProvider } from '../monstera/RoomFeedbackProvider';

const pages = [
  { path: 'garden', icon: House },
  { path: 'feed', icon: Newspaper },
  { path: 'friends', icon: UsersRound },
  { path: 'messages', icon: MessagesSquare },
  { path: 'settings', icon: Settings },
] as const;

const activityPages = [
  { path: 'photos', label: 'photos' },
  { path: 'mail', label: 'mailbox' },
  { path: 'collection', label: 'collection' },
  { path: 'contests', label: 'contests' },
  { path: 'ranking', label: 'ranking' },
] as const;

function Shell({ children, copy, language, changeLanguage, member = false, signOut }: {
  children: ReactNode; copy: OnlineCopy; language: OnlineLanguage; changeLanguage: (language: OnlineLanguage) => void;
  member?: boolean; signOut?: () => void;
}) {
  return (
    <div className={'bv-online' + (member ? ' bv-member' : '')} lang={language}>
      <header className="bv-header">
        <div className="bv-header-inner">
          <div className="bv-brand"><span><Leaf size={22} aria-hidden="true" /></span><strong>BLOOMVERSE</strong></div>
          <div className="bv-header-tools">
            <span className="bv-beta">{copy.beta}</span>
            <div className="bv-language" role="group" aria-label={copy.language}>
              <button type="button" lang="en" aria-label="English" aria-pressed={language === 'en'} onClick={() => changeLanguage('en')}>EN</button>
              <button type="button" lang="ru" aria-label="Русский" aria-pressed={language === 'ru'} onClick={() => changeLanguage('ru')}>RU</button>
            </div>
            {signOut && <button type="button" className="bv-icon-button" onClick={signOut} title={copy.signOut} aria-label={copy.signOut}><LogOut size={19} aria-hidden="true" /></button>}
          </div>
        </div>
      </header>
      <div className="bv-layout">
        {member && (
          <div className="bv-side">
            <nav className="bv-nav" aria-label={copy.navigation}>
              {pages.map(({ path, icon: Icon }) => (
                <NavLink key={path} to={'/online/' + path}>
                  <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
                  <span>{copy[path]}</span>
                </NavLink>
              ))}
            </nav>
            <nav className="bv-side-activities" aria-label={gameCopy[language].activities}>
              {activityPages.map(({ path, label }) => <NavLink key={path} to={'/online/' + path}>{gameCopy[language][label]}</NavLink>)}
            </nav>
          </div>
        )}
        <main className="bv-main" id="main-content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}

function SignIn({ client, copy }: { client: SupabaseClient; copy: OnlineCopy }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const action = useOnlineAction();

  return (
    <WelcomeCard art={<Trial copy={copy} locale={copy === onlineCopy.ru ? 'ru' : 'en'} />}>
        <h1>{copy.intro}</h1>
        <div className="bv-trial-invite"><span>{copy.inviteHint}</span><Link to="/online/register">{copy.signUp}</Link></div>
        <form className="bv-form" onSubmit={async (event) => {
          event.preventDefault();
          await action.run(async () => {
            const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
            if (error) throw error;
            setPassword('');
          });
        }}>
          <label>{copy.email}<input name="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>{copy.password}<input name="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {action.error !== null && <Problem title={copy.authError} error={action.error} />}
          <button className="bv-button bv-primary" type="submit" disabled={action.busy}>{action.busy ? copy.signingIn : copy.signIn}</button>
        </form>
        <details className="bv-account-help"><summary>{copy.recovery}</summary><p>{copy.hostHelp}</p></details>
    </WelcomeCard>
  );
}

function BetaRules({ client, copy, accepted }: { client: SupabaseClient; copy: OnlineCopy; accepted: () => void }) {
  const [agrees, setAgrees] = useState(false);
  const action = useOnlineAction();
  return (
    <section className="bv-card bv-gate">
      <h1>{copy.rulesTitle}</h1>
      <p>{copy.rulesBody}</p>
      <p>{copy.privacyBody}</p>
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        if (!agrees) return;
        if (await action.run(() => confirmResult(client.rpc('bv_accept_rules'), copy.serverError))) accepted();
      }}>
        <label className="bv-check"><input type="checkbox" checked={agrees} required onChange={(event) => setAgrees(event.target.checked)} />{copy.rulesCheck}</label>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        <button className="bv-button bv-primary" type="submit" disabled={!agrees || action.busy}>{action.busy ? copy.saving : copy.rulesAction}</button>
      </form>
    </section>
  );
}

type ShellOptions = {
  copy: OnlineCopy;
  language: OnlineLanguage;
  changeLanguage: (language: OnlineLanguage) => void;
};

function MemberGarden({ client, session, shell, signOut, issue, onAccountClosure }: {
  client: SupabaseClient; session: Session; shell: ShellOptions; signOut: () => void; issue: ReactNode;
  onAccountClosure: (status: AccountClosureStatus) => void;
}) {
  const { copy, language } = shell;
  const loadPlants = useCallback(() => readResult<Plant[]>(client.rpc('bv_my_plants')), [client]);
  const plantsQuery = useOnlineQuery('my-plants', loadPlants);
  const [chosenPlant, setChosenPlant] = useState('');
  const [reportTarget, setReportTarget] = useState<ReportTarget>();
  const [reportSent, setReportSent] = useState(false);
  const ownPlants = plantsQuery.data ?? [];
  const activePlant = ownPlants.find((plant) => plant.id === chosenPlant) ?? ownPlants[0];
  const community = {
    client, copy, language, ownPlants, activePlant,
    report: (target: ReportTarget) => { setReportSent(false); setReportTarget(target); },
  };

  return (
    <Shell {...shell} member>
      {issue}
      <LoadState state={plantsQuery} copy={copy} />
      {plantsQuery.error !== undefined && <button type="button" className="bv-button bv-secondary" onClick={plantsQuery.refresh}>{copy.retry}</button>}
      {reportSent && <p className="bv-success" role="status">{copy.reported}</p>}
      {plantsQuery.data !== undefined && (
        <Routes>
          <Route index element={<Navigate to="garden" replace />} />
          <Route path="garden" element={<Garden {...community} refresh={plantsQuery.refresh} selectPlant={setChosenPlant} />} />
          <Route path="feed" element={<Feed {...community} />} />
          <Route path="friends" element={<Friends {...community} />} />
          <Route path="messages" element={<Messages {...community} />} />
          <Route path="care/:plantId" element={<Care {...community} selectPlant={setChosenPlant} />} />
          <Route path="care" element={<Navigate to={activePlant ? '/online/care/' + activePlant.id : '/online/garden'} replace />} />
          <Route path="profile/:plantId" element={<Profile {...community} selectPlant={setChosenPlant} />} />
          <Route path="photos" element={<PhotoHistory {...community} />} />
          <Route path="mail" element={<Mailbox {...community} />} />
          <Route path="collection" element={<Collection {...community} />} />
          <Route path="contests" element={<Contests {...community} />} />
          <Route path="ranking" element={<Rankings {...community} />} />
          <Route path="settings" element={<OnlineSettings {...community} signOut={signOut} onDelete={() => { setChosenPlant(''); plantsQuery.refresh(); }} onRestored={plantsQuery.refresh} email={session.user.email} accountCreatedAt={session.user.created_at} accessToken={session.access_token} onAccountClosure={onAccountClosure} />} />
          <Route path="*" element={<Navigate to="/online/garden" replace />} />
        </Routes>
      )}
      {reportTarget && <ReportDialog target={reportTarget} client={client} copy={copy} close={() => setReportTarget(undefined)} reported={() => { setReportTarget(undefined); setReportSent(true); }} />}
    </Shell>
  );
}

function SignedIn({ client, session, shell, onAccountClosure }: {
  client: SupabaseClient; session: Session; shell: ShellOptions;
  onAccountClosure: (status: AccountClosureStatus) => void;
}) {
  const { copy } = shell;
  const loadStatus = useCallback(async () => {
    const status = await readResult<BetaStatus>(client.rpc('bv_my_beta_status'));
    if (status !== 'not_invited' && status !== 'needs_rules' && status !== 'active') throw new Error(copy.loadError);
    return status;
  }, [client, copy.loadError]);
  const status = useOnlineQuery('beta-status', loadStatus);
  const action = useOnlineAction();
  const signOut = () => void action.run(async () => {
    await disconnectCarePush(client);
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
  });
  const issue = action.error !== null && <Problem title={copy.serverError} error={action.error} />;

  useEffect(() => { if (status.data === 'active') pilotEvent('return_seen'); }, [status.data]);
  if (status.data === 'active') return <RoomFeedbackProvider><MemberGarden client={client} session={session} shell={shell} signOut={signOut} issue={issue} onAccountClosure={onAccountClosure} /></RoomFeedbackProvider>;
  return (
    <Shell {...shell} signOut={signOut}>
      {issue}
      <LoadState state={status} copy={copy} />
      {status.error !== undefined && <button type="button" className="bv-button bv-secondary" onClick={status.refresh}>{copy.retry}</button>}
      {status.data === 'not_invited' && <section className="bv-card bv-gate"><h1>{copy.invitationTitle}</h1><p>{copy.invitationBody}</p></section>}
      {status.data === 'needs_rules' && <BetaRules client={client} copy={copy} accepted={status.refresh} />}
    </Shell>
  );
}

function SessionGate({ client, shell }: { client: SupabaseClient; shell: ShellOptions }) {
  const [session, setSession] = useState<Session | null>();
  const registrationRoute = useMatch('/online/register');
  const navigate = useNavigate();
  const [closure, setClosure] = useState<AccountClosureStatus>();
  function acceptClosure(status: AccountClosureStatus) {
    setClosure(status);
    setSession(null);
    navigate('/online', { replace: true });
    // The local scope clears browser storage before attempting remote logout.
    // The server may already have removed the Auth account.
    void client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
  useEffect(() => observeCarePushAccount(client), [client]);
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, [client]);

  if (closure) return <Shell {...shell}><AccountClosureNotice language={shell.language} status={closure} dismiss={() => setClosure(undefined)} /></Shell>;
  if (session) return registrationRoute
    ? <Navigate to="/online/garden" replace />
    : <SignedIn key={session.user.id} client={client} session={session} shell={shell} onAccountClosure={acceptClosure} />;
  return (
    <Shell {...shell}>
      {session === undefined ? <p className="bv-well" role="status">{shell.copy.loading}</p> : registrationRoute
        ? <Register client={client} copy={shell.copy} />
        : <SignIn client={client} copy={shell.copy} />}
    </Shell>
  );
}

export default function OnlineGarden() {
  const { i18n } = useTranslation();
  const language = i18n.language === 'ru' ? 'ru' : 'en';
  const copy = onlineCopy[language];
  const changeLanguage = (value: OnlineLanguage) => void i18n.changeLanguage(value);
  const state = useOnlineQuery('configuration', getOnlineClient);
  const shell: ShellOptions = { copy, language, changeLanguage };

  if (state.data) return <SessionGate client={state.data} shell={shell} />;
  return (
    <Shell {...shell}>
      {state.error === undefined ? <p className="bv-well" role="status">{copy.loading}</p> : (
        <section className="bv-card bv-gate">
          <h1>{copy.unavailable}</h1>
          {!navigator.onLine && <p>{copy.offline}</p>}
          <Problem title={copy.loadError} error={state.error} />
          <button type="button" className="bv-button bv-primary" onClick={state.refresh} disabled={state.pending}>{state.pending ? copy.refreshing : copy.retry}</button>
        </section>
      )}
    </Shell>
  );
}
