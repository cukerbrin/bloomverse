import { AlertCircle, CircleHelp, LockKeyhole, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorDetail, readResult, type Plant, type ReportTarget } from './api';
import type { OnlineCopy, OnlineLanguage } from './copy';
import { useOnlineAction } from './hooks';

export function PlantAvatar({ plant, className }: { plant: Pick<Plant, 'avatar'> | undefined; className?: string }) {
  return plant
    ? <img className={className} src={'/greenhouse/' + plant.avatar + '.png'} loading="lazy" alt="" />
    : <span className={className} aria-hidden="true"><CircleHelp size={24} /></span>;
}

export function WelcomeCard({ children, registration = false, art }: { children: ReactNode; registration?: boolean; art?: ReactNode }) {
  return (
    <section className={'bv-welcome' + (registration ? ' bv-welcome-register' : '')}>
      {art ?? <div className="bv-welcome-art" aria-hidden="true"><img src="/greenhouse/fred.png" alt="" /></div>}
      <div className="bv-welcome-content">{children}</div>
    </section>
  );
}

export function ScreenHeading({ title, children, tools }: { title: string; children?: ReactNode; tools?: ReactNode }) {
  return (
    <div className="bv-screen-heading">
      <div><h1>{title}</h1>{children && <p>{children}</p>}</div>
      {tools}
    </div>
  );
}

export function Problem({ title, error }: { title: string; error: unknown }) {
  const detail = typeof error === 'string' ? error : errorDetail(error);
  return <p className="bv-problem" role="alert"><AlertCircle size={17} aria-hidden="true" /> <span>{title}{detail ? ' ' + detail : ''}</span></p>;
}

export function LoadState({ state, copy }: { state: { pending: boolean; error?: unknown; data?: unknown }; copy: OnlineCopy }) {
  return <>
    {state.pending && state.data === undefined && <p className="bv-well" role="status">{copy.loading}</p>}
    {state.error !== undefined && <Problem title={copy.loadError} error={state.error} />}
  </>;
}

export function RefreshButton({ pending, onClick, copy }: { pending: boolean; onClick: () => void; copy: OnlineCopy }) {
  return <button type="button" className="bv-button bv-secondary" onClick={onClick} disabled={pending}><RefreshCw size={15} aria-hidden="true" />{pending ? copy.refreshing : copy.refresh}</button>;
}

export function PublicPlantHint({ copy, hasPlant }: { copy: OnlineCopy; hasPlant: boolean }) {
  return <div className="bv-well bv-hint"><LockKeyhole size={18} aria-hidden="true" /><div><p>{hasPlant ? copy.publicRequired : copy.noPlant}</p><Link to="/online/garden">{copy.toGarden}</Link></div></div>;
}

export function Time({ value, language }: { value: string; language: OnlineLanguage }) {
  return <time dateTime={value}>{new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))}</time>;
}

export function ReportDialog({ target, client, copy, close, reported }: {
  target: ReportTarget; client: SupabaseClient; copy: OnlineCopy; close: () => void; reported: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const action = useOnlineAction();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  return (
    <dialog ref={dialog} className="bv-dialog" aria-labelledby="online-report-title" onCancel={(event) => { event.preventDefault(); if (!action.busy) close(); }}>
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        const ok = await action.run(() => readResult(client.rpc('bv_report_content', {
          p_target_type: target.type, p_target_id: target.id, p_reason: reason.trim(),
        })));
        if (ok) reported();
      }}>
        <div className="bv-row bv-spread"><h2 id="online-report-title">{copy.reportTitle}</h2><button className="bv-icon-button" type="button" onClick={close} aria-label={copy.close} disabled={action.busy}><X size={20} aria-hidden="true" /></button></div>
        <label>{copy.reportReason}<textarea required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} rows={4} /></label>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        <button className="bv-button bv-primary" type="submit" disabled={action.busy || !reason.trim()}>{action.busy ? copy.saving : copy.sendReport}</button>
      </form>
    </dialog>
  );
}
