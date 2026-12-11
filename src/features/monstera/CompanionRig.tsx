import { useId, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { clampGaze } from './rig'
import type { Emotion } from './types'
import './companion-rig.css'

export type CompanionRigProps = {
  character: 'fred' | 'bella' | 'spike'
  emotion: Emotion
  talking: boolean
  blinking: boolean
  gaze: { x: number; y: number }
  activeLeaf: string | null
  responseKey: number
  paused: boolean
  reducedMotion: boolean
  accessory: boolean
  visitor?: ReactNode
  flyingVisitor?: ReactNode
  onTouch: (part: string) => void
  onGaze: (point: { x: number; y: number }) => void
  locale: 'ru' | 'en'
}

export function CompanionRig({ character, emotion, talking, blinking, gaze, responseKey, paused, reducedMotion, accessory, visitor, flyingVisitor, onTouch, onGaze, locale }: CompanionRigProps) {
  const id = useId().replace(/:/g, '')
  const paint = (name: string) => `url(#${id}-${name})`
  const eyesClosed = blinking || emotion === 'sleeping' || emotion === 'joy' || emotion === 'touch' || emotion === 'laughing'
  const sleep = emotion === 'sleeping' || blinking
  const gx = clampGaze(gaze.x) * 8
  const gy = clampGaze(gaze.y) * 5
  const smiling = emotion !== 'sad' && emotion !== 'annoyed' && emotion !== 'sleeping'
  const speaking = talking || emotion === 'laughing'
  const name = character === 'fred' ? 'Фред' : character === 'bella' ? 'Белла' : 'Спайк'
  const nameAccusative = character === 'fred' ? 'Фреда' : character === 'bella' ? 'Беллу' : 'Спайка'
  const partName: Record<string, string> = { left: 'слева', right: 'справа', hero: 'по центру' }
  function keyboard(event: KeyboardEvent<SVGGElement>, part: string) { if (!paused && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.stopPropagation(); onTouch(part) } }
  function move(event: PointerEvent<SVGSVGElement>) {
    if (paused || event.pointerType === 'touch') return
    const box = event.currentTarget.getBoundingClientRect()
    onGaze({ x: clampGaze((event.clientX - box.left) / box.width * 2 - 1), y: clampGaze((event.clientY - box.top) / box.height * 2 - 1) })
  }
  const accessible = (part: string) => ({ role: 'button' as const, tabIndex: paused ? -1 : 0, 'aria-disabled': paused, 'aria-label': locale === 'ru' ? `Погладить ${nameAccusative} ${partName[part] ?? part}` : `Pet ${character}: ${part}`, onClick: (event: React.MouseEvent<SVGGElement>) => { event.stopPropagation(); if (!paused) onTouch(part) }, onKeyDown: (event: KeyboardEvent<SVGGElement>) => keyboard(event, part) })
  const face = <g className="companion-face" data-testid="face">
    <ellipse cx="225" cy="361" rx="27" ry="16" fill={paint('blush')}/><ellipse cx="375" cy="361" rx="27" ry="16" fill={paint('blush')}/>
    <path d="M226 304 Q243 290 258 304 M342 304 Q360 289 375 304" fill="none" stroke="#5a3019" strokeWidth="7" strokeLinecap="round"/>
    {eyesClosed ? <g fill="none" stroke="#3d2415" strokeWidth="6" strokeLinecap="round"><path d={sleep ? 'M222 336 Q243 353 264 335' : 'M222 340 Q243 318 264 340'}/><path d={sleep ? 'M336 335 Q357 353 378 336' : 'M336 340 Q357 318 378 340'}/></g> : <g data-testid="eyes">
      <ellipse cx="243" cy="336" rx="27" ry="23" fill="#fff9e8" stroke="#57361e" strokeWidth="3"/><ellipse cx="357" cy="336" rx="27" ry="23" fill="#fff9e8" stroke="#57361e" strokeWidth="3"/>
      <g transform={`translate(${gx} ${gy})`} data-testid="pupils"><circle cx="243" cy="339" r="16" fill={paint('iris')}/><circle cx="357" cy="339" r="16" fill={paint('iris')}/><circle cx="243" cy="337" r="8" fill="#23130e"/><circle cx="357" cy="337" r="8" fill="#23130e"/><circle cx="238" cy="331" r="4" fill="white"/><circle cx="352" cy="331" r="4" fill="white"/></g>
    </g>}
    {character === 'fred' && <g data-testid="glasses" fill="none" stroke="#80511c" strokeWidth="6"><circle cx="243" cy="337" r="33"/><circle cx="357" cy="337" r="33"/><path d="M276 334 Q300 322 324 334 M209 328 L197 320 M391 328 L403 320" strokeLinecap="round"/></g>}
    <g className="companion-mouth" data-testid="mouth"><path d={speaking ? 'M275 382 Q300 397 325 382 Q320 413 300 415 Q281 413 275 382Z' : smiling ? 'M275 381 Q300 398 325 381 Q315 400 300 401 Q286 400 275 381Z' : 'M280 391 Q300 379 320 391'} fill={smiling || speaking ? '#60241d' : 'none'} stroke="#542519" strokeWidth="3" strokeLinecap="round"/>{speaking && <path d="M289 408 Q300 400 311 408 Q300 416 289 408Z" fill="#f08a84"/>}</g>
  </g>
  const visitorAnchor = <g data-testid="companion-visitor-anchor" transform="translate(435 310)" pointerEvents="none">{visitor}</g>
  return <svg className="companion-rig" viewBox="0 0 600 650" role="group" aria-label={locale === 'ru' ? `Интерактивное растение ${name}` : `Interactive ${character} plant`} data-testid="character-rig" data-character={character} data-emotion={emotion} data-talking={talking} data-paused={paused} data-reduced-motion={reducedMotion} onPointerMove={move} onPointerLeave={() => onGaze({ x: 0, y: 0 })} onClick={(event) => { if (!paused && !(event.target as Element).closest('[data-part]')) onTouch('hero') }}>
    <defs>
      <radialGradient id={`${id}-leaf`} cx=".3" cy=".25"><stop stopColor="#b9d657"/><stop offset=".45" stopColor="#639b2e"/><stop offset="1" stopColor="#235722"/></radialGradient>
      <radialGradient id={`${id}-pink`} cx=".3" cy=".2"><stop stopColor="#fff2ef"/><stop offset=".3" stopColor="#f9b6d4"/><stop offset=".72" stopColor="#db73a6"/><stop offset="1" stopColor="#a63f72"/></radialGradient>
      <linearGradient id={`${id}-cactus`} x1="0" x2="1" y2=".15"><stop stopColor="#265a25"/><stop offset=".32" stopColor="#79b449"/><stop offset=".6" stopColor="#a6d069"/><stop offset="1" stopColor="#2b6b31"/></linearGradient>
      <linearGradient id={`${id}-pot`} x1="0" x2="1" y2="0"><stop stopColor="#7e3510"/><stop offset=".22" stopColor="#c26a26"/><stop offset=".55" stopColor="#dd913f"/><stop offset="1" stopColor="#81330d"/></linearGradient>
      <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff2c8"/><stop offset="1" stopColor="#c5a26a"/></linearGradient>
      <radialGradient id={`${id}-iris`}><stop stopColor="#54301a"/><stop offset=".65" stopColor="#b96d2c"/><stop offset="1" stopColor="#6a3210"/></radialGradient>
      <radialGradient id={`${id}-blush`}><stop stopColor="#ef8f80" stopOpacity=".8"/><stop offset="1" stopColor="#ef8f80" stopOpacity="0"/></radialGradient>
    </defs>
    <ellipse cx="300" cy="621" rx="193" ry="20" fill="#172c10" opacity=".23"/>
    <g data-testid="soil"><ellipse cx="300" cy="489" rx="176" ry="39" fill={paint('rim')}/><ellipse cx="300" cy="484" rx="157" ry="27" fill="#563617"/>{Array.from({ length: 13 }, (_, i) => <ellipse key={i} cx={170 + 21 * i} cy={481 + i % 3 * 4} rx="10" ry="4" fill={i % 2 ? '#815728' : '#37210e'}/>)}</g>
    {character === 'fred' && <g className="companion-fred" key={responseKey}>
      <g className="companion-stems" fill="none" stroke="#4d7628" strokeWidth="17" strokeLinecap="round"><path d="M275 501 Q237 380 152 257 M325 501 Q367 375 450 261 M300 501 Q302 360 300 244"/></g>
      <g className="companion-fred-left" data-part="left" {...accessible('left')}><path d="M229 319 Q106 323 96 190 Q166 129 239 215 Q264 255 229 319Z" fill={paint('leaf')} stroke="#305c22" strokeWidth="3"/><path d="M112 207 Q182 221 229 309" fill="none" stroke="#d5e486" strokeOpacity=".6" strokeWidth="3"/></g>
      <g className="companion-fred-right" data-part="right" {...accessible('right')}><path d="M371 319 Q494 323 504 190 Q434 129 361 215 Q336 255 371 319Z" fill={paint('leaf')} stroke="#305c22" strokeWidth="3"/><path d="M488 207 Q418 221 371 309" fill="none" stroke="#d5e486" strokeOpacity=".6" strokeWidth="3"/><ellipse cx="435" cy="310" rx="25" ry="8" transform="rotate(-18 435 310)" fill="#75a941" stroke="#4d7b2d" strokeWidth="2"/>{visitorAnchor}</g>
      <g className="companion-fred-crown" fill={paint('leaf')} stroke="#315d21" strokeWidth="3">
        <ellipse cx="219" cy="211" rx="53" ry="83" transform="rotate(-42 219 211)"/><ellipse cx="274" cy="180" rx="44" ry="85" transform="rotate(-14 274 180)"/><ellipse cx="330" cy="180" rx="44" ry="85" transform="rotate(14 330 180)"/><ellipse cx="383" cy="211" rx="53" ry="83" transform="rotate(42 383 211)"/>
        <path d="M183 172 Q216 190 243 246 M258 114 Q272 165 282 226 M342 114 Q329 165 320 226 M420 172 Q384 194 360 247" fill="none" stroke="#dbe99b" strokeOpacity=".6" strokeWidth="3" strokeLinecap="round"/>
      </g>
      <g className="companion-fred-head" data-part="hero" {...accessible('hero')}><path d="M300 470 Q175 436 174 320 Q172 224 230 193 Q269 174 300 214 Q334 174 372 193 Q429 224 426 320 Q425 436 300 470Z" fill={paint('leaf')} stroke="#315d21" strokeWidth="4"/><path d="M300 219 Q301 253 300 280" fill="none" stroke="#d7e49a" strokeOpacity=".6" strokeWidth="3"/>{face}{accessory && <path data-testid="accessory" d="M240 213 Q300 176 360 213 L354 232 Q300 218 246 232Z" fill="#d6a65f" stroke="#88531e" strokeWidth="4"/>}</g>
    </g>}
    {character === 'bella' && <g className="companion-bella" key={responseKey}>
      <path d="M300 506 Q299 438 300 380" fill="none" stroke="#56823d" strokeWidth="23" strokeLinecap="round"/>
      <g className="companion-bella-leaves" fill={paint('leaf')} stroke="#386c30" strokeWidth="3"><path d="M297 498 Q199 510 154 436 Q247 425 297 483Z"/><path d="M303 498 Q401 510 446 436 Q353 425 303 483Z"/></g>
      <g className="companion-bella-petal-left" data-part="left" {...accessible('left')}><ellipse cx="219" cy="301" rx="82" ry="101" transform="rotate(-40 219 301)" fill={paint('pink')} stroke="#b95382" strokeWidth="3"/></g>
      <g className="companion-bella-petal-right" data-part="right" {...accessible('right')}><ellipse cx="381" cy="301" rx="82" ry="101" transform="rotate(40 381 301)" fill={paint('pink')} stroke="#b95382" strokeWidth="3"/>{visitorAnchor}</g>
      <g className="companion-bella-top"><ellipse cx="300" cy="224" rx="86" ry="91" fill={paint('pink')} stroke="#b95382" strokeWidth="3"/></g>
      <g className="companion-bella-head" data-part="hero" {...accessible('hero')}><path d="M300 447 Q195 435 191 342 Q188 271 235 249 Q272 232 300 258 Q330 232 365 249 Q412 271 409 342 Q405 435 300 447Z" fill={paint('pink')} stroke="#be648f" strokeWidth="3"/>{face}{accessory && <g data-testid="accessory" fill="#e9b345" stroke="#a36b22" strokeWidth="3"><path d="M260 239 L269 210 L287 229 L300 204 L313 229 L331 210 L340 239Z"/><circle cx="300" cy="225" r="5" fill="#fff3bf"/></g>}</g>
    </g>}
    {character === 'spike' && <g className="companion-spike" key={responseKey}>
      <g className="companion-spike-arm-left" data-part="left" {...accessible('left')}><path d="M230 440 Q153 452 154 383 L154 346 Q155 321 176 321 Q197 321 197 345 L197 380 Q196 399 230 392Z" fill={paint('cactus')} stroke="#326f32" strokeWidth="5"/><path d="M177 342 L177 388" stroke="#d1e89b" strokeOpacity=".5" strokeWidth="4" strokeLinecap="round"/></g>
      <g className="companion-spike-arm-right" data-part="right" {...accessible('right')}><path d="M370 440 Q447 452 446 383 L446 346 Q445 321 424 321 Q403 321 403 345 L403 380 Q404 399 370 392Z" fill={paint('cactus')} stroke="#326f32" strokeWidth="5"/><path d="M423 342 L423 388" stroke="#d1e89b" strokeOpacity=".5" strokeWidth="4" strokeLinecap="round"/><ellipse cx="435" cy="316" rx="19" ry="9" fill={paint('cactus')} stroke="#326f32" strokeWidth="3"/>{visitorAnchor}</g>
      <g className="companion-spike-body" data-part="hero" {...accessible('hero')}><path d="M199 467 Q182 403 193 292 Q202 211 300 207 Q398 211 407 292 Q418 403 401 467 Q387 503 300 504 Q213 503 199 467Z" fill={paint('cactus')} stroke="#326c2d" strokeWidth="5"/><path d="M237 251 Q219 363 239 472 M363 251 Q381 363 361 472 M300 224 L300 284 M300 421 L300 485" fill="none" stroke="#447f35" strokeOpacity=".55" strokeWidth="5"/><g fill="#e2edb3" opacity=".8">{[0, 1, 2].map((n) => <g key={n}><path d={`M${215+n*83} 270 l-5 -8 m5 8 5 -8 M${215+n*83} 433 l-5 -8 m5 8 5 -8`} fill="none" stroke="#e2edb3" strokeWidth="3" strokeLinecap="round"/></g>)}</g>{face}
        <g className="companion-spike-flower" fill="#ee773d" stroke="#b74a27" strokeWidth="3"><ellipse cx="276" cy="209" rx="21" ry="31" transform="rotate(-38 276 209)"/><ellipse cx="324" cy="209" rx="21" ry="31" transform="rotate(38 324 209)"/><ellipse cx="300" cy="195" rx="19" ry="30"/><circle cx="300" cy="218" r="17" fill="#f6ca54"/></g>{accessory && <path data-testid="accessory" d="M260 245 Q300 230 340 245 L337 257 Q300 247 263 257Z" fill="#dbad65" stroke="#945924" strokeWidth="3"/>}</g>
    </g>}
    <g data-testid="pot" role="button" tabIndex={paused ? -1 : 0} aria-disabled={paused} aria-label={locale === 'ru' ? `Погладить ${nameAccusative} по горшку` : `Pet ${character} on the pot`} onKeyDown={(event) => keyboard(event, 'hero')}><path d="M130 492 Q300 535 470 492 Q467 601 412 616 Q300 642 188 616 Q133 601 130 492Z" fill={paint('pot')} stroke="#7c3912" strokeWidth="4"/><path d="M129 486 Q300 533 471 486 L468 510 Q300 554 132 510Z" fill={paint('rim')} stroke="#b6945e" strokeWidth="3"/><path d="M144 492 Q300 532 456 492" fill="none" stroke="#fff7d5" strokeWidth="4" opacity=".7"/><path d="M300 577 Q300 551 276 548 Q279 565 299 566 M300 577 Q300 551 324 548 Q321 565 301 566" fill="#e8d899" stroke="#a18b4e" strokeWidth="3"/></g>
    {flyingVisitor && <g data-testid="companion-flying-visitor" pointerEvents="none">{flyingVisitor}</g>}
  </svg>
}

