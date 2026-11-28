import { PlantAvatar } from './PlantAvatar';

export function PhotoPrint({ early = false, className = '' }: { early?: boolean; className?: string }) {
  return <span className={`photo-print ${early ? 'photo-print-early' : ''} ${className}`} aria-hidden="true"><span className="photo-print-image"><PlantAvatar variant={early ? 'early' : 'full'} /></span></span>;
}

export function WateringArtwork({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 154 101" aria-hidden="true" focusable="false">
      <ellipse cx="77" cy="91" rx="60" ry="7" fill="#224637" opacity=".14" />
      <path d="M100 37c7-16 26-20 32-7 7 14-5 31-21 33" fill="none" stroke="#234B41" strokeWidth="6" strokeLinecap="round" />
      <path d="M39 55 19 31l-9 3 27 37z" fill="#83A99D" stroke="#234B41" strokeWidth="2" strokeLinejoin="round" />
      <path d="m9 34 9-3-5-11-11 6z" fill="#C1D9CA" stroke="#234B41" strokeWidth="2" strokeLinejoin="round" />
      <path d="M42 40h63l9 39a7 7 0 0 1-7 9H43a7 7 0 0 1-7-9z" fill="#83A99D" stroke="#234B41" strokeWidth="2" />
      <path d="M43 45h23l-4 40H43a5 5 0 0 1-5-5z" fill="#A6C5B7" />
      <ellipse cx="73.5" cy="40" rx="31.5" ry="7" fill="#D5E1D1" stroke="#234B41" strokeWidth="2" />
      <ellipse cx="74" cy="40" rx="22" ry="3" fill="#3B6758" />
      <path d="M82 76c2-17 9-24 20-26 1 11-7 22-20 26zm0 0 13-17" fill="#F6E4A7" stroke="#506B56" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M3 49c3 5 3 8 1 8s-4-3-1-8Zm12-1c4 4 5 7 3 8s-5-2-3-8Z" fill="#4F8A83" />
    </svg>
  );
}
