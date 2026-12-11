import type { DecorItem } from '../features/demo/demoState';

export function DecorIcon({ item, className, size }: { item: DecorItem; className?: string; size?: number }) {
  const ink = { stroke: '#42533E', strokeWidth: 3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return <svg className={className} width={size} height={size} viewBox="0 0 80 80" aria-hidden="true" focusable="false">
    {item === 'sun' && <g {...ink}><path d="m40 5 6 11 11-5 1 12 12 1-5 11 10 7-10 6 5 11-12 1-1 12-11-5-6 11-6-11-11 5-1-12-12-1 5-11-10-6 10-7-5-11 12-1 1-12 11 5Z" fill="#E5AE4D"/><circle cx="40" cy="40" r="19" fill="#F5CB70"/><path d="M30 32q4-5 9-5" fill="none" stroke="#FFF0BF" strokeWidth="3"/><path d="M34 40h.1m12 0h.1m-11 7q5 4 10 0" fill="none"/></g>}
    {item === 'leaf' && <g {...ink}><path d="M13 66C10 35 29 12 66 13c3 34-15 57-53 53Z" fill="#6F9C79"/><path d="M17 62Q35 41 57 24M31 47l-2-13m13 3 12 1" fill="none" stroke="#D4E5B9" strokeWidth="2.5"/><path d="M21 39q6-14 20-19" fill="none" stroke="#E7F0CF" strokeWidth="3" opacity=".8"/></g>}
    {item === 'cloud' && <g {...ink}><path d="M20 61C10 61 5 55 5 47c0-8 6-14 14-14 2-11 10-18 21-18 10 0 18 6 21 17 8 0 14 6 14 14s-6 15-16 15Z" fill="#C4DED7"/><path d="M12 46q1-7 11-8 3-14 16-15" fill="none" stroke="#F8F8E7" strokeWidth="4"/><path d="M31 44h.1m18 0h.1m-14 8q5 4 10 0" fill="none"/></g>}
    {item === 'snail' && <g {...ink}><path d="M8 60q3-13 18-13h28l6-17q2-5 7-1l-2 25q-1 8-11 8H12q-5 0-4-2Z" fill="#D98A68"/><circle cx="31" cy="44" r="20" fill="#E9B95D"/><path d="M39 44a8 8 0 1 1-10-8q8-1 8 6t-7 3" fill="none" stroke="#9C6641" strokeWidth="3"/><path d="M20 35q3-7 10-7" fill="none" stroke="#FFE5A6" strokeWidth="3"/><path d="m60 30-4-7m10 7 4-6m-8 16h.1" fill="none"/></g>}
    {item === 'star' && <g {...ink}><path d="m40 7 9 21 23 2-17 15 5 23-20-12-20 12 5-23L8 30l23-2Z" fill="#E4B653"/><path d="m32 29 8-16 4 10M17 34l11 1" fill="none" stroke="#FFF0B5" strokeWidth="3"/><path d="M34 39h.1m12 0h.1m-11 7q5 4 10 0" fill="none"/></g>}
    {item === 'label' && <g {...ink}><path d="M39 52v21" fill="none" strokeWidth="5"/><path d="M15 16q0-5 5-5h40q5 0 5 5v37q0 5-5 5H20q-5 0-5-5Z" fill="#D48663"/><path d="M22 18h36v32H22Z" fill="#F7DEB3" strokeWidth="2"/><path d="M28 27h24M28 34h18m-18 7h21" fill="none" stroke="#B67754" strokeWidth="2"/><path d="M21 15h11" fill="none" stroke="#FFE4C2" strokeWidth="2"/></g>}
  </svg>;
}
