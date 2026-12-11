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

const names = { fred: ['Фред', 'Фреда'], bella: ['Белла', 'Беллу'], spike: ['Спайк', 'Спайка'] } as const
// Masks follow the front of the original pot/base. A small overlap hides the joint during motion.
const topClips = {
  fred: 'M0 0 H600 V386 H440 Q300 421 150 386 H0 Z',
  bella: 'M0 0 H600 V466 H0 Z',
  spike: 'M0 0 H600 V370 H445 Q300 418 155 370 H0 Z',
} as const
const bottomClips = {
  fred: 'M0 383 H150 Q300 418 440 383 H600 V650 H0 Z',
  bella: 'M0 462 H600 V650 H0 Z',
  spike: 'M0 367 H155 Q300 415 445 367 H600 V650 H0 Z',
} as const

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
    <defs><clipPath id={`${id}-top`}><path d={topClips[character]}/></clipPath><clipPath id={`${id}-base`}><path d={bottomClips[character]}/></clipPath></defs>
    <g key={responseKey} className={`companion-${character}-head ${character === 'spike' ? 'companion-spike-body' : ''} companion-articulated`} data-part="hero" role="button" tabIndex={paused ? -1 : 0} aria-disabled={paused} aria-label={touchLabel ?? (locale === 'ru' ? `Погладить ${accusative} по центру` : `Pet ${character} in the center`)} onKeyDown={keyboard} onClick={(event) => { event.stopPropagation(); if (!paused) onTouch('hero') }}>
      <image data-testid="original-art" href={image} x="0" y="25" width="600" height="600" clipPath={`url(#${id}-top)`} />
      <CompanionFace character={character} emotion={emotion} blinking={blinking} talking={talking} gaze={gaze} reducedMotion={reducedMotion}/>
      {visitor && <g data-testid="companion-visitor-anchor" transform={`translate(${anchor.x} ${anchor.y})`} pointerEvents="none">{visitor}</g>}
      {sleeping && <g className="companion-sleep-marks" aria-hidden="true" fill="#fff4cc" stroke="#506f3a" strokeWidth="1" paintOrder="stroke" fontFamily="serif" fontWeight="bold"><text x="458" y="110" fontSize="35">z</text><text x="485" y="82" fontSize="26">z</text></g>}
      {affection && <g className="companion-hearts" aria-hidden="true" fill="#ffc1ad" stroke="#a4513e" strokeWidth="1.5"><path d="M126 213 C116 205 113 199 117 195 C121 191 126 194 128 197 C131 193 137 192 140 197 C143 203 135 209 126 213Z"/><path d="M470 273 C462 267 460 262 463 259 C466 256 470 258 472 261 C475 257 479 257 482 261 C484 265 478 270 470 273Z"/></g>}
    </g>
    <g data-testid="pot" role="button" tabIndex={paused ? -1 : 0} aria-disabled={paused} aria-label={locale === 'ru' ? `Погладить ${accusative} по горшку` : `Pet ${character} on the pot`} onKeyDown={keyboard} clipPath={`url(#${id}-base)`}><image href={image} x="0" y="25" width="600" height="600" /></g>
    {accessory && <g data-testid="accessory" aria-label={locale === 'ru' ? 'Украшение' : 'Accessory'} transform={character === 'bella' ? 'translate(322 505)' : 'translate(350 465)'}><circle r="16" fill="#f4d275" stroke="#a36927" strokeWidth="3"/><path d="M0 -10 L3 -3 L10 -3 L5 2 L7 9 L0 5 L-7 9 L-5 2 L-10 -3 L-3 -3Z" fill="#fff0ab"/></g>}
    {flyingVisitor && <g data-testid="companion-flying-visitor" pointerEvents="none">{flyingVisitor}</g>}
  </svg>
}
