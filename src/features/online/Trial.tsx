import { useEffect, useState } from 'react';
import type { OnlineCopy, OnlineLanguage } from './copy';
import { pilotEvent } from './pilot';
import { MonsteraRig } from '../monstera/MonsteraRig';
import './trial.css';

type Scene = typeof import('./TryCompanion').default;
export function Trial({ copy, locale }: { copy: OnlineCopy; locale: OnlineLanguage }) {
  const [Scene, setScene] = useState<Scene>();
  const [status, setStatus] = useState<'ready' | 'loading' | 'error'>('ready');
  const [count, setCount] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => { pilotEvent('entry_seen'); }, []);

  async function start() {
    if (status === 'loading' || paused) return;
    if (Scene) { setCount(c => c + 1); return; }
    pilotEvent('trial_started');
    setStatus('loading');
    try {
      const loaded = await import('./TryCompanion');
      setScene(() => loaded.default);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }
  return <div className="bv-trial">
    <span className="bv-trial-tag">{copy.sample}</span>
    {Scene && <button type="button" className="bv-trial-pause" onClick={() => setPaused(v => !v)}>
      {paused ? copy.resumeTrial : copy.pauseTrial}
    </button>}
    {Scene ? <Scene locale={locale} paused={paused} count={count} /> : <>
      <div className="bv-trial-rig bv-trial-still" inert aria-hidden="true">
        <MonsteraRig locale={locale} emotion="idle" talking={false} blinking={false}
          gaze={{ x: 0, y: 0 }} activeLeaf={null} responseKey={0} accessory={false}
          paused reducedMotion onGaze={() => {}} onTouch={() => {}} />
      </div>
      {status === 'error' && <span role="alert" className="bv-trial-bubble">{copy.trialFailure}</span>}
    </>}
    <button type="button" className="bv-trial-start" disabled={paused} aria-busy={status === 'loading'} aria-disabled={paused || status === 'loading'} onClick={() => void start()}>
      {Scene ? copy.tryMore : status === 'loading' ? copy.loading : copy.tryMonti}
    </button>
  </div>;
}
