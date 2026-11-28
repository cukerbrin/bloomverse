import type { ConceptIconName } from './ConceptIcon';

export const concepts = [
  { id: 'a', name: 'Дом Фреда', kind: 'Уютная 3D-диорама', image: 'a-room.png' },
  { id: 'b', name: 'Мона — будущая звезда', kind: 'Коллекционная карточка', image: 'b-character.png' },
  { id: 'c', name: 'Лунная оранжерея', kind: 'Волшебный ботанический мир', image: 'c-world.png' },
] as const;

export type ConceptId = (typeof concepts)[number]['id'];
export type PanelId = 'mail' | 'gift' | 'friends' | 'season' | 'collection' | 'care' | 'rank' | 'history';

export const characters = {
  a: { name: 'Фред', of: 'Фреда', with: 'Фредом', mood: 'Любопытствует' },
  b: { name: 'Мона', of: 'Моны', with: 'Моной', mood: 'Вдохновлена' },
  c: { name: 'Люми', of: 'Люми', with: 'Люми', mood: 'Мечтает' },
} as const;

export const plant = { level: 7, experience: 68, happiness: 84, currency: 340, rank: 128, friends: 12 };

export const panels: Record<PanelId, { title: string; icon: ConceptIconName }> = {
  mail: { title: 'Почта', icon: 'mail' },
  gift: { title: 'Посылка', icon: 'gift' },
  friends: { title: 'Друзья', icon: 'friends' },
  season: { title: 'Лига первого листа', icon: 'trophy' },
  collection: { title: 'Украшения', icon: 'collection' },
  care: { title: 'Проверка почвы', icon: 'leaf' },
  rank: { title: 'Место в сезоне', icon: 'trophy' },
  history: { title: 'История роста', icon: 'leaf' },
};

export const residents = [
  { name: 'Луна', tone: 'luna', icon: 'moon' },
  { name: 'Монти', tone: 'monty', icon: 'leaf' },
  { name: 'Плющ', tone: 'ivy', icon: 'spark' },
] as const;

export const messages = [
  { sender: residents[0], subject: 'Письмо с подоконника', body: 'У меня появился новый лист. Он пока свёрнут, как трубочка!' },
  { sender: residents[1], subject: 'Открытка', body: 'Шлю немного солнечного света с моего подоконника.' },
] as const;

export const decor = [
  { name: 'Листик', icon: 'leaf', style: 'leaf' },
  { name: 'Солнечная искра', icon: 'spark', style: 'sun' },
  { name: 'Лунный значок', icon: 'moon', style: 'moon' },
] as const;
