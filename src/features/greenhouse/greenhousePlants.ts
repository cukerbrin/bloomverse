import type { CSSProperties } from 'react';
import { characterIds, roster, type CharacterId } from '../roster';

export const species = [...new Set(characterIds.map((id) => roster[id].species)), 'Другое'] as const;

export type GreenhousePlant = {
  id: string;
  name: string;
  species: (typeof species)[number];
  sprite: CharacterId;
  level: number;
  experience: number;
  happiness: number;
};

const establishedProgress: Partial<Record<CharacterId, Pick<GreenhousePlant, 'level' | 'experience' | 'happiness'>>> = {
  fred: { level: 12, experience: 740, happiness: 96 },
  bella: { level: 10, experience: 580, happiness: 94 },
  spike: { level: 8, experience: 360, happiness: 92 },
  monti: { level: 11, experience: 640, happiness: 90 },
};

export const greenhousePlants = characterIds.map((id) => ({
  id,
  name: roster[id].name,
  species: roster[id].species,
  sprite: id,
  ...(establishedProgress[id] ?? { level: 1, experience: 0, happiness: 50 }),
})) satisfies readonly GreenhousePlant[];

export const greenhousePersonalities: Record<CharacterId, string> = {
  fred: 'Философ',
  bella: 'Звезда',
  spike: 'Бунтарь',
  monti: 'Путешественник',
  sana: 'Наставница',
  ivy: 'Затейница',
  zizi: 'Джентльмен',
  lily: 'Мечтательница',
  arlo: 'Исследователь',
  curly: 'Непоседа',
  gera: 'Хозяюшка',
};

export const greenhouseDecor = [{ title: 'Золотая звезда', icon: 'star' }, { title: 'Лунный значок', icon: 'moon' }] as const;
export type GreenhouseDecor = (typeof greenhouseDecor)[number]['icon'];

export const plantRoom = (plant: GreenhousePlant) => `/greenhouse/plant/${plant.id}`;
export const plantSprite = (plant: GreenhousePlant) => `/greenhouse/${plant.sprite}.png`;

type PlantEnvironmentStyle = CSSProperties & { '--gh-environment': string };

export function plantEnvironment(sprite: GreenhousePlant['sprite']): PlantEnvironmentStyle {
  return { '--gh-environment': `url('/greenhouse/room-${sprite}.png')` };
}
