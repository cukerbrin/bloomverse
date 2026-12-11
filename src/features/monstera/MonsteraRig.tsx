import { useId, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { MONSTERA_LEAVES, MONSTERA_VIEWBOX, MONSTERA_VISITOR_ANCHOR, clampGaze } from './rig'
import type { Emotion } from './types'
import './rig.css'

const leafNames = {
  'rear-left': ['заднего левого', 'back left'], 'rear-right': ['заднего правого', 'back right'],
  hero: ['центрального', 'center'], 'front-left': ['переднего левого', 'front left'], 'front-right': ['переднего правого', 'front right'],
} as const

type Props = {
  touchLabel?: string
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
  onTouch: (leafId: string) => void
  onGaze: (point: { x: number; y: number }) => void
  locale: 'ru' | 'en'
}

export function MonsteraRig({ emotion, talking, blinking, gaze, activeLeaf, responseKey, paused, reducedMotion, accessory, visitor, flyingVisitor, onTouch, onGaze, locale, touchLabel }: Props) {
  const id = useId().replace(/:/g, '')
  const color = (name: string) => `url(#${id}-${name})`
  const sleepy = emotion === 'sleeping' || blinking
  const happy = emotion === 'joy' || emotion === 'laughing' || emotion === 'greeting' || emotion === 'touch' || emotion === 'new-leaf'
  const affection = emotion === 'joy' || emotion === 'touch' || emotion === 'laughing'
  const down = emotion === 'sad' || emotion === 'sleeping'
  const gx = clampGaze(gaze.x) * 8
  const gy = clampGaze(gaze.y) * 5
  const mouth = emotion === 'surprised' ? 'M288 382 Q300 374 312 382 Q318 399 301 404 Q283 400 288 382Z' : emotion === 'annoyed' ? 'M274 388 Q298 391 327 380 Q319 394 295 395 Q281 394 274 388Z' : down ? 'M276 385 Q300 373 324 385 Q300 380 276 385Z' : talking || emotion === 'laughing' ? 'M267 379 Q300 397 333 378 Q327 418 301 420 Q277 417 267 379Z' : 'M273 382 Q301 398 330 379 Q320 402 301 403 Q284 402 273 382Z'
  function move(event: PointerEvent<SVGSVGElement>) {
    if (paused || event.pointerType === 'touch') return
    const rect = event.currentTarget.getBoundingClientRect()
    onGaze({ x: clampGaze((event.clientX - rect.left) / rect.width * 2 - 1), y: clampGaze((event.clientY - rect.top) / rect.height * 2 - 1) })
  }
  function key(event: KeyboardEvent<SVGGElement>, leaf: string) {
    if (!paused && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onTouch(leaf) }
  }
  return <svg className="monstera-rig" viewBox={MONSTERA_VIEWBOX} role="group" aria-label={locale === 'ru' ? 'Интерактивная монстера' : 'Interactive monstera'} data-emotion={emotion} data-talking={talking} data-paused={paused} data-reduced-motion={reducedMotion} onPointerMove={move} onPointerLeave={() => onGaze({ x: 0, y: 0 })} onClick={(event) => { if (!paused && !(event.target as Element).closest('[data-leaf]')) onTouch('hero') }}>
    <defs>
      <linearGradient id={`${id}-stem`} x1="0" x2="1" y2="0"><stop stopColor="#173f0c"/><stop offset=".4" stopColor="#709c20"/><stop offset=".7" stopColor="#a0b934"/><stop offset="1" stopColor="#315c0d"/></linearGradient>
      <linearGradient id={`${id}-pot`} x1="0" x2="1" y2=".35"><stop stopColor="#773209"/><stop offset=".18" stopColor="#b85a15"/><stop offset=".48" stopColor="#d57c23"/><stop offset=".74" stopColor="#b65a13"/><stop offset="1" stopColor="#6d2a08"/></linearGradient>
      <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff1bd"/><stop offset=".5" stopColor="#edd49a"/><stop offset="1" stopColor="#b9904e"/></linearGradient>
      <radialGradient id={`${id}-iris`}><stop stopColor="#4b1b08"/><stop offset=".55" stopColor="#a45310"/><stop offset=".82" stopColor="#e7a536"/><stop offset="1" stopColor="#66300b"/></radialGradient>
      <radialGradient id={`${id}-blush`}><stop stopColor="#f59059" stopOpacity=".75"/><stop offset="1" stopColor="#f59059" stopOpacity="0"/></radialGradient>
      <radialGradient id={`${id}-soil`}><stop stopColor="#765021"/><stop offset="1" stopColor="#291607"/></radialGradient>
      <filter id={`${id}-shadow`} x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="5"/></filter>
      <clipPath id={`${id}-eye-left`}><path d="M215 337 Q240 310 267 335 Q261 361 241 362 Q221 361 215 337Z"/></clipPath>
      <clipPath id={`${id}-eye-right`}><path d="M333 335 Q359 309 385 333 Q379 359 360 360 Q339 360 333 335Z"/></clipPath>
    </defs>
    <ellipse cx="300" cy="620" rx="200" ry="22" fill="#182b0d" opacity=".3" filter={color('shadow')}/>
    <g data-testid="soil"><ellipse cx="300" cy="492" rx="180" ry="41" fill={color('rim')}/><ellipse cx="300" cy="486" rx="160" ry="29" fill={color('soil')}/>{Array.from({ length: 15 }, (_, i) => <ellipse key={i} cx={160 + i * 20} cy={482 + (i % 3) * 5} rx="12" ry="5" fill={i % 2 ? '#563012' : '#7e4a1b'}/>)}</g>
    <g key={responseKey} className="monstera-stems" data-testid="stems" fill="none" stroke={color('stem')} strokeLinecap="round">
      <path d="M264 506 Q242 351 116 266" strokeWidth="22"/><path d="M338 506 Q361 352 487 271" strokeWidth="22"/><path d="M300 508 Q296 433 300 371" strokeWidth="26"/><path d="M241 510 Q185 464 91 479" strokeWidth="19"/><path d="M360 510 Q413 464 510 479" strokeWidth="19"/>
    </g>
    {MONSTERA_LEAVES.map((leaf) => {
      const style = { '--pivot-x': `${leaf.pivot[0]}px`, '--pivot-y': `${leaf.pivot[1]}px`, '--phase': `${leaf.phase}s` } as CSSProperties
      const isHero = leaf.id === 'hero'
      return <g key={leaf.id} className={`monstera-leaf monstera-leaf-${leaf.id}`} style={style} data-testid={`leaf-${leaf.id}`} data-leaf={leaf.id} data-active={activeLeaf === leaf.id} role="button" tabIndex={paused ? -1 : 0} aria-disabled={paused} aria-label={leaf.id === 'hero' && touchLabel ? touchLabel : locale === 'ru' ? `Коснуться ${leafNames[leaf.id][0]} листа` : `Touch ${leafNames[leaf.id][1]} leaf`} onClick={() => { if (!paused) onTouch(leaf.id) }} onKeyDown={(event) => key(event, leaf.id)}>
        <g key={responseKey} className="monstera-leaf-response" data-testid={`response-${leaf.id}`}><g className={isHero ? "monstera-hero-breath" : undefined}>
        <image href={isHero ? '/monstera/hero-leaf.png' : '/monstera/foliage-leaf.png'} x={leaf.x} y={leaf.y} width={leaf.width} height={leaf.width} transform={leaf.id.endsWith('right') ? `translate(${leaf.x * 2 + leaf.width} 0) scale(-1 1)` : undefined} preserveAspectRatio="xMidYMid meet"/>
        {isHero && <g className="monstera-face" data-testid="face">
          <ellipse cx="211" cy="377" rx="30" ry="17" fill={color('blush')}/><ellipse cx="390" cy="375" rx="30" ry="17" fill={color('blush')}/>
          <g className="monstera-brows" data-testid="brows" fill="#47200c" stroke="#683611" strokeWidth="2"><path d={down ? 'M216 307 Q237 297 260 309 Q242 303 218 315Z' : 'M214 310 Q231 287 255 298 Q262 301 263 308 Q239 299 214 315Z'}/><path d={down ? 'M336 309 Q357 297 383 308 L382 315 Q359 303 338 315Z' : 'M335 303 Q351 279 374 291 Q382 294 384 303 Q358 294 335 309Z'}/></g>
          <g data-testid="eyes" className="monstera-eyes">
            {sleepy || affection ? <g className="monstera-closed-eyes" fill="none" stroke="#35200d" strokeWidth="5" strokeLinecap="round">
              <path data-testid="upper-lid-left" d={sleepy ? 'M211 340 Q239 361 271 338' : 'M211 343 Q240 318 271 342'}/><path data-testid="lower-lid-left" d="M216 343 l-5 3 M266 342 l5 3" strokeWidth="2.5"/>
              <path data-testid="upper-lid-right" d={sleepy ? 'M329 338 Q358 360 390 337' : 'M329 342 Q359 316 390 340'}/><path data-testid="lower-lid-right" d="M333 341 l-5 3 M385 340 l5 3" strokeWidth="2.5"/>
            </g> : <>
              <g transform="translate(242 340) scale(1.2) translate(-242 -340)">
                <path d="M215 337 Q240 310 267 335 Q261 361 241 362 Q221 361 215 337Z" fill="#fff4d6" stroke="#3b230d" strokeWidth="3"/>
                <g clipPath={color('eye-left')}><g transform={`translate(${gx} ${gy})`} data-testid="pupil-left"><circle cx="242" cy="340" r="18" fill={color('iris')}/><circle cx="242" cy="339" r="9" fill="#251008"/><circle cx="237" cy="332" r="4" fill="#fffbe9"/><circle cx="248" cy="346" r="1.8" fill="#ffd990"/></g></g>
                <path className="monstera-upper-lid" data-testid="upper-lid-left" d={happy ? 'M214 336 Q240 309 268 335 Q242 324 214 340Z' : 'M214 335 Q240 310 268 335 L266 342 Q241 337 214 340Z'} fill="#609c14" stroke="#315a0c" strokeWidth="2"/>
                <path data-testid="lower-lid-left" d="M216 350 Q240 369 265 350" fill="none" stroke="#427b0d" strokeWidth="4" strokeLinecap="round"/>
              </g>
              <g transform="translate(360 338) scale(1.2) translate(-360 -338)">
                <path d="M333 335 Q359 309 385 333 Q379 359 360 360 Q339 360 333 335Z" fill="#fff4d6" stroke="#3b230d" strokeWidth="3"/>
                <g clipPath={color('eye-right')}><g transform={`translate(${gx} ${gy})`} data-testid="pupil-right"><circle cx="360" cy="338" r="18" fill={color('iris')}/><circle cx="360" cy="337" r="9" fill="#251008"/><circle cx="355" cy="330" r="4" fill="#fffbe9"/><circle cx="366" cy="344" r="1.8" fill="#ffd990"/></g></g>
                <path className="monstera-upper-lid" data-testid="upper-lid-right" d={happy ? 'M332 334 Q359 307 386 333 Q358 323 332 338Z' : 'M332 334 Q359 309 386 333 L384 339 Q359 334 332 339Z'} fill="#609c14" stroke="#315a0c" strokeWidth="2"/>
                <path data-testid="lower-lid-right" d="M334 349 Q359 368 384 348" fill="none" stroke="#427b0d" strokeWidth="4" strokeLinecap="round"/>
              </g>
            </>}
          </g>
          <g className="monstera-mouth" data-testid="mouth"><path d={mouth} fill="#4a160f" stroke="#54210c" strokeWidth="2.5" strokeLinejoin="round"/>{(talking || emotion === 'laughing') && <path d="M286 410 Q300 397 316 411 Q302 423 286 410Z" fill="#ed726c"/>}</g>
        </g>}
        {isHero && affection && <g className="monstera-affection-hearts" data-testid="affection-hearts" aria-hidden="true" fill="#ffb49d" stroke="#a74937" strokeWidth="1.5"><path d="M192 315 C182 307 179 301 183 297 C187 293 192 296 194 299 C197 295 203 294 206 299 C209 305 201 311 192 315Z"/><path d="M410 298 C402 292 400 287 403 284 C406 281 410 283 412 286 C415 282 419 282 422 286 C424 290 418 295 410 298Z"/></g>}
        {isHero && accessory && <g data-testid="accessory" className="monstera-accessory"><path d="M263 223 Q296 193 332 218 L340 235 Q300 226 255 238Z" fill="#b66b21" stroke="#7c4216" strokeWidth="3"/><path d="M250 237 Q300 224 346 235 Q337 246 262 247Z" fill="#e4b666" stroke="#8e581f" strokeWidth="3"/><path d="M273 224 Q298 218 325 222" fill="none" stroke="#f5d394" strokeWidth="4"/></g>}
        {isHero && visitor && <g data-testid="monstera-visitor-anchor" transform={`translate(${MONSTERA_VISITOR_ANCHOR.x} ${MONSTERA_VISITOR_ANCHOR.y})`} pointerEvents="none">{visitor}</g>}
        <rect className="monstera-hit" x={isHero ? 205 : leaf.x + leaf.width * .22} y={isHero ? 250 : leaf.y + leaf.width * .22} width={isHero ? 190 : leaf.width * .56} height={isHero ? 180 : leaf.width * .56} rx="35" fill="transparent" />
        </g></g>
      </g>
    })}
    <g data-testid="pot" role="button" tabIndex={paused ? -1 : 0} aria-disabled={paused} aria-label={locale === 'ru' ? 'Погладить Монти по горшку' : 'Pet Monti on the pot'} onKeyDown={(event) => key(event, 'hero')}><path d="M131 494 Q300 540 470 494 Q466 600 413 615 Q300 644 188 615 Q137 600 131 494Z" fill={color('pot')} stroke="#783507" strokeWidth="4"/><path d="M143 524 Q151 586 182 599" fill="none" stroke="#f6bd6e" strokeOpacity=".48" strokeWidth="8" strokeLinecap="round"/><path d="M129 487 Q300 533 471 487 L468 510 Q300 555 132 510Z" fill={color('rim')} stroke="#b68b4e" strokeWidth="3"/><path d="M140 492 Q300 534 460 492" fill="none" stroke="#fff4c9" strokeOpacity=".8" strokeWidth="4"/><g transform="translate(300 554)" fill="#e6d994" stroke="#96843d" strokeWidth="2"><path d="M0 29 Q-1 2 -27 -6 Q-29 12 -2 17 M0 29 Q0 0 27 -9 Q29 10 2 15"/><path d="M0 29 Q0 12 0 7" fill="none" strokeWidth="5" strokeLinecap="round"/></g></g>
    {flyingVisitor && <g data-testid="monstera-flying-visitor" pointerEvents="none">{flyingVisitor}</g>}
  </svg>
}
