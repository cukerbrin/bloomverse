import { RoomCompanion } from '../monstera/RoomCompanion';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Plant } from './api';
import type { OnlineLanguage } from './copy';
import { giftReaction } from './giftReactions';
import './gift-experience.css';

const strings = {
  en: {
    gift: 'Unwrap a little joy', equip: 'Look at that!', postcard: 'A little garden mail',
    opening: 'Untying the ribbon…', openingPostcard: 'Opening the envelope…', skip: 'Skip animation',
    close: 'Close', done: 'Lovely!', wear: 'Try it on', wearing: 'Trying it on…', applying: 'Putting it in place…', worn: 'Equipped',
    wearError: 'Could not equip the item. Try again.', from: 'From',
  },
  ru: {
    gift: 'Распакуем подарок', equip: 'Вот это обновка!', postcard: 'Письмо из сада',
    opening: 'Развязываем ленточку…', openingPostcard: 'Открываем конверт…', skip: 'Пропустить анимацию',
    close: 'Закрыть', done: 'Здорово!', wear: 'Примерить', wearing: 'Примеряем…', applying: 'Украшение занимает своё место…', worn: 'Надето',
    wearError: 'Не удалось надеть предмет. Попробуйте ещё раз.', from: 'От',
  },
};

function Shine({ x, y, size = 7 }: { x: number; y: number; size?: number }) {
  return <path transform={'translate(' + x + ' ' + y + ') scale(' + size / 8 + ')'} d="M0-8C1.3-2.8 2.8-1.3 8 0 2.8 1.3 1.3 2.8 0 8-1.3 2.8-2.8 1.3-8 0-2.8-1.3-1.3-2.8 0-8Z" />;
}

export function GiftParcel({ className }: { className?: string }) {
  const id = useId();
  const paint = (name: string) => 'url(#' + id + name + ')';
  return (
    <svg className={['bv-gift-parcel', className].filter(Boolean).join(' ')} viewBox="0 0 276 231" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id + 'front'} x1="0" y1="0" x2=".9" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#ba5665" /><stop offset=".48" stopColor="#9d354c" /><stop offset="1" stopColor="#69263b" />
        </linearGradient>
        <linearGradient id={id + 'side'} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#763041" /><stop offset="1" stopColor="#431d31" />
        </linearGradient>
        <linearGradient id={id + 'top'} x1=".12" y1="0" x2=".9" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#ef9e96" /><stop offset=".47" stopColor="#d46c78" /><stop offset="1" stopColor="#ad455d" />
        </linearGradient>
        <linearGradient id={id + 'gold'} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#a66a29" /><stop offset=".23" stopColor="#f1be61" /><stop offset=".43" stopColor="#ffe6a0" /><stop offset=".57" stopColor="#f4ca74" /><stop offset="1" stopColor="#b1702d" />
        </linearGradient>
        <linearGradient id={id + 'bow'} x1="0" y1="0" x2=".7" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#fff0b7" /><stop offset=".35" stopColor="#f9d882" /><stop offset=".72" stopColor="#d48b37" /><stop offset="1" stopColor="#8c5224" />
        </linearGradient>
      </defs>
      <ellipse className="bv-gift-package-shadow" cx="139" cy="207" rx="107" ry="12" fill="#130c12" opacity=".34" />
      <g className="bv-gift-parcel-body">
        <path d="M49 117 106 90 230 113 172 150Z" fill="#5d2637" stroke="#532337" strokeWidth="3" />
        <path d="M165 142 230 110 221 177Q220 183 215 187L166 208Z" fill={paint('side')} stroke="#552537" strokeWidth="3.1" strokeLinejoin="round" />
        <path d="M49 108 174 133 171 195Q171 209 160 209l-98-18q-10-2-11-12Z" fill={paint('front')} stroke="#6a2b42" strokeWidth="3.1" strokeLinejoin="round" />
        <path d="m176 145 47-25m-45 74 38-17M56 178q2 5 8 6l91 17" fill="none" stroke="#f6a39b" strokeOpacity=".28" strokeWidth="1.8" />
        <path d="M100 118 123 122l-2 79-22-4Z" fill={paint('gold')} stroke="#9d5d2b" strokeWidth="1.4" />
        <path d="m106 125-1 71m13-66-1 64" stroke="#fff0b0" strokeOpacity=".55" strokeWidth="1.6" />
        <path d="m188 135 16-8-4 65-16 7Z" fill={paint('gold')} stroke="#8c5529" strokeWidth="1.4" opacity=".77" />
        <path d="M135 180q8-2 17-14m-12 12q-7-1-8-7 7 0 9 4m3-3q-1-7 5-9 2 5-3 8m-13 9q-5 3-6 8m9-6q6 4 10 1-2-5-8-3" fill="none" stroke="#f6b694" strokeOpacity=".56" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g className="bv-gift-parcel-lid">
        <path d="M43 100 103 73 237 98 174 131Z" fill={paint('top')} stroke="#8c384e" strokeWidth="3" strokeLinejoin="round" />
        <path d="m44 100 131 26-1 24-130-26q-4-1-4-5l-1-13q0-5 5-6Z" fill={paint('front')} stroke="#86354a" strokeWidth="3" />
        <path d="m175 128 65-34-2 23-64 33Z" fill={paint('side')} stroke="#6c2d43" strokeWidth="3" strokeLinejoin="round" />
        <path d="m47 102 125 24 60-29" fill="none" stroke="#ffc3ab" strokeOpacity=".62" strokeWidth="1.9" strokeLinecap="round" />
        <path d="m94 112 63-31 22 4-62 32v23l-23-5Z" fill={paint('gold')} stroke="#a86f34" strokeWidth="1.35" />
        <path d="m77 84 23-10 123 25-20 10Z" fill={paint('gold')} stroke="#a86f34" strokeWidth="1.3" />
        <path d="m101 117-1 17m12-14-1 17m41-49-52 27m13-36 90 20" fill="none" stroke="#fff3b8" strokeWidth="1.6" strokeLinecap="round" opacity=".72" />
        <path d="M142 82c-6 20-20 25-35 27l10-7-11-1c9-8 17-18 23-25m13 3c13 14 30 17 48 14l-12-5 11-4c-13-4-25-9-37-17" fill={paint('bow')} stroke="#a06a34" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M139 79C123 77 96 66 91 50c-4-11 7-17 16-11 14 9 22 23 35 34m-5 7c18 1 42-1 53-14 9-11-1-23-13-20-15 4-28 16-40 30" fill={paint('bow')} stroke="#a56b30" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M130 72c-20-10-34-22-33-25 0-4 6-4 11 0 10 6 18 15 22 25Zm18 4c18-2 35-10 39-16 1-2-3-4-6-4-10 0-23 9-33 20Z" fill="#9a5528" opacity=".75" />
        <path d="M131 70q8-4 15-1 7 4 5 10-1 6-10 6-8 0-12-6-1-5 2-9Z" fill={paint('gold')} stroke="#ae742e" strokeWidth="2" />
        <path d="M134 72q6-3 12 2" fill="none" stroke="#ffefb5" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

const star = 'M91.5 36q2.5 0 4.2 4.4l10.7 25.2 27.6 3q5.3.4 5.6 3.1.3 2.1-2.9 5.1l-21 18.7 5.7 26.9q1.1 5-1 6.2-2 1.1-5.8-1.5L91 112.7l-23.3 14.6q-4.2 2.7-6.2 1.1-1.8-1.2-.6-5.6l6-27.1-21-18.5q-3.9-3.7-2.8-6 .8-2 5-2.4L75.6 66 87 40.3q2-4.3 4.5-4.3Z';
const moon = 'M109 40c-20 5-31 26-27 44 5 21 23 34 44 31-10 14-29 21-45 17-23-6-38-28-34-51 4-26 29-46 55-43 2 0 5 1 7 2Z';
const friendshipLeaf = 'M89 112c-26-1-41-18-39-54 26 4 42 22 39 54Zm4-3c-1-27 15-49 45-54 1 33-21 56-45 54Z';

function BadgeArt({ id, variant }: { id: string; variant: 'moon' | 'star' | 'friendship' }) {
  const lunar = variant === 'moon';
  const friends = variant === 'friendship';
  const symbol = friends ? friendshipLeaf : lunar ? moon : star;
  return <>
    <defs>
      <linearGradient id={id + 'brass'} x2=".85" y2="1"><stop stopColor="#fff4b7" /><stop offset=".43" stopColor="#f5c35f" /><stop offset=".68" stopColor="#ae651f" /><stop offset="1" stopColor="#e8a344" /></linearGradient>
      <radialGradient id={id + 'velvet'} cx=".36" cy=".29" r=".85"><stop stopColor={friends ? '#648c58' : lunar ? '#497f83' : '#a64b53'} /><stop offset="1" stopColor={friends ? '#244b43' : lunar ? '#153845' : '#572739'} /></radialGradient>
      <linearGradient id={id + 'gem'} x2=".75" y2="1"><stop stopColor="#fffad2" /><stop offset=".45" stopColor={friends ? '#dbe894' : lunar ? '#ffe8a0' : '#ffe075'} /><stop offset="1" stopColor={friends ? '#9ab065' : lunar ? '#d9a654' : '#eb9935'} /></linearGradient>
    </defs>
    <ellipse cx="92" cy="142" rx="60" ry="11" fill="#4b2924" opacity=".22" />
    <path d="M86 28v-8a6 6 0 1 1 12 0v8" fill="none" stroke={'url(#' + id + 'brass)'} strokeWidth="5.5" />
    <circle cx="92" cy="87" r="64" fill="#865024" />
    <circle cx="92" cy="83" r="62" fill={'url(#' + id + 'brass)'} stroke="#c18a40" strokeWidth="2" />
    <circle cx="92" cy="83" r="55.5" fill={'url(#' + id + 'velvet)'} stroke="#fff1a7" strokeWidth="1.5" />
    <circle cx="92" cy="83" r="50" fill="none" stroke="#ffe6a0" strokeOpacity=".46" strokeDasharray="1.6 3.6" strokeWidth="1.3" />
    <path d={symbol} transform="translate(0 4)" fill="#2d202f" opacity=".56" />
    <path d={symbol} fill={'url(#' + id + 'gem)'} stroke="#b9722e" strokeWidth="2" strokeLinejoin="round" />
    {friends ? <g fill="none" stroke="#fff5c5" strokeWidth="2.6" strokeLinecap="round">
      <path d="M92 124c-3-18-12-36-30-53m30 53c5-18 17-36 35-54" />
      <path d="M88 50c3-4 6-4 9 0m-12-3c4-6 10-6 14 0" strokeOpacity=".7" />
    </g> : lunar ? <path d="M91 47c-19 8-34 27-34 46 0 9 2 15 6 22" fill="none" stroke="#fff8cd" strokeWidth="3.1" strokeLinecap="round" /> : <path d="m91 45 10 26-26 1-22 1m37-10v45l-20 13" fill="none" stroke="#fff7bd" strokeOpacity=".77" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
    <g fill="#fff5c3"><Shine x={lunar ? 117 : 44} y={lunar ? 72 : 47} size={9} /><Shine x={139} y={lunar ? 86 : 61} size={4} /></g>
    <path d="M49 47c9-11 21-18 38-20" fill="none" stroke="#fff2ba" strokeWidth="2.8" strokeLinecap="round" opacity=".83" />
  </>;
}

const pots = {
  pot_clay: { pale: '#ffd39c', body: '#d58a55', dark: '#994b37', glaze: '#f4ae74', mark: '#fff0c0' },
  pot_sage: { pale: '#dce8a4', body: '#87aa72', dark: '#416958', glaze: '#b9c994', mark: '#ecf2c4' },
  pot_sun: { pale: '#fff2ac', body: '#eabf62', dark: '#b97e2f', glaze: '#ffdf82', mark: '#fff3bf' },
} as const;

function PotArt({ id, item }: { id: string; item: keyof typeof pots }) {
  const colors = pots[item];
  return <>
    <defs>
      <linearGradient id={id + 'ceramic'} x2="1" y2=".54"><stop stopColor={colors.body} /><stop offset=".35" stopColor={colors.pale} /><stop offset=".63" stopColor={colors.glaze} /><stop offset="1" stopColor={colors.dark} /></linearGradient>
      <linearGradient id={id + 'leaf'} x2="1" y2="1"><stop stopColor="#dae490" /><stop offset=".53" stopColor="#8aa65a" /><stop offset="1" stopColor="#3e7650" /></linearGradient>
    </defs>
    <ellipse cx="93" cy="146" rx="56" ry="10" fill="#533721" opacity=".23" />
    <path d="M42 73h101l-10 58c-2 10-20 15-41 15-22 0-37-5-40-14Z" fill={'url(#' + id + 'ceramic)'} stroke={colors.dark} strokeWidth="2.4" strokeLinejoin="round" />
    <path d="M58 127c11 8 45 9 69 1" fill="none" stroke={colors.mark} strokeOpacity=".69" strokeWidth="2" strokeLinecap="round" />
    <path d="M38 65c4-8 35-14 54-14 25 0 49 5 56 12l-3 17c-8 8-34 12-53 12-24 0-45-4-51-12Z" fill={'url(#' + id + 'ceramic)'} stroke={colors.dark} strokeWidth="2.5" />
    <ellipse cx="93" cy="66" rx="55" ry="15" fill={colors.pale} stroke={colors.dark} strokeWidth="2" />
    <ellipse cx="93" cy="67" rx="47" ry="9" fill="#5b3d30" />
    <path d="M66 67q13-5 32-3" fill="none" stroke="#a97a60" strokeWidth="2" strokeLinecap="round" />
    <path d="M94 66c2-14 0-27-4-43m5 25 13-14m-14 5L80 28" fill="none" stroke="#547a46" strokeWidth="3.8" strokeLinecap="round" />
    <path d="M91 42c-18-5-30-12-38-28 19 1 36 10 38 28Zm5 12c5-18 18-28 36-31-4 16-18 29-36 31Zm-5-21c-7-11-8-21-4-29 11 8 12 19 4 29Z" fill={'url(#' + id + 'leaf)'} stroke="#467a4a" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M63 21q16 6 22 14m17 12 18-15m-29-5-2-14" fill="none" stroke="#e2eaaa" strokeOpacity=".72" strokeWidth="1.3" strokeLinecap="round" />
    {item === 'pot_sun' ? <g fill="none" stroke={colors.mark} strokeWidth="1.9" strokeLinecap="round"><circle cx="91" cy="111" r="7" /><path d="M91 99v-3m0 30v-3m-12-12h-3m30 0h-3m-20-8-3-3m22 22-3-3m-16 0-3 3m22-22-3 3" /></g>
      : item === 'pot_sage' ? <path d="M57 105c16 1 24 10 35 10 12 0 21-9 34-11m-67 8c16 1 23 9 33 9 12 0 20-8 33-10" fill="none" stroke={colors.mark} strokeWidth="2" opacity=".75" />
      : <path d="M66 106c15 5 38 7 53 0m-42 12q15 2 30 0" fill="none" stroke={colors.mark} strokeWidth="2" strokeLinecap="round" opacity=".74" />}
    <path d="M47 72c8 6 28 10 47 10 14 0 29-2 39-6" fill="none" stroke={colors.mark} strokeWidth="2.1" strokeLinecap="round" opacity=".84" />
  </>;
}

const rooms = {
  room_sun: { sky: '#ffe9aa', far: '#cc9d62', near: '#718b57', ledge: '#bf854c', sun: '#fff4c1' },
  room_rose: { sky: '#edb0a4', far: '#a9728f', near: '#69577b', ledge: '#c88279', sun: '#fde0b1' },
  room_jungle: { sky: '#a8c3a0', far: '#739978', near: '#376959', ledge: '#7b8f64', sun: '#d5e5a9' },
} as const;

function RoomArt({ id, item }: { id: string; item: keyof typeof rooms }) {
  const colors = rooms[item];
  return <>
    <defs>
      <linearGradient id={id + 'frame'} x2="1" y2="1"><stop stopColor="#ffda8e" /><stop offset=".48" stopColor="#b48349" /><stop offset="1" stopColor="#7d4e36" /></linearGradient>
      <clipPath id={id + 'pane'}><path d="M47 120V68c0-29 20-48 45-48s46 19 46 48v52Z" /></clipPath>
    </defs>
    <ellipse cx="92" cy="145" rx="64" ry="10" fill="#443025" opacity=".23" />
    <path d="M34 127V66c0-35 25-59 58-59s58 24 58 59v61Z" fill={'url(#' + id + 'frame)'} stroke="#754f38" strokeWidth="2.6" />
    <g clipPath={'url(#' + id + 'pane)'}>
      <path d="M43 15h99v111H43Z" fill={colors.sky} />
      <circle cx={item === 'room_rose' ? 106 : 105} cy={item === 'room_rose' ? 78 : 49} r="15" fill={colors.sun} />
      <path d="M40 112q26-50 45-30 21-32 54 2l5 41H42Z" fill={colors.far} />
      <path d="M40 123q26-46 63-22 22-18 43-13v39H40Z" fill={colors.near} />
      {item === 'room_jungle' && <path d="M47 30q18-9 32 20-18 2-32-8m94-13q-25 0-35 24 20 0 32-13M46 59q20 2 27 23-17 1-27-9m94-10q-20 3-28 23 17 0 27-11" fill="#436f52" />}
    </g>
    <path d="M47 120V68c0-29 20-48 45-48s46 19 46 48v52Z" fill="none" stroke="#92683f" strokeWidth="3" />
    <path d="M92 21v101M48 71h89" stroke="#f6d092" strokeWidth="4" />
    <path d="M38 125h109l12 8-6 9H29l-5-9Z" fill={colors.ledge} stroke="#744d38" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M29 132h126M42 59c3-22 17-39 35-44" fill="none" stroke="#ffe4a4" strokeWidth="2.3" strokeLinecap="round" opacity=".78" />
    <g fill="#fff4bf"><Shine x={147} y={39} size={7} /><Shine x={31} y={54} size={4} /></g>
  </>;
}

const cards = {
  thanks: { ink: '#9b4d58', light: '#ffe6d5', dark: '#d67c77', stamp: 'M94 100C78 89 66 78 68 68c2-10 16-12 24 0 7-12 22-10 25 0 3 12-12 21-23 32Z' },
  leaf: { ink: '#3f7751', light: '#eff2c7', dark: '#82a976', stamp: 'M69 99c5-26 14-46 45-52 3 26-12 49-37 49Zm-5 7c15-24 27-35 46-49' },
  bloom: { ink: '#98557e', light: '#f9dfeb', dark: '#c079a0', stamp: 'M94 68c4-15 14-19 20-11 4 5 0 10-5 14 12-2 18 5 15 13-2 6-9 7-16 4 3 8-1 14-9 14-7 0-11-6-9-13-7 6-15 4-17-3-2-7 4-13 12-12-8-5-10-13-5-16 6-5 12 2 14 10Z' },
  sunshine: { ink: '#ab6e38', light: '#fff2c1', dark: '#eabc66', stamp: 'M107 80a15 15 0 1 1-30 0 15 15 0 1 1 30 0ZM92 57v-8m0 62v-8M69 80h-8m62 0h-8M76 64l-6-6m44 44-6-6m0-32 6-6m-44 44 6-6' },
  birthday: { ink: '#735482', light: '#f2e4f4', dark: '#ab85ad', stamp: 'M78 87h30l-5 17H84Zm-3 0q-2-7 6-10c-2-7 5-12 11-11 5-4 12 0 14 6 4 0 9 8 6 14-5 5-31 6-37 1ZM94 66V55m-3-4q2-8 6-8l-1 9Z' },
} as const;

function PostcardArt({ id, template }: { id: string; template: keyof typeof cards }) {
  const colors = cards[template];
  return <>
    <defs>
      <linearGradient id={id + 'paper'} x2="1" y2="1"><stop stopColor="#fff8df" /><stop offset=".55" stopColor={colors.light} /><stop offset="1" stopColor={colors.dark} /></linearGradient>
    </defs>
    <ellipse cx="94" cy="138" rx="67" ry="10" fill="#57322b" opacity=".22" />
    <g transform="rotate(-8 92 82)">
      <rect x="24" y="39" width="138" height="96" rx="9" fill="#a77949" opacity=".64" />
      <rect x="22" y="34" width="138" height="96" rx="9" fill={'url(#' + id + 'paper)'} stroke={colors.ink} strokeWidth="2.4" />
      <rect x="30" y="42" width="122" height="80" rx="6" fill="none" stroke={colors.ink} strokeOpacity=".58" strokeWidth="1.3" strokeDasharray="1.5 3" />
      <path d="M45 108q9-10 4-20m-2 12q-7-1-9-6 5-2 9 3m98-40q-13 6-11 18m2-10q6-1 9 4-4 4-9 1" fill="none" stroke={colors.ink} strokeWidth="1.55" strokeLinecap="round" />
      <g fill={colors.ink} opacity=".7"><Shine x={53} y={63} size={5} /><Shine x={132} y={101} size={5} /></g>
      <path d={colors.stamp} fill={colors.dark} stroke={colors.ink} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      {template === 'bloom' && <circle cx="96" cy="80" r="5" fill="#f5d18b" stroke={colors.ink} strokeWidth="1.2" />}
      <path d="M35 48h21m83 68h-22" fill="none" stroke="#fff9e6" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  </>;
}

export function GiftArtwork({ itemId, className }: { itemId: string; className?: string }) {
  const id = useId();
  const card = itemId.replace(/^card_/, '');
  let content: ReactNode;
  if (itemId === 'badge_star' || itemId === 'badge_moon' || itemId === 'badge_friendship') {
    const variant = itemId === 'badge_moon' ? 'moon' : itemId === 'badge_friendship' ? 'friendship' : 'star';
    content = <BadgeArt id={id} variant={variant} />;
  } else if (Object.hasOwn(pots, itemId)) content = <PotArt id={id} item={itemId as keyof typeof pots} />;
  else if (Object.hasOwn(rooms, itemId)) content = <RoomArt id={id} item={itemId as keyof typeof rooms} />;
  else if (Object.hasOwn(cards, card)) content = <PostcardArt id={id} template={card as keyof typeof cards} />;
  else return <GiftParcel className={className} />;

  return <svg className={['bv-gift-artwork', className].filter(Boolean).join(' ')} viewBox="0 0 184 166" aria-hidden="true" focusable="false">{content}</svg>;
}

function Envelope() {
  const id = useId();
  return <svg className="bv-gift-envelope" viewBox="0 0 276 218" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id + 'envelope'} x2=".94" y2="1"><stop stopColor="#ffefca" /><stop offset=".58" stopColor="#e7bc84" /><stop offset="1" stopColor="#ba865e" /></linearGradient>
      <linearGradient id={id + 'seal'} x2=".9" y2="1"><stop stopColor="#e79989" /><stop offset=".37" stopColor="#c86769" /><stop offset="1" stopColor="#8d3952" /></linearGradient>
    </defs>
    <ellipse cx="141" cy="181" rx="85" ry="11" fill="#382524" opacity=".26" />
    <g transform="rotate(-5 138 116)">
      <rect x="48" y="63" width="182" height="115" rx="11" fill="#9b674f" />
      <rect x="45" y="57" width="182" height="115" rx="10" fill={'url(#' + id + 'envelope)'} stroke="#b3825a" strokeWidth="2.5" />
      <path d="m49 163 70-67m105 68-72-66" fill="none" stroke="#ac805f" strokeWidth="2" opacity=".68" />
      <g className="bv-gift-envelope-flap">
        <path d="M46 60q3-5 10-5h162q7 0 9 5l-80 62q-13 8-21 0Z" fill="#f5dca5" stroke="#b78863" strokeWidth="2.3" />
        <path d="m61 62 76 57 70-54" fill="none" stroke="#fff3cc" strokeWidth="2" />
        <circle cx="137" cy="124" r="15" fill={'url(#' + id + 'seal)'} stroke="#913f50" strokeWidth="2" />
        <path d="M127 128q7-10 17-11-2 9-12 9m-5 3 3 2" fill="none" stroke="#ffe0bd" strokeWidth="1.5" strokeLinecap="round" />
      </g>
      <path d="M53 161v-32m164 29v-29" fill="none" stroke="#fff3ce" strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
    </g>
  </svg>;
}

const particles = [
  [-109, -63, 14, -34, 0], [-94, -112, 10, 62, 17], [-43, -130, 15, -52, 53], [5, -110, 9, 18, 24],
  [46, -134, 13, 38, 96], [90, -88, 14, 76, 63], [114, -53, 8, 32, 11], [109, -2, 13, 38, 90],
  [78, 36, 12, 71, 45], [20, 50, 11, 9, 68], [-43, 39, 15, -71, 21], [-105, 23, 9, -29, 70],
] as const;

function SparkBurst() {
  return <div className="bv-gift-sparkles" aria-hidden="true">
    {particles.map(([x, y, size, angle, delay], i) => <svg key={x + '/' + y}
      className="bv-gift-spark"
      data-petal={i % 3 === 0}
      style={{ '--spark-x': x + 'px', '--spark-y': y + 'px', '--spark-size': size + 'px', '--spark-angle': angle + 'deg', '--spark-delay': delay + 'ms' } as CSSProperties}
      viewBox="0 0 20 20" focusable="false"
    >{i % 3 === 0 ? <path d="M10 19C3 13 4 6 16 2c0 8-2 13-6 17Z" /> : <Shine x={10} y={10} size={9} />}</svg>)}
  </div>;
}

type Mode = 'gift' | 'equip' | 'postcard';
type GiftExperienceProps = {
  plant: Pick<Plant, 'id' | 'name' | 'avatar'>;
  language: OnlineLanguage;
  rewardId: string;
  rewardLabel: string;
  mode: Mode;
  sender?: string;
  caption?: string;
  onClose: () => void;
  onEquip?: () => Promise<boolean>;
};

function CelebrationStage({ plant, language, rewardId, mode, revealed, equipped, applying }: Pick<GiftExperienceProps, 'plant' | 'language' | 'rewardId' | 'mode'> & {
  revealed: boolean; equipped: boolean; applying: boolean;
}) {
  const badge = equipped && rewardId.startsWith('badge_');
  const pot = equipped && rewardId.startsWith('pot_');
  return (
    <div className="bv-gift-scene" data-mode={mode} data-revealed={revealed} data-equipped={equipped} data-applying={applying}
      data-reward-kind={rewardId.split('_')[0]}
      data-room={equipped && rewardId.startsWith('room_') ? rewardId : undefined}
      style={{ '--bv-gift-room': 'url(/greenhouse/room-' + plant.avatar + '.png)' } as CSSProperties} aria-hidden="true"
    >
      <div className="bv-gift-floor" />
      <div className="bv-gift-halo" />
      <SparkBurst />
      <div className="bv-gift-reward"><GiftArtwork itemId={rewardId} /></div>
      {mode !== 'equip' && <div className="bv-gift-package">{mode === 'gift' ? <GiftParcel /> : <Envelope />}</div>}
      <div className="bv-gift-avatar" data-plant={plant.avatar} data-pot={pot ? rewardId : undefined}>
        <RoomCompanion key={`${plant.id}:${plant.avatar}`} plantId={plant.id} character={plant.avatar} name={plant.name} locale={language} touchLabel={plant.name} decorative
          pot={pot ? rewardId : undefined} badge={badge ? <GiftArtwork itemId={rewardId}/> : undefined} badgeClass="bv-gift-avatar-badge"
          reaction={revealed ? { id: `${rewardId}:${equipped}:${applying}`, interaction: 'accessory', at: 0 } : undefined}>
          {({ art }) => art}
        </RoomCompanion>
      </div>
    </div>
  );
}

export function GiftExperience({ plant, language, rewardId, rewardLabel, mode, sender, caption, onClose, onEquip }: GiftExperienceProps) {
  const words = strings[language];
  const dialog = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const applySkip = useRef<HTMLButtonElement>(null);
  const applyTimer = useRef<number | undefined>(undefined);
  const title = useId();
  const [revealed, setRevealed] = useState(() => mode === 'equip' || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false));
  const [equipped, setEquipped] = useState(mode === 'equip');
  const [applying, setApplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const moveFocus = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    if (element && !element.open) element.showModal();
    return () => {
      window.clearTimeout(applyTimer.current);
      applyTimer.current = undefined;
      if (element?.open) element.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected && document.activeElement === document.body) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (revealed) return;
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    function reveal() {
      moveFocus.current = document.activeElement === skip.current;
      setRevealed(true);
    }
    function change(event: MediaQueryListEvent) {
      if (event.matches) reveal();
    }
    const timer = window.setTimeout(reveal, mode === 'postcard' ? 1340 : 1530);
    preference?.addEventListener?.('change', change);
    return () => {
      window.clearTimeout(timer);
      preference?.removeEventListener?.('change', change);
    };
  }, [revealed, mode]);

  useEffect(() => {
    if (revealed && moveFocus.current) {
      moveFocus.current = false;
      primary.current?.focus();
    }
  }, [revealed, equipped]);

  useEffect(() => {
    if (applying && moveFocus.current && document.activeElement === document.body) applySkip.current?.focus();
  }, [applying]);

  function finishApplying() {
    window.clearTimeout(applyTimer.current);
    applyTimer.current = undefined;
    if (!dialog.current?.open) return;
    const focus = document.activeElement;
    moveFocus.current = focus === applySkip.current || (moveFocus.current && (focus === document.body || focus === primary.current));
    setApplying(false);
    setEquipped(true);
  }

  async function tryOn() {
    if (!onEquip || pending.current || applyTimer.current !== undefined) return;
    const button = primary.current;
    const hadFocus = button === document.activeElement;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const success = await onEquip();
      if (!dialog.current?.open) return;
      if (success) {
        const focus = document.activeElement;
        moveFocus.current = hadFocus && (focus === button || focus === document.body);
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) finishApplying();
        else {
          setApplying(true);
          applyTimer.current = window.setTimeout(finishApplying, 700);
        }
      } else setFailed(true);
    } catch {
      if (dialog.current?.open) setFailed(true);
    } finally {
      pending.current = false;
      if (dialog.current?.open) setBusy(false);
    }
  }

  const canEquip = revealed && mode !== 'postcard' && !!onEquip && !equipped && !applying;
  return createPortal(
    <dialog ref={dialog} className="bv-gift-dialog" aria-labelledby={title} lang={language} onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="bv-gift-shell">
        <p className="bv-gift-a11y" role="status">{revealed ? rewardLabel : mode === 'postcard' ? words.openingPostcard : words.opening}</p>
        <header className="bv-gift-header">
          <h2 id={title}>{words[mode]}</h2>
          <button type="button" className="bv-gift-close" aria-label={words.close} onClick={onClose} autoFocus><X size={21} aria-hidden="true" /></button>
        </header>
        <CelebrationStage plant={plant} language={language} rewardId={rewardId} mode={mode} revealed={revealed} equipped={equipped} applying={applying} />
        {!revealed ? (
          <div className="bv-gift-wait">
            <p>{mode === 'postcard' ? words.openingPostcard : words.opening}</p>
            <button className="bv-gift-button bv-gift-secondary" type="button" ref={skip} onClick={() => {
              moveFocus.current = true;
              setRevealed(true);
            }}>{words.skip}</button>
          </div>
        ) : (
          <div className="bv-gift-detail">
            <div className="bv-gift-label">
              {sender && <p className="bv-gift-from">{words.from} {sender}</p>}
              <h3>{rewardLabel}</h3>
              {equipped && <span className="bv-gift-equipped">{words.worn}</span>}
            </div>
            {caption && <p className="bv-gift-caption">{caption}</p>}
            <blockquote className="bv-gift-reaction" aria-live="polite">
              {applying ? <p>{words.applying}</p> : <>
                <p>{giftReaction(plant.avatar, rewardId, equipped ? 'equipped' : 'received', language)}</p>
                <footer>{plant.name}</footer>
              </>}
            </blockquote>
            {failed && <p className="bv-gift-error" role="alert">{words.wearError}</p>}
            <div className="bv-gift-controls">
              {canEquip && <button type="button" className="bv-gift-button bv-gift-primary" ref={primary} disabled={busy} onClick={() => void tryOn()}>{busy ? words.wearing : words.wear}</button>}
              {applying && <button ref={applySkip} className="bv-gift-button bv-gift-secondary" type="button" onClick={finishApplying}>{words.skip}</button>}
              <button type="button" className={'bv-gift-button ' + (canEquip || applying ? 'bv-gift-secondary' : 'bv-gift-primary')} ref={canEquip || applying ? undefined : primary} onClick={onClose}>{words.done}</button>
            </div>
          </div>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
