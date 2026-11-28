import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { WateringArtwork } from '../../components/BotanicalPrints';
import { useDemo } from './DemoContext';
import { CARE_OUTCOMES, CARE_XP, type CareOutcome } from './demoState';

export function SoilCheck() {
  const { t } = useTranslation();
  const { state, dispatch } = useDemo();
  const [open, setOpen] = useState(false);
  const [deferred, setDeferred] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const receipt = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) firstChoice.current?.focus(); }, [open]);

  function record(outcome: CareOutcome) {
    dispatch({ type: 'completeCare', outcome });
    setDeferred(outcome === 'checkLater');
    setOpen(false);
    if (outcome === 'checkLater') trigger.current?.focus();
    else receipt.current?.focus();
  }

  return (
    <section className="panel care-task" id="soil-check" aria-labelledby="soil-title" tabIndex={-1}>
      <div className="task-intro soil-intro">
        <div><h2 id="soil-title">{t('care.section')}</h2><p>{t('care.checkDesc')}</p></div>
        <WateringArtwork className="soil-art" />
      </div>
      <div ref={receipt} className="care-feedback" tabIndex={-1} aria-live="polite">
        {state.careOutcome && <div className="care-receipt"><Check size={20} aria-hidden="true" /><div><strong>{t(`care.${state.careOutcome}`)}</strong><span>{t('care.earned', { xp: CARE_XP })}</span></div></div>}
        {deferred && !state.careOutcome && !open && <p>{t('care.checkLaterStatus')}</p>}
      </div>
      <button
        className={`button ${state.careOutcome ? 'secondary' : 'primary'} full`}
        type="button"
        ref={trigger}
        disabled={Boolean(state.careOutcome)}
        aria-expanded={open}
        aria-controls="soil-choices"
        onClick={() => { setOpen(!open); setDeferred(false); }}
      >{t(state.careOutcome ? 'care.completed' : 'care.check')}</button>
      <div id="soil-choices" className="soil-choices" hidden={!open}>
        <h3>{t('care.question')}</h3>
        <p>{t('care.questionDesc')}</p>
        {CARE_OUTCOMES.map((choice, index) => (
          <button key={choice} ref={index === 0 ? firstChoice : undefined} className={`button ${choice === 'checkLater' ? 'text' : 'secondary'} full`} type="button" onClick={() => record(choice)}>{t(`care.${choice}`)}</button>
        ))}
      </div>
    </section>
  );
}
