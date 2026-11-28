import { useId } from 'react';

export function ParcelArtwork({ className, open = false }: { className?: string; open?: boolean }) {
  const id = useId().replace(/:/g, '');
  return <svg className={className} viewBox="0 0 220 150" aria-hidden="true" focusable="false">
    <defs><linearGradient id={`${id}-paper`} x2="1" y2="1"><stop stopColor="#FFF4D6"/><stop offset="1" stopColor="#DFBA83"/></linearGradient><linearGradient id={`${id}-wax`} x2="1" y2="1"><stop stopColor="#DC8660"/><stop offset="1" stopColor="#A94F36"/></linearGradient></defs>
    <ellipse cx="110" cy="138" rx="92" ry="8" fill="#73533D" opacity=".13"/>
    {open && <><path d="M18 64 110 10l92 54" fill="#C99D6F" stroke="#835E45" strokeWidth="3" strokeLinejoin="round"/><path d="M49 62V20h122v42" fill="#FFFAE9" stroke="#B39370" strokeWidth="2"/><path d="M70 31h80M70 39h57" stroke="#C5B899" strokeWidth="2"/><path d="M104 56q0-18 11-25m-10 18q-9-9-15-6m18-1q7-10 14-9" fill="none" stroke="#71937A" strokeWidth="2"/></>}
    <rect x="17" y="62" width="186" height="69" rx="6" fill={`url(#${id}-paper)`} stroke="#835E45" strokeWidth="3"/>
    <path d="m19 66 91 51 91-51M19 127l64-44m118 44-64-44" fill="none" stroke="#AE805B" strokeWidth="2.5" strokeLinejoin="round"/>
    {!open && <path d="M19 64h182l-91 55Z" fill="#F7E6C2" stroke="#A97958" strokeWidth="2.5" strokeLinejoin="round"/>}
    <g transform="translate(110 105)"><path d="M0-19 6-17 12-17 15-12 19-8 18-2 19 4 15 9 13 15 7 16 1 19-5 17-11 17-15 12-19 7-18 1-19-5-15-10-12-15-6-16Z" fill={`url(#${id}-wax)`} stroke="#914C38" strokeWidth="2"/><circle r="13" fill="none" stroke="#F2B08A" strokeWidth="1.2" opacity=".8"/><path d="M-2 9q1-12 8-17M0 3q-6-5-8-4M3-3q4-5 8-4" fill="none" stroke="#FFE0BC" strokeWidth="1.8" strokeLinecap="round"/></g>
    <path d="M33 73h19m-19 5h10M176 118h10m-5-5v10" stroke="#D5A449" strokeWidth="2" strokeLinecap="round"/>
  </svg>;
}
