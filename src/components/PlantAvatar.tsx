import { useId } from 'react';
import { DecorIcon } from './DecorIcon';
import type { DecorItem, Personality } from '../features/demo/demoState';

export function PlantAvatar({ personality = 'philosopher', decor = null, className, variant = 'full' }: {
  personality?: Personality; decor?: DecorItem | null; className?: string; variant?: 'full' | 'early';
}) {
  const id = useId().replace(/:/g, '');
  const early = variant === 'early';
  const leaves = early
    ? [{x:191,y:190,r:-55,s:.74},{x:205,y:178,r:38,s:.75},{x:188,y:242,r:-72,s:.95},{x:213,y:239,r:66,s:.94}]
    : [{x:199,y:139,r:-13,s:.87},{x:192,y:157,r:-55,s:.98},{x:208,y:150,r:47,s:.95},{x:186,y:194,r:-67,s:1.05},{x:216,y:187,r:61,s:1.04},{x:183,y:231,r:-77,s:1.08},{x:219,y:226,r:75,s:1.08},{x:179,y:261,r:-83,s:1.02},{x:221,y:259,r:83,s:1.02}];
  return <svg className={className} viewBox="0 0 400 440" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-leaf`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#85AB83"/><stop offset=".48" stopColor="#487D63"/><stop offset="1" stopColor="#1C5141"/></linearGradient>
      <linearGradient id={`${id}-pot`} x1="0" y1="0" x2="1" y2=".3"><stop stopColor="#E29A6C"/><stop offset=".5" stopColor="#C56A4C"/><stop offset="1" stopColor="#A64D3D"/></linearGradient>
      <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#F0B183"/><stop offset="1" stopColor="#C56B4D"/></linearGradient>
    </defs>
    {/* A fine botanical halo adds the character of an old garden print. */}
    <g fill="none" stroke="#BD9C65" strokeWidth="1.5" opacity=".55"><path d="M91 250a115 115 0 1 1 218 0" strokeDasharray="2 8"/><path d="M102 202q-12-7-18-18m214 18q12-7 18-18"/><path d="M84 184q-10 2-12-6 9-4 12 6Zm232 0q10 2 12-6-9-4-12 6Z"/></g>
    <g fill="none" stroke="#315A43" strokeWidth="5" strokeLinecap="round"><path d="M200 318q2-79 0-184"/><path d="M199 275q-26-26-61-37m62 23q31-27 65-38M200 222q-27-29-53-41m55 19q25-30 49-44"/></g>
    {leaves.map((leaf, i) => <g key={i} transform={`translate(${leaf.x} ${leaf.y}) rotate(${leaf.r}) scale(${leaf.s})`}>
      <path d="M0 4C-27-9-37-36-29-67-24-87-11-103 0-110c15 8 29 27 32 48C37-34 25-8 0 4Z" fill={`url(#${id}-leaf)`} stroke="#204E3D" strokeWidth="3.2" strokeLinejoin="round"/>
      <path d="M0-2q-3-44 0-96" fill="none" stroke="#B0C797" strokeWidth="2.5" strokeLinecap="round" opacity=".82"/>
      <path d="M-1-27q-13-6-22-19m23 4q12-7 23-20M-1-56q-10-6-16-16m18 5q9-6 15-15" fill="none" stroke="#B2C89B" strokeWidth="1.5" strokeLinecap="round" opacity=".62"/>
      <path d="M-20-68q4-18 15-28" fill="none" stroke="#D8E4BC" strokeWidth="2" opacity=".38" strokeLinecap="round"/>
    </g>)}
    <ellipse cx="200" cy="409" rx="83" ry="12" fill="#523E32" opacity=".18"/>
    <path d="M125 316h150l-13 79q-3 22-26 24h-72q-23-2-26-24Z" fill={`url(#${id}-pot)`} stroke="#814833" strokeWidth="4" strokeLinejoin="round"/>
    <path d="M143 336q-1 41 10 64" fill="none" stroke="#F5BE91" strokeWidth="5" strokeLinecap="round" opacity=".38"/>
    <path d="M250 336q-1 43-9 65" fill="none" stroke="#8E4938" strokeWidth="5" strokeLinecap="round" opacity=".27"/>
    <ellipse cx="200" cy="316" rx="77" ry="15" fill="#A9583E" stroke="#814833" strokeWidth="4"/>
    <path d="M119 303q0-7 10-7h142q10 0 10 7v15q0 8-10 8H129q-10 0-10-8Z" fill={`url(#${id}-rim)`} stroke="#814833" strokeWidth="4"/>
    <path d="M135 305h130" stroke="#F8C69A" strokeWidth="3" strokeLinecap="round" opacity=".7"/>
    <g fill="none" stroke="#513E31" strokeLinecap="round" strokeLinejoin="round">
      {personality === 'grumpy' ? <><path d="m172 353 16 5m24 0 16-5" strokeWidth="3.5"/><path d="M176 364q5 4 10 0m28 0q5 4 10 0" strokeWidth="4"/><path d="M193 383q7-6 14 0" strokeWidth="3"/></> : personality === 'artist' ? <><path d="M174 360q6-7 13 0m27-2q6-7 13 0" strokeWidth="2.5"/><ellipse cx="181" cy="365" rx="3.5" ry="5" fill="#513E31"/><ellipse cx="220" cy="363" rx="3.5" ry="5" fill="#513E31"/><path d="M193 377q7 9 15 0" strokeWidth="3"/></> : <><path d="M174 359q7-5 14 0m24 0q7-5 14 0" strokeWidth="2.4"/><ellipse cx="181" cy="364" rx="3.5" ry="5" fill="#513E31"/><ellipse cx="219" cy="364" rx="3.5" ry="5" fill="#513E31"/><path d="M194 379q6 5 12 0" strokeWidth="3"/></>}
    </g>
    <path d="M159 378h9m64 0h9" stroke="#E9A183" strokeWidth="4" strokeLinecap="round" opacity=".8"/>
    {decor && (
      <g transform="translate(241 367) rotate(10) scale(.52)">
        <circle cx="40" cy="40" r="37" fill="#FAE9C7" stroke="#8D5B41" strokeWidth="2" />
        <g transform="translate(8 8)"><DecorIcon item={decor} size={64} /></g>
      </g>
    )}
  </svg>;
}
