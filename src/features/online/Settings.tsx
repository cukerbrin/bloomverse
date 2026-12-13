import { Download, LogOut } from 'lucide-react';
import { useCallback, useState } from 'react';
import { confirmResult, getPasswordIssue, readResult, type Block } from './api';
import { AccountClosure, type AccountClosureStatus } from './AccountClosure';
import { CareNotifications } from './CareNotifications';
import type { CommunityProps } from './contracts';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { PhotoBackup } from './PhotoBackup';
import { LoadState, Problem, ScreenHeading } from './parts';

type AccountProps = Pick<CommunityProps, 'client' | 'copy'> & { signOut: () => void; email?: string };

function Account({ client, copy, signOut, email }: AccountProps) {
  const [password, setPassword] = useState('');
  const [changed, setChanged] = useState(false);
  const action = useOnlineAction();
  const passwordIssue = getPasswordIssue(password);
  return (
    <section className="bv-card bv-settings-card">
      <div className="bv-row bv-spread">
        <div><h2>{copy.account}</h2>{email && <p className="bv-text">{email}</p>}</div>
        <button className="bv-button bv-secondary" type="button" onClick={signOut}><LogOut size={17} aria-hidden="true" />{copy.signOut}</button>
      </div>
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        if (passwordIssue) return;
        setChanged(false);
        if (await action.run(async () => {
          const { error } = await client.auth.updateUser({ password });
          if (error) throw error;
        })) {
          setPassword('');
          setChanged(true);
        }
      }}>
        <label>{copy.newPassword}<input type="password" name="new-password" autoComplete="new-password" required minLength={12} value={password} onChange={(event) => { setChanged(false); setPassword(event.target.value); }} /></label>
        {passwordIssue === 'passwordTooLong' && <Problem title={copy.passwordTooLong} error="" />}
        <button type="submit" className="bv-button bv-primary" disabled={action.busy || !!passwordIssue}>{action.busy ? copy.saving : copy.changePassword}</button>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        {changed && <p className="bv-success" role="status">{copy.passwordChanged}</p>}
      </form>
    </section>
  );
}

function BlockedAccounts({ client, copy }: Pick<CommunityProps, 'client' | 'copy'>) {
  const load = useCallback(() => readResult<Block[]>(client.rpc('bv_my_blocks')), [client]);
  const blocks = useOnlineQuery('my-blocks', load);
  const action = useOnlineAction();
  return (
    <section className="bv-card bv-settings-card">
      <h2>{copy.blocked}</h2>
      <LoadState state={blocks} copy={copy} />
      {blocks.error !== undefined && <button className="bv-button bv-secondary bv-align-start" type="button" onClick={blocks.refresh}>{copy.retry}</button>}
      {blocks.data?.length === 0 && <p>{copy.noneBlocked}</p>}
      {blocks.data && blocks.data.length > 0 && <ul className="bv-list bv-block-list">
        {blocks.data.map((block) => (
          <li className="bv-row bv-spread" key={block.plant_id}>
            <strong>{block.name === 'Закрытый профиль' ? copy.privatePlant : block.name || copy.privatePlant}</strong>
            <button type="button" className="bv-button bv-secondary" disabled={action.busy || blocks.pending} onClick={async () => {
              if (await action.run(() => readResult(client.rpc('bv_block_plant', { p_target_plant_id: block.plant_id, p_blocked: false })))) blocks.refresh();
            }}>{copy.unblock}</button>
          </li>
        ))}
      </ul>}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
    </section>
  );
}

function saveJson(data: unknown, name = 'bloomverse-garden.json') {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function GardenData({ copy, client, onDelete }: Pick<CommunityProps, 'client' | 'copy'> & { onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleted, setDeleted] = useState(false);
  const exportAction = useOnlineAction();
  const deleteAction = useOnlineAction();
  return (
    <section className="bv-card bv-settings-card">
      <h2>{copy.data}</h2>
      <p>{copy.exportBody}</p>
      <button className="bv-button bv-secondary bv-align-start" type="button" disabled={exportAction.busy || deleteAction.busy} onClick={() => void exportAction.run(async () => {
        saveJson(await readResult(client.rpc('bv_export_my_data')));
      })}><Download size={17} aria-hidden="true" />{copy.exportData}</button>
      {exportAction.error !== null && <Problem title={copy.serverError} error={exportAction.error} />}
      <hr />
      <p>{copy.deleteBody}</p>
      {deleted && <p className="bv-success" role="status">{copy.dataDeleted}</p>}
      {confirming
        ? <form className="bv-form bv-delete-form" onSubmit={async (event) => {
          event.preventDefault();
          if (confirmText.trim() !== copy.deleteWord) return;
          if (await deleteAction.run(() => confirmResult(client.rpc('bv_delete_my_data'), copy.deleteFailed))) {
            setConfirmText('');
            setConfirming(false);
            setDeleted(true);
            onDelete();
          }
        }}>
          <p>{copy.deleteWarning}</p>
          <label>{copy.deleteType}<input name="delete-confirmation" value={confirmText} autoComplete="off" required onChange={(event) => setConfirmText(event.target.value)} /></label>
          {deleteAction.error !== null && <Problem title={copy.serverError} error={deleteAction.error} />}
          <div className="bv-row">
            <button type="submit" className="bv-button bv-danger" disabled={confirmText.trim() !== copy.deleteWord || deleteAction.busy || exportAction.busy}>{deleteAction.busy ? copy.saving : copy.deleteData}</button>
            <button type="button" className="bv-button bv-secondary" disabled={deleteAction.busy} onClick={() => { setConfirmText(''); setConfirming(false); deleteAction.setError(null); }}>{copy.cancel}</button>
          </div>
        </form>
        : <button type="button" className="bv-button bv-danger bv-align-start" disabled={deleteAction.busy} onClick={() => { setDeleted(false); setConfirming(true); }}>{copy.deleteData}</button>}
    </section>
  );
}

function AccountDataExport({ client, copy, language, email, accountCreatedAt }: Pick<CommunityProps, 'client' | 'copy' | 'language'> & {
  email?: string; accountCreatedAt: string;
}) {
  const action = useOnlineAction();
  return <>
    <button className="bv-button bv-secondary" type="button" disabled={action.busy} onClick={() => void action.run(async () => {
      const garden = await readResult(client.rpc('bv_export_my_data'));
      saveJson({ account: { email: email ?? null, createdAt: accountCreatedAt }, garden }, 'bloomverse-account.json');
    })}><Download size={17} aria-hidden="true" />{language === 'ru' ? 'Скачать данные аккаунта и сада' : 'Export account and garden records'}</button>
    {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
  </>;
}

export function OnlineSettings({ client, copy, language, ownPlants, activePlant, email, signOut, onDelete, onRestored, accessToken, onAccountClosure, accountCreatedAt }: AccountProps & Pick<CommunityProps, 'language' | 'ownPlants' | 'activePlant'> & {
  onDelete: () => void; onRestored: () => void;
  accessToken: string; accountCreatedAt: string; onAccountClosure: (status: AccountClosureStatus) => void;
}) {
  const [blockKey, setBlockKey] = useState(0);
  return (
    <div className="bv-stack">
      <ScreenHeading title={copy.settings}>{copy.settingsIntro}</ScreenHeading>
      <Account client={client} copy={copy} email={email} signOut={signOut} />
      <CareNotifications client={client} language={language} />
      <BlockedAccounts key={blockKey} client={client} copy={copy} />
      <section id="online-backup" tabIndex={-1}><PhotoBackup client={client} language={language} ownPlants={ownPlants} activePlant={activePlant} onRestored={onRestored} /></section>
      <GardenData client={client} copy={copy} onDelete={() => { setBlockKey((key) => key + 1); onDelete(); }} />
      <AccountClosure language={language} accessToken={accessToken} onAccepted={onAccountClosure}
        accountExport={<AccountDataExport client={client} copy={copy} language={language} email={email} accountCreatedAt={accountCreatedAt} />} />
    </div>
  );
}
