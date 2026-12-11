import type { CSSProperties } from 'react';

export const species = ['Фикус', 'Орхидея', 'Кактус', 'Монстера', 'Другое'] as const;

export type GreenhousePlant = {
  id: string;
  name: string;
  species: (typeof species)[number];
  sprite: 'fred' | 'bella' | 'spike' | 'monti';
  level: number;
  experience: number;
  happiness: number;
};

export const greenhousePlants: readonly GreenhousePlant[] = [
  { id: 'fred', name: 'Фред', species: 'Фикус', sprite: 'fred', level: 12, experience: 740, happiness: 96 },
  { id: 'bella', name: 'Белла', species: 'Орхидея', sprite: 'bella', level: 10, experience: 580, happiness: 94 },
  { id: 'spike', name: 'Спайк', species: 'Кактус', sprite: 'spike', level: 8, experience: 360, happiness: 92 },
  { id: 'monti', name: 'Монти', species: 'Монстера', sprite: 'monti', level: 11, experience: 640, happiness: 90 },
];

export const greenhouseDecor = [{ title: 'Золотая звезда', icon: 'star' }, { title: 'Лунный значок', icon: 'moon' }] as const;
export type GreenhouseDecor = (typeof greenhouseDecor)[number]['icon'];

export const plantRoom = (plant: GreenhousePlant) => `/greenhouse/plant/${plant.id}`;
export const plantSprite = (plant: GreenhousePlant) => `/greenhouse/${plant.sprite}.png`;

type PlantEnvironmentStyle = CSSProperties & { '--gh-environment': string };

export function plantEnvironment(sprite: GreenhousePlant['sprite']): PlantEnvironmentStyle {
  return { '--gh-environment': `url('/greenhouse/room-${sprite}.png')` };
}
