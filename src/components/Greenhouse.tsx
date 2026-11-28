import { useId } from 'react';

export function Greenhouse() {
  const id = useId().replace(/:/g, '');
  return <svg className="greenhouse-art" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-wall`} x2="0" y2="1"><stop stopColor="#F9EED7"/><stop offset="1" stopColor="#EAD9B7"/></linearGradient>
      <linearGradient id={`${id}-sky`} x2="0.2" y2="1"><stop stopColor="#C6DFD7"/><stop offset="1" stopColor="#F9EED2"/></linearGradient>
      <linearGradient id={`${id}-wood`} x2="0" y2="1"><stop stopColor="#B9784D"/><stop offset="1" stopColor="#815035"/></linearGradient>
    </defs>
    <rect width="800" height="500" fill={`url(#${id}-wall)`}/>
    <path d="M0 35h800M0 405h800" stroke="#D8C8A6" strokeWidth="2" opacity=".6"/>
    {/* A deep, weathered window frame surrounds the quiet central space. */}
    <rect x="123" y="-32" width="554" height="426" rx="9" fill="#789D90" stroke="#496F61" strokeWidth="9"/>
    <rect x="145" y="-12" width="510" height="384" fill={`url(#${id}-sky)`} stroke="#E8EDDC" strokeWidth="9"/>
    <path d="M147 306c52-56 94-27 131-70 33 17 63 19 91 1 60 37 79 7 116 17 49-32 104-11 168 30v86H147Z" fill="#A3C4AD" opacity=".42"/>
    <path d="M151 360q16-77 43-111m-12 79q-29-40-34-68m45 38q21-40 44-45m-48 100q-11-33-35-43M649 360q-17-80-42-118m13 83q29-36 34-61m-43 36q-20-38-42-48m45 99q13-34 36-41" fill="none" stroke="#78A38D" strokeWidth="4" opacity=".4"/>
    <g fill="#8BB19A" opacity=".3"><ellipse cx="174" cy="277" rx="11" ry="24" transform="rotate(-40 174 277)"/><ellipse cx="216" cy="271" rx="10" ry="23" transform="rotate(45 216 271)"/><ellipse cx="628" cy="279" rx="11" ry="24" transform="rotate(40 628 279)"/><ellipse cx="585" cy="271" rx="10" ry="23" transform="rotate(-45 585 271)"/></g>
    <path d="M399-10v382M145 173h510" stroke="#739C8D" strokeWidth="13"/><path d="M405-10v382M145 180h510" stroke="#E3EDDA" strokeWidth="3" opacity=".75"/>
    <path d="M152 20 281-12h90L152 68ZM653 77 456 1h89l108 39Z" fill="#FFF8D9" opacity=".3"/>
    <rect x="113" y="371" width="574" height="16" rx="3" fill="#A1B5A0" stroke="#628478" strokeWidth="4"/><path d="M100 389h600l18 16H82Z" fill="#C28A5D" stroke="#875E43" strokeWidth="4"/>
    {/* Shelf and collected objects sit to the edge of the composition. */}
    <path d="M0 151h116v9H0Z" fill="#AD7951"/><path d="M12 160v18m91-18v18" stroke="#98714E" strokeWidth="4"/>
    <path d="M16 150v-51h15v51m3 0v-60h13v60m3 0v-42h12v42" fill="#D5A66B" stroke="#A36E4A" strokeWidth="2"/><path d="M20 105h8m9-8h7m9 16h7" stroke="#F8E5BF" strokeWidth="2"/>
    <path d="M76 149q-3-13 3-22h18q6 9 3 22Z" fill="#C97856" stroke="#995B43" strokeWidth="2"/><path d="M79 127q9-5 18 0" fill="none" stroke="#F1C7A0" strokeWidth="2"/>
    <path d="M703 220h97v9h-97Z" fill="#AD7951"/><path d="M718 229v18m70-18v18" stroke="#98714E" strokeWidth="4"/>
    <path d="M728 219q-5-13 2-25v-14q7-5 14 0v14q7 12 2 25Z" fill="#EACD9F" stroke="#A57C59" strokeWidth="2"/><path d="M758 219v-38h12v38m3 0v-46h12v46" fill="#83A594" stroke="#658678" strokeWidth="2"/>
    <path d="M0 443q195-15 400 1t400-1v57H0Z" fill="#A66E4A"/><path d="M0 432h800v18H0Z" fill={`url(#${id}-wood)`}/><path d="M0 437h800M0 458q154 7 292 0m220 16q147-7 288 0" stroke="#D59E6F" strokeWidth="2" opacity=".55"/>
    <ellipse cx="400" cy="438" rx="151" ry="13" fill="#664A36" opacity=".19"/>
    <path d="M47 258v52m-26-26h52M742 80v30m-15-15h30" stroke="#E4BA6D" strokeWidth="2" opacity=".7"/>
  </svg>;
}
