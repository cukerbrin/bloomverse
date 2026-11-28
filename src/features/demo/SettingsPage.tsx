import { useEffect, useRef, useState } from 'react';
import { Globe2, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { PageHeading } from '../../components/PageHeading';
import { useDemo } from './DemoContext';

export function SettingsPage() {
  const { t } = useTranslation();
  const { dispatch } = useDemo();
  const [confirming, setConfirming] = useState(false);
  const [reset, setReset] = useState(false);
  const confirm = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (confirming) confirm.current?.focus(); }, [confirming]);

  function closeConfirmation() {
    setConfirming(false);
    trigger.current?.focus();
  }

  return (
    <>
      <PageHeading title={t('me.title')} description={t('me.intro')} />
      <div className="settings-grid">
        <section className="panel settings-card" aria-labelledby="language-title">
          <div className="task-intro"><span className="tile-icon sage"><Globe2 size={23} aria-hidden="true" /></span><div><h2 id="language-title">{t('language')}</h2><p>{t('me.languageHelp')}</p></div></div>
          <LanguageSwitch />
        </section>
        <section className="panel settings-card" aria-labelledby="reset-title">
          <div className="task-intro"><span className="tile-icon clay"><RotateCcw size={23} aria-hidden="true" /></span><div><h2 id="reset-title">{t('me.resetTitle')}</h2><p>{t('me.resetHelp')} {t('demo.session')}</p></div></div>
          <button type="button" ref={trigger} className="button secondary" aria-expanded={confirming} aria-controls="reset-confirmation" onClick={() => { setConfirming(!confirming); setReset(false); }}>{t('me.reset')}</button>
          <div id="reset-confirmation" className="reset-confirmation" hidden={!confirming}>
            <p>{t('me.confirmHelp')}</p>
            <div className="button-row"><button type="button" ref={confirm} className="button primary" onClick={() => { dispatch({ type: 'reset' }); setReset(true); closeConfirmation(); }}>{t('me.confirm')}</button><button type="button" className="button secondary" onClick={closeConfirmation}>{t('me.cancel')}</button></div>
          </div>
          <div className="action-status" aria-live="polite">{reset && t('me.resetDone')}</div>
        </section>
      </div>
    </>
  );
}
