import { useId, useState, type CSSProperties } from 'react'
import type { CompanionCharacter } from './originalRig'
import type { Emotion, Gaze } from './types'

type Feature = { x: number; y: number; rx: number; ry: number; skin: [string, string, string] }
// The new portraits were registered on the same 480px squares used for widget art.
function landmark(x: number, y: number, rx: number, ry: number, skin: Feature['skin']): Feature {
  return { x: x * 1.25, y: 25 + y * 1.25, rx: rx * 1.25, ry: ry * 1.25, skin }
}
// Landmarks were measured on a 1280px review canvas. Source PNGs are 1254px square.
const faces: Record<CompanionCharacter, { eyes: [Feature, Feature]; mouth: Feature }> = {
  sana: {
    eyes: [landmark(212, 224, 24, 13, ['#9dad1a','#c9d034','#d8c935']), landmark(273, 224, 23, 13, ['#abb61e','#d8db41','#d6c739'])],
    mouth: landmark(249, 254, 16, 7, ['#b8c423','#cdca25','#acab27']),
  },
  ivy: {
    eyes: [landmark(169, 196, 45, 35, ['#d8b526','#ffde37','#f6b74d']), landmark(283, 210, 35, 15, ['#ebbe25','#ffe54e','#ffcc54'])],
    mouth: landmark(234, 250, 30, 26, ['#ffe35d','#ffdf4c','#fedd66']),
  },
  zizi: {
    eyes: [landmark(220, 198, 17, 9, ['#ab952d','#c3b33c','#d2bf49']), landmark(266, 197, 15, 9, ['#b9a831','#c9b949','#d2c449'])],
    mouth: landmark(242, 256, 23, 17, ['#a39621','#b9a52d','#b6a331']),
  },
  lily: {
    eyes: [landmark(222, 169, 41, 24, ['#ffe1cc','#fff1e4','#fecbbd']), landmark(311, 152, 32, 26, ['#ffebd9','#fff8f0','#f9c3ba'])],
    mouth: landmark(278, 195, 16, 12, ['#ffefed','#ffdddc','#ffdcd6']),
  },
  arlo: {
    eyes: [landmark(198, 210, 36, 21, ['#589f6e','#87c688','#9ec899']), landmark(283, 210, 34, 20, ['#72b587','#85c68f','#96c999'])],
    mouth: landmark(244, 240, 30, 10, ['#77c289','#8ccc9c','#88c499']),
  },
  curly: {
    eyes: [landmark(197, 244, 33, 15, ['#cb7500','#ffac00','#feb519']), landmark(281, 244, 29, 15, ['#da8905','#ffb300','#ffbb1c'])],
    mouth: landmark(240, 283, 34, 30, ['#ffb502','#ffbd0d','#ffad05']),
  },
  gera: {
    eyes: [landmark(201, 189, 31, 16, ['#caba47','#e5d675','#f1b778']), landmark(285, 186, 26, 17, ['#c1b041','#e5cd5e','#ead47f'])],
    mouth: landmark(247, 227, 21, 10, ['#ecd163','#e5d065','#d8cb50']),
  },
  fred: {
    eyes: [
      { x: 252, y: 318, rx: 39, ry: 23, skin: ['#dbe16b', '#e5dc67', '#efda69'] },
      { x: 367, y: 312, rx: 34, ry: 23, skin: ['#efdf75', '#f4e17d', '#f7dc79'] },
    ],
    mouth: { x: 316, y: 356, rx: 24, ry: 18, skin: ['#f1d76a', '#f5d76b', '#f4ce5d'] },
  },
  bella: {
    eyes: [
      { x: 226, y: 251, rx: 50, ry: 44, skin: ['#fa93b7', '#f8a2bc', '#ffc0ce'] },
      { x: 349, y: 277, rx: 48, ry: 23, skin: ['#ffafc8', '#ffb7cf', '#ffc0d0'] },
    ],
    mouth: { x: 285, y: 304, rx: 20, ry: 17, skin: ['#ffb9c8', '#ffb8c5', '#ffbbca'] },
  },
  spike: {
    eyes: [
      { x: 244, y: 267, rx: 48, ry: 31, skin: ['#a9bf21', '#afc52b', '#a0b820'] },
      { x: 348, y: 263, rx: 37, ry: 30, skin: ['#c3d738', '#c6d838', '#b9cf30'] },
    ],
    mouth: { x: 305, y: 287, rx: 21, ry: 14, skin: ['#bad129', '#b9cf26', '#b6cc22'] },
  },
}

function facePose(emotion: Emotion, blinking: boolean) {
  const asleep = emotion === 'sleeping'
  const happy = ['joy', 'touch', 'laughing', 'dancing', 'new-leaf'].includes(emotion)
  const startled = emotion === 'surprised' || emotion === 'waking'
  const down = emotion === 'sad' || emotion === 'annoyed'
  return { closed: asleep || blinking, happy, startled, down,
    eyes: asleep ? 'sleep' : blinking ? 'blink' : happy ? 'smile' : startled ? 'wide' : down ? 'narrow' : 'open',
    mouth: asleep ? 'rest' : startled ? 'o' : down ? 'pout' : happy ? 'smile' : 'native' }
}

export function CompanionFace({ character, emotion, blinking, talking, gaze, reducedMotion }: {
  character: CompanionCharacter; emotion: Emotion; blinking: boolean; talking: boolean; gaze: Gaze; reducedMotion: boolean
}) {
  const id = `face-${useId().replace(/:/g, '')}`
  const [readySkin, setReadySkin] = useState('')
  const hasSkin = character === 'fred' || character === 'spike' || character === 'bella'
  const sourceScale = hasSkin ? 1280 / 1254 : 1
  const registered = (feature: Feature): Feature => ({ ...feature, x: feature.x * sourceScale, y: (feature.y - 25) * sourceScale + 25, rx: feature.rx * sourceScale, ry: feature.ry * sourceScale })
  const face = { eyes: faces[character].eyes.map(registered), mouth: registered(faces[character].mouth) }
  const pose = facePose(emotion, !reducedMotion && blinking)
  const image = `/greenhouse/${character}.png`
  const skinImage = `/greenhouse/faces/${character}-skin.png`
  const features = [...face.eyes, face.mouth]
  const mouth = face.mouth
  const eyeScale = pose.closed ? .04 : pose.happy ? (hasSkin ? .78 : .91) : pose.down ? .66 : pose.startled ? 1.08 : 1
  const isSpeaking = talking && !pose.closed && !reducedMotion

  const underlay = (index: number) => {
    const feature = features[index]
    const mask = `url(#${id}-blend-${index})`
    return hasSkin ? <image href={skinImage} x="0" y="25" width="600" height="600" mask={mask}/>
      : <rect x={feature.x - feature.rx} y={feature.y - feature.ry} width={feature.rx * 2} height={feature.ry * 2}
          fill={`url(#${id}-skin-${index})`} mask={mask}/>
  }
  return <g className="companion-face" pointerEvents="none" aria-hidden="true" data-testid="companion-face" data-eyes={pose.eyes} data-mouth={pose.mouth} data-speaking={isSpeaking}>
    {hasSkin && <image href={skinImage} width="1" height="1" opacity="0" onLoad={() => setReadySkin(skinImage)} data-testid="face-skin-loader"/>}
    <g visibility={!hasSkin || readySkin === skinImage ? 'visible' : 'hidden'} data-testid="face-layers">
    <defs>
      <filter id={`${id}-feather`} x="-30%" y="-40%" width="160%" height="180%"><feGaussianBlur stdDeviation={hasSkin ? 1.7 : 2.8} /></filter>
      <radialGradient id={`${id}-white`} cx="65%" cy="70%" r="80%"><stop stopColor="#fffbe3"/><stop offset=".65" stopColor="#f1e4be"/><stop offset="1" stopColor="#977942"/></radialGradient>
      <radialGradient id={`${id}-iris`} cx="65%" cy="75%"><stop stopColor={character === 'bella' ? '#b7d831' : '#a9b752'}/><stop offset=".55" stopColor="#5c7828"/><stop offset=".85" stopColor="#24451e"/><stop offset="1" stopColor="#102410"/></radialGradient>
      <linearGradient id={`${id}-ink`} x2=".3" y2="1"><stop stopColor="#67451f"/><stop offset=".45" stopColor="#38200e"/><stop offset="1" stopColor="#1c1208"/></linearGradient>
      <radialGradient id={`${id}-mouth`} cy="90%"><stop stopColor="#b84239"/><stop offset=".65" stopColor="#6f211b"/><stop offset="1" stopColor="#37140d"/></radialGradient>
      {features.map((feature, index) => <g key={index}>
        {!hasSkin && <linearGradient id={`${id}-skin-${index}`} x2="0" y2="1">
          <stop stopColor={feature.skin[0]}/><stop offset=".55" stopColor={feature.skin[1]}/><stop offset="1" stopColor={feature.skin[2]}/>
        </linearGradient>}
        <mask id={`${id}-blend-${index}`} maskUnits="userSpaceOnUse" x={feature.x - feature.rx - 8} y={feature.y - feature.ry - 8} width={feature.rx * 2 + 16} height={feature.ry * 2 + 16}>
          <rect x={feature.x - feature.rx} y={feature.y - feature.ry} width={feature.rx * 2} height={feature.ry * 2} rx={hasSkin ? (index === 2 ? 9 : 8) : feature.rx * .76} fill="white" filter={`url(#${id}-feather)`}/>
        </mask>
        <clipPath id={`${id}-crop-${index}`}><rect x={feature.x - feature.rx} y={feature.y - feature.ry} width={feature.rx * 2} height={feature.ry * 2} rx="8"/></clipPath>
      </g>)}
    </defs>
    {face.eyes.map((eye, index) => {
      // Fred's original happy arcs remain the smile pose. His open eyes fit inside the original glasses.
      const fredHappy = character === 'fred' && pose.happy && !pose.closed
      const replacing = character === 'fred' ? !fredHappy : true
      return <g key={index} data-testid={`face-eye-${index}`} data-closed={pose.closed}>
        {replacing && (hasSkin || eyeScale !== 1) && underlay(index)}
        {character === 'fred' && !fredHappy ? <g>
          <g className="companion-eye-aperture" style={{ transformOrigin: `${eye.x}px ${eye.y + 1}px`, transform: `scaleY(${pose.closed ? .01 : pose.down ? .68 : 1})` }}>
            <ellipse cx={eye.x} cy={eye.y} rx="22" ry="23" fill={`url(#${id}-white)`} stroke="#6e5425" strokeWidth="1.6"/>
            <g className="companion-pupil" style={{ transform: `translate(${gaze.x * 2.5}px, ${gaze.y * 1.5}px)` }}>
              <ellipse cx={eye.x + 2} cy={eye.y + 2} rx="13" ry="18" fill={`url(#${id}-iris)`}/>
              <ellipse cx={eye.x + 2} cy={eye.y + 1} rx="8" ry="12" fill="#10180c"/>
              <ellipse cx={eye.x - 3} cy={eye.y - 7} rx="4.2" ry="5.3" fill="#fffde8"/><circle cx={eye.x + 8} cy={eye.y + 7} r="2" fill="#f2edbb"/>
            </g>
          </g>
          {pose.closed && <path d={`M${eye.x - 24} ${eye.y + 2} Q${eye.x} ${eye.y + 14} ${eye.x + 24} ${eye.y + 1}`} fill="none" stroke={`url(#${id}-ink)`} strokeWidth="4" strokeLinecap="round"/>}
        </g> : replacing && <g className="companion-eye-aperture" style={{ opacity: pose.closed ? 0 : 1, transformOrigin: `${eye.x}px ${eye.y + (character === 'bella' ? 11 : 0)}px`, transform: `scaleY(${eyeScale})` }}>
          <image href={image} x="0" y="25" width="600" height="600" clipPath={`url(#${id}-crop-${index})`}/>
        </g>}
        {pose.closed && character !== 'fred' && <g transform={character === 'lily' ? `rotate(-12 ${eye.x} ${eye.y})` : undefined}>
          <path d={`M${eye.x - eye.rx * .68} ${eye.y + (character === 'bella' ? 14 : 3)} Q${eye.x} ${eye.y + 14 + (character === 'bella' ? 11 : 0)} ${eye.x + eye.rx * .68} ${eye.y + (character === 'bella' ? 14 : 3)}`} fill="none" stroke={character === 'bella' ? '#ffd0dd' : character === 'lily' ? '#fff9e6' : eye.skin[1]} strokeWidth="2.2" strokeLinecap="round"/>
          <path d={`M${eye.x - eye.rx * .68} ${eye.y + (character === 'bella' ? 11 : 0)} Q${eye.x} ${eye.y + 11 + (character === 'bella' ? 11 : 0)} ${eye.x + eye.rx * .68} ${eye.y + (character === 'bella' ? 11 : 0)}`} fill="none" stroke={character === 'bella' ? '#431322' : '#3e3011'} strokeWidth={character === 'bella' ? 4 : 3} strokeLinecap="round"/>
          {character === 'bella' && <path d={index === 0 ? `M${eye.x - 29} ${eye.y + 12} q-9 0 -12 -7 M${eye.x - 22} ${eye.y + 15} q-10 2 -15 -4` : `M${eye.x + 29} ${eye.y + 12} q9 0 12 -7 M${eye.x + 22} ${eye.y + 15} q10 2 15 -4`} fill="none" stroke="#431322" strokeWidth="3" strokeLinecap="round"/>}
        </g>}
      </g>
    })}
    <g data-testid="face-mouth" data-shape={pose.mouth}>
      {(pose.mouth !== 'native' || isSpeaking) && <>
        {underlay(2)}
        <g className="companion-mouth-motion" style={{ '--mouth-x': `${mouth.x}px`, '--mouth-y': `${mouth.y}px` } as CSSProperties}>
          {pose.mouth === 'o' ? <ellipse cx={mouth.x} cy={mouth.y} rx="9" ry="13" fill={`url(#${id}-mouth)`} stroke={mouth.skin[2]} strokeWidth="2"/>
            : pose.mouth === 'pout' || pose.mouth === 'rest' ? <path d={`M${mouth.x - 13} ${mouth.y + 2} Q${mouth.x} ${mouth.y + (pose.mouth === 'rest' ? 6 : -6)} ${mouth.x + 13} ${mouth.y + 1}`} fill="none" stroke={`url(#${id}-ink)`} strokeWidth="2.8" strokeLinecap="round"/>
            : character === 'spike' ? <g><path d={`M${mouth.x - 16} ${mouth.y - 3} Q${mouth.x} ${mouth.y + 4} ${mouth.x + 16} ${mouth.y - 7} Q${mouth.x + 11} ${mouth.y + 16} ${mouth.x - 2} ${mouth.y + 13} Q${mouth.x - 13} ${mouth.y + 12} ${mouth.x - 16} ${mouth.y - 3}Z`} fill={`url(#${id}-mouth)`} stroke="#6b4b12" strokeWidth="1.5"/><ellipse cx={mouth.x + 1} cy={mouth.y + 9} rx="7" ry="3.5" fill="#df8470"/></g>
            : <g transform={`translate(${mouth.x} ${mouth.y}) scale(1.06 .93) translate(${-mouth.x} ${-mouth.y})`}><image href={image} x="0" y="25" width="600" height="600" clipPath={`url(#${id}-crop-2)`}/></g>}
        </g>
      </>}
    </g>
    </g>
  </g>
}
