// Stable portrait IDs are shared by the garden, avatar picker and companion rigs.
export const characterIds = ['fred', 'bella', 'spike', 'monti', 'sana', 'ivy', 'zizi', 'lily', 'arlo', 'curly', 'gera'] as const;
export type CharacterId = (typeof characterIds)[number];

export const roster = {
  fred: { name: 'Фред', nameEn: 'Fred', species: 'Фикус', speciesEn: 'Ficus' },
  bella: { name: 'Белла', nameEn: 'Bella', species: 'Орхидея', speciesEn: 'Orchid' },
  spike: { name: 'Спайк', nameEn: 'Spike', species: 'Кактус', speciesEn: 'Cactus' },
  monti: { name: 'Монти', nameEn: 'Monti', species: 'Монстера', speciesEn: 'Monstera' },
  sana: { name: 'Сана', nameEn: 'Sana', species: 'Сансевиерия', speciesEn: 'Snake plant' },
  ivy: { name: 'Айви', nameEn: 'Ivy', species: 'Эпипремнум', speciesEn: 'Golden pothos' },
  zizi: { name: 'Зизи', nameEn: 'Zizi', species: 'Замиокулькас', speciesEn: 'ZZ plant' },
  lily: { name: 'Лили', nameEn: 'Lily', species: 'Спатифиллум', speciesEn: 'Peace lily' },
  arlo: { name: 'Арло', nameEn: 'Arlo', species: 'Алоэ', speciesEn: 'Aloe vera' },
  gera: { name: 'Гера', nameEn: 'Gera', species: 'Герань', speciesEn: 'Geranium' },
  curly: { name: 'Кудряш', nameEn: 'Curly', species: 'Хлорофитум', speciesEn: 'Spider plant' },
} as const satisfies Record<CharacterId, { name: string; nameEn: string; species: string; speciesEn: string }>;
