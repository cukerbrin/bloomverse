import { useId } from 'react';
import type { VisitorKind, VisitorPhase } from './visitors';
import './visitors.css';

type VisitorArtProps = {
  kind: VisitorKind;
  phase: VisitorPhase;
  paused?: boolean;
  reducedMotion?: boolean;
};

export function VisitorArt({ kind, phase, paused = false, reducedMotion = false }: VisitorArtProps) {
  const id = useId();
  const paint = (name: string) => 'url(#' + id + '-' + name + ')';
  const flying = phase !== 'landed';
  return (
    <g className="greenhouse-visitor-art" data-kind={kind} data-phase={phase} data-paused={paused}
      data-reduced-motion={reducedMotion} aria-hidden="true" pointerEvents="none">
      {kind === 'butterfly' && <>
        <defs>
          <linearGradient id={id + '-amber'} x2=".7" y2="1">
            <stop stopColor="#fff4ad" /><stop offset=".48" stopColor="#edb75f" /><stop offset="1" stopColor="#b75b34" />
          </linearGradient>
        </defs>
        <ellipse className="greenhouse-visitor-shadow" cx="0" cy="12" rx="12" ry="3.4" fill="#291c15" />
        <g className="greenhouse-visitor-wing greenhouse-visitor-wing-left">
          <path d="M0 3C-13 6-28-4-25-15C-21-25-8-20-3-8L0 3Z" fill={paint('amber')} stroke="#6d3528" strokeWidth="2" />
          <path d="M-1 2C-10-6-26-5-21 8C-16 20-5 14-1 2Z" fill="#d9814f" stroke="#6d3528" strokeWidth="2" />
          <path d="M-4-3Q-13-13-22-14M-6 3Q-13 8-18 6" fill="none" stroke="#fff0b0" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="-14" cy="6" r="2.4" fill="#7a4031" />
        </g>
        <g className="greenhouse-visitor-wing greenhouse-visitor-wing-right">
          <g transform="scale(-1 1)">
            <path d="M0 3C-13 6-28-4-25-15C-21-25-8-20-3-8L0 3Z" fill={paint('amber')} stroke="#6d3528" strokeWidth="2" />
            <path d="M-1 2C-10-6-26-5-21 8C-16 20-5 14-1 2Z" fill="#d9814f" stroke="#6d3528" strokeWidth="2" />
            <path d="M-4-3Q-13-13-22-14M-6 3Q-13 8-18 6" fill="none" stroke="#fff0b0" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="-14" cy="6" r="2.4" fill="#7a4031" />
          </g>
        </g>
        <path d="M-2-5Q0-9 2-5L2 7Q0 11-2 7ZM-1-8Q-2-14-7-15M1-8Q2-14 7-15" fill="#4c3026" stroke="#4c3026" strokeWidth="1.35" strokeLinecap="round" />
      </>}

      {kind === 'ladybug' && <>
        <defs>
          <radialGradient id={id + '-shell'} cx=".35" cy=".24" r=".87">
            <stop stopColor="#ffb388" /><stop offset=".42" stopColor="#e66e49" /><stop offset="1" stopColor="#8f352c" />
          </radialGradient>
        </defs>
        <ellipse className="greenhouse-visitor-shadow" cx="0" cy="12" rx="14" ry="4" fill="#291c15" />
        <g transform="rotate(14)">
          {flying && <g fill="#ffe6b4" fillOpacity=".8" stroke="#b08157" strokeWidth="1.15">
            <path className="greenhouse-visitor-wing greenhouse-visitor-wing-left" d="M-6-5C-20-11-28-1-21 7C-17 12-10 11-6 2Z" />
            <path className="greenhouse-visitor-wing greenhouse-visitor-wing-right" d="M6-5C20-11 28-1 21 7C17 12 10 11 6 2Z" />
          </g>}
          <path d="M-10-4L-17-6M-12 1L-18 2M-10 8L-15 13M10-4L17-6M12 1L18 2M10 8L15 13M-3-12L-6-17M3-12L6-17" fill="none" stroke="#412423" strokeWidth="1.7" strokeLinecap="round" />
          <ellipse cy="-10" rx="7" ry="5" fill="#48312a" stroke="#261b19" strokeWidth="1.5" />
          <ellipse cy="2" rx="13" ry="12" fill={paint('shell')} stroke="#652c29" strokeWidth="1.8" />
          <path d="M0-9Q1 2 0 14M-10-1Q-9-5-5-7" fill="none" stroke="#802f29" strokeWidth="1.25" strokeLinecap="round" />
          <path d="M-10-2Q-8-5-6-5" fill="none" stroke="#ffcfad" strokeWidth="1.5" strokeLinecap="round" />
          <g fill="#492926">
            <circle cx="-6" cy="-2" r="2" /><circle cx="6.2" cy="-3" r="2.25" /><circle cx="-7.1" cy="5.3" r="2.8" />
            <circle cx="7.4" cy="4.8" r="2.4" /><circle cx="-3.6" cy="10" r="1.4" /><circle cx="3.7" cy="10" r="1.55" />
          </g>
        </g>
      </>}

      {kind === 'dragonfly' && <>
        <defs>
          <linearGradient id={id + '-glaze'} x2="1" y2="1">
            <stop stopColor="#eff9d2" /><stop offset=".54" stopColor="#b9dfc5" /><stop offset="1" stopColor="#85aeb3" />
          </linearGradient>
        </defs>
        <ellipse className="greenhouse-visitor-shadow" cx="0" cy="11" rx="13" ry="3" fill="#291c15" />
        <g transform="rotate(19)">
          <g className="greenhouse-visitor-wing greenhouse-visitor-wing-left">
            <path d="M0-5C-14-17-31-15-27-8C-25-4-12-1 0-4ZM0-2C-12-4-29 2-27 7C-22 12-11 5 0-2Z" fill={paint('glaze')} stroke="#70968b" strokeWidth="1.2" />
            <path d="M-4-5L-23-10M-6 1L-23 6" stroke="#fbf9d7" strokeWidth=".9" strokeLinecap="round" />
          </g>
          <g className="greenhouse-visitor-wing greenhouse-visitor-wing-right">
            <g transform="scale(-1 1)">
              <path d="M0-5C-14-17-31-15-27-8C-25-4-12-1 0-4ZM0-2C-12-4-29 2-27 7C-22 12-11 5 0-2Z" fill={paint('glaze')} stroke="#70968b" strokeWidth="1.2" />
              <path d="M-4-5L-23-10M-6 1L-23 6" stroke="#fbf9d7" strokeWidth=".9" strokeLinecap="round" />
            </g>
          </g>
          <path d="M-3-7Q0-10 3-7L2 6L.8 19Q0 22-1 19L-2 6Z" fill="#668e77" stroke="#355849" strokeWidth="1.3" />
          <path d="M-2 4H2M-1.5 9H1.5M-1 13H1" stroke="#e7bb63" strokeWidth="1.1" />
          <circle cx="-2.6" cy="-9.2" r="2.8" fill="#40594b" /><circle cx="2.6" cy="-9.2" r="2.8" fill="#40594b" />
        </g>
      </>}

      {kind === 'firefly' && <>
        <defs>
          <radialGradient id={id + '-light'}>
            <stop stopColor="#fffbd0" stopOpacity=".96" /><stop offset=".39" stopColor="#ffd678" stopOpacity=".72" /><stop offset="1" stopColor="#f9b440" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle className="greenhouse-visitor-glow" cy="3" r="23" fill={paint('light')} />
        <g transform="rotate(29)">
          <path className="greenhouse-visitor-wing greenhouse-visitor-wing-left" d="M-1-5C-10-12-16-7-12-1Q-7 2-1-3Z" fill="#e7efd2" fillOpacity=".82" stroke="#9aa78b" strokeWidth="1" />
          <path className="greenhouse-visitor-wing greenhouse-visitor-wing-right" d="M1-5C10-12 16-7 12-1Q7 2 1-3Z" fill="#e7efd2" fillOpacity=".82" stroke="#9aa78b" strokeWidth="1" />
          <path d="M-4-4Q0-10 4-4L3 5Q0 10-3 5Z" fill="#533b27" stroke="#3c3022" strokeWidth="1.2" />
          <path d="M-3.4 3Q0 1 3.4 3L2.7 7Q0 10-2.7 7Z" fill="#fff1a1" />
          <circle cy="-5.6" r="2.2" fill="#372b22" />
        </g>
      </>}
    </g>
  );
}
