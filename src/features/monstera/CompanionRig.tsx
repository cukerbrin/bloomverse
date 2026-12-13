import { useId, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { clampGaze } from './rig'
import type { Emotion } from './types'
import { ORIGINAL_VISITOR_ANCHORS, type CompanionCharacter } from './originalRig'
import './companion-rig.css'
import { CompanionFace } from './CompanionFace'

export type CompanionRigProps = {
  touchLabel?: string
  character: CompanionCharacter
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

const names = {
  gera: ['Гера', 'Геру'],
  sana: ['Сана', 'Сану'],
  ivy: ['Айви', 'Айви'],
  zizi: ['Зизи', 'Зизи'],
  lily: ['Лили', 'Лили'],
  arlo: ['Арло', 'Арло'],
  curly: ['Кудряш', 'Кудряша'],
  fred: ['Фред', 'Фреда'], bella: ['Белла', 'Беллу'], spike: ['Спайк', 'Спайка'] } as const
// Masks follow the front of the original pot/base. A small overlap hides the joint during motion.
// Trace the top edge of each pot, including the bow tie, scarf and trailing vines.
const seams = {
  gera: 'H149 Q297 462 439 437 H600',
  sana: 'H174 Q298 466 420 438 H600',
  ivy: 'H138 Q264 407 355 397 L419 393 H600',
  zizi: 'H157 L210 410 Q214 355 270 398 Q294 385 318 398 Q376 355 377 410 L437 405 H600',
  lily: 'H178 Q290 485 398 451 H600',
  arlo: 'H133 Q246 376 365 356 L439 357 H600',
  curly: 'H162 Q300 443 411 420 H600',
}
const topClips = {
  gera: `M0 0 V437 ${seams.gera} V0 Z`,
  sana: `M0 0 V438 ${seams.sana} V0 Z`,
  ivy: `M0 0 V393 ${seams.ivy} V0 Z`,
  zizi: `M0 0 V405 ${seams.zizi} V0 Z`,
  lily: `M0 0 V451 ${seams.lily} V0 Z`,
  arlo: `M0 0 V357 ${seams.arlo} V0 Z`,
  curly: `M0 0 V420 ${seams.curly} V0 Z`,
  fred: 'M0 0 H600 V386 H440 Q300 421 150 386 H0 Z',
  bella: 'M0 0 H600 V466 H0 Z',
  spike: 'M0 0 H600 V370 H445 Q300 418 155 370 H0 Z',
} as const
const bottomClips = {
  gera: `M0 650 V437 ${seams.gera} V650 Z`,
  sana: `M0 650 V438 ${seams.sana} V650 Z`,
  ivy: `M0 650 V393 ${seams.ivy} V650 Z`,
  zizi: `M0 650 V405 ${seams.zizi} V650 Z`,
  lily: `M0 650 V451 ${seams.lily} V650 Z`,
  arlo: `M0 650 V357 ${seams.arlo} V650 Z`,
  curly: `M0 650 V420 ${seams.curly} V650 Z`,
  fred: 'M0 383 H150 Q300 418 440 383 H600 V650 H0 Z',
  bella: 'M0 462 H600 V650 H0 Z',
  spike: 'M0 367 H155 Q300 415 445 367 H600 V650 H0 Z',
} as const

// Each companion has a different visual cue, even when dialogue is muted.
function Signature({ character }: { character: CompanionCharacter }) {
  switch (character) {
    case 'gera': return <g fill="#e93f3a">{[0,72,144,216,288].map(a => <ellipse key={a} transform={`rotate(${a})`} cy="-10" rx="8" ry="11"/>)}<circle r="6" fill="#ffcd53"/></g>
    case 'sana': return <path fill="#ff953c" d="M0 -22 L6 -9 L12 -13 L10 -1 L21 -5 L17 1 L21 6 L4 10 L1 19 L-1 19 L-2 10 L-21 6 L-17 1 L-21 -5 L-10 -1 L-12 -13 L-6 -9 Z"/>
    case 'ivy': return <path fill="#ff5973" d="M0 16 C-36 -7 -10 -25 0 -10 C11 -26 35 -7 0 16Z"/>
    case 'zizi': return <g transform="rotate(-24)"><path fill="#ffc458" d="M-20 -11 H20 V-4 A4 4 0 0 0 20 4 V11 H-20 V4 A4 4 0 0 0 -20 -4 Z"/><path stroke="#8f4522" strokeWidth="2" d="M8 -9 V9 M-12 -3 H2 M-12 3 H-3"/></g>
    case 'lily': return <path fill="#b897ff" d="M-9 -13 L14 -19 V6 C14 14 0 18 0 10 Q0 3 9 3 V-10 L-4 -7 V12 C-4 20 -19 22 -19 15 Q-19 8 -9 8 Z"/>
    case 'arlo': return <g transform="rotate(26)"><circle r="16" fill="#2d9199"/><path fill="#ffe088" d="M0 -21 L5 0 L0 21 L-5 0 Z"/></g>
    case 'curly': return <g fill="#36cfbf"><path d="M-16 -17 Q-3 -7 4 -17 Q6 -6 17 -5 Q8 0 14 13 Q3 7 0 18 Q-3 6 -17 11 Q-7 1 -16 -17Z"/><circle cx="17" cy="-14" r="4" fill="#ff6886"/></g>
    default: return null
  }
}

export function CompanionRig({ character, emotion, talking, blinking, gaze, responseKey, paused, reducedMotion, accessory, visitor, flyingVisitor, onTouch, onGaze, locale, touchLabel }: CompanionRigProps) {
  const id = useId().replace(/:/g, '')
  const image = `/greenhouse/${character}.png`
  const anchor = ORIGINAL_VISITOR_ANCHORS[character]
  const [name, accusative] = names[character]
  const sleeping = emotion === 'sleeping'
  const affection = emotion === 'joy' || emotion === 'touch' || emotion === 'laughing'
  function keyboard(event: KeyboardEvent<SVGGElement>) {
    if (!paused && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.stopPropagation(); onTouch('hero') }
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    if (paused || event.pointerType === 'touch') return
    const box = event.currentTarget.getBoundingClientRect()
    onGaze({ x: clampGaze((event.clientX - box.left) / box.width * 2 - 1), y: clampGaze((event.clientY - box.top) / box.height * 2 - 1) })
  }
  return <svg className="companion-rig" viewBox="0 0 600 650" role="group" aria-label={locale === 'ru' ? `Интерактивное растение ${name}` : `Interactive ${character} plant`} data-testid="character-rig" data-character={character} data-art-source={image} data-emotion={emotion} data-talking={talking} data-blinking={blinking} data-paused={paused} data-reduced-motion={reducedMotion} onPointerMove={move} onPointerLeave={() => onGaze({ x: 0, y: 0 })} onClick={(event) => { if (!paused && !(event.target as Element).closest('[data-part]')) onTouch('hero') }}>
    <defs><clipPath id={`${id}-top`}><path d={topClips[character]}/></clipPath><clipPath id={`${id}-base`}><path d={bottomClips[character]} transform={character in seams ? 'translate(0 -3)' : undefined}/></clipPath></defs>
    {character in seams && <ellipse cx="300" cy={character === 'zizi' ? 595 : 610} rx="138" ry="14" fill="#2c1205" opacity=".44" style={{filter:'blur(8px)'}}/>}
    <g key={responseKey} className={`companion-${character}-head ${character === 'spike' ? 'companion-spike-body' : ''} companion-articulated`} data-part="hero" role="button" tabIndex={paused ? -1 : 0} aria-disabled={paused} aria-label={touchLabel ?? (locale === 'ru' ? `Погладить ${accusative} по центру` : `Pet ${character} in the center`)} onKeyDown={keyboard} onClick={(event) => { event.stopPropagation(); if (!paused) onTouch('hero') }}>
      <image data-testid="original-art" href={image} x="0" y="25" width="600" height="600" clipPath={`url(#${id}-top)`} />
      <CompanionFace character={character} emotion={emotion} blinking={blinking} talking={talking} gaze={gaze} reducedMotion={reducedMotion}/>
      {visitor && <g data-testid="companion-visitor-anchor" transform={`translate(${anchor.x} ${anchor.y})`} pointerEvents="none">{visitor}</g>}
      {sleeping && <g className="companion-sleep-marks" aria-hidden="true" fill="#fff4cc" stroke="#506f3a" strokeWidth="1" paintOrder="stroke" fontFamily="serif" fontWeight="bold"><text x="458" y="110" fontSize="35">z</text><text x="485" y="82" fontSize="26">z</text></g>}
      {affection && character in seams && <g className="companion-signature" aria-hidden="true" pointerEvents="none" stroke="#fff4c4" strokeWidth="2.5" strokeLinejoin="round">
        <g transform="translate(88 262)"><g><Signature character={character}/></g></g>
        <g transform="translate(516 210) scale(.76)"><g><Signature character={character}/></g></g>
      </g>}
      {affection && !(character in seams) && <g className="companion-hearts" aria-hidden="true" fill="#ffc1ad" stroke="#a4513e" strokeWidth="1.5"><path d="M126 213 C116 205 113 199 117 195 C121 191 126 194 128 197 C131 193 137 192 140 197 C143 203 135 209 126 213Z"/><path d="M470 273 C462 267 460 262 463 259 C466 256 470 258 472 261 C475 257 479 257 482 261 C484 265 478 270 470 273Z"/></g>}
    </g>
    <g data-testid="pot" role="button" tabIndex={paused ? -1 : 0} aria-disabled={paused} aria-label={locale === 'ru' ? `Погладить ${accusative} по горшку` : `Pet ${character} on the pot`} onKeyDown={keyboard} clipPath={`url(#${id}-base)`}><image href={image} x="0" y="25" width="600" height="600" /></g>
    {accessory && <g data-testid="accessory" aria-label={locale === 'ru' ? 'Украшение' : 'Accessory'} transform={character === 'bella' ? 'translate(322 505)' : 'translate(350 465)'}><circle r="16" fill="#f4d275" stroke="#a36927" strokeWidth="3"/><path d="M0 -10 L3 -3 L10 -3 L5 2 L7 9 L0 5 L-7 9 L-5 2 L-10 -3 L-3 -3Z" fill="#fff0ab"/></g>}
    {flyingVisitor && <g data-testid="companion-flying-visitor" pointerEvents="none">{flyingVisitor}</g>}
  </svg>
}
