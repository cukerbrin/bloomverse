import { useEffect, useRef } from 'react';
import { MonsteraRig } from '../monstera/MonsteraRig';
import { useMonstera } from '../monstera/useMonstera';
import { pilotEvent } from './pilot';

export default function TryCompanion({ locale, count, paused }: { locale: 'ru' | 'en'; count: number; paused: boolean }) {
  const pet = useMonstera(locale, 'monti', 'native', { suspended: paused });
  const last = useRef(-1);
  const bubble = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!pet.motionPaused && last.current !== count) {
      last.current = count;
      if (count === 0) pet.react('greeting');
      else pet.react('touch', 'hero');
    }
  }, [count, pet]);
  useEffect(() => {
    const node = bubble.current;
    if (!node || pet.motionPaused || !pet.speech) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.intersectionRatio >= .5) && !document.hidden) {
        pilotEvent('trial_reaction_seen');
        observer.disconnect();
      }
    }, { threshold: .5 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [pet.motionPaused, pet.speech]);

  return <>
    <div className="bv-trial-rig">
      <MonsteraRig locale={locale} emotion={pet.emotion} talking={pet.talking} blinking={pet.blinking}
        gaze={pet.gaze} activeLeaf={pet.activeLeaf} responseKey={pet.responseKey} accessory={false}
        paused={pet.motionPaused} reducedMotion={pet.reducedMotion} onGaze={pet.setGaze}
        onTouch={part => pet.react('touch', part)} />
    </div>
    <span ref={bubble} className="bv-trial-bubble" role="status">{pet.speech}</span>
  </>;
}
