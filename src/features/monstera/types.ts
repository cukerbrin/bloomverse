export type Locale = 'ru' | 'en';

export type CharacterId = 'monti' | 'fred' | 'bella' | 'spike';
export type PersonalityId = 'native' | 'cheerful';

export const emotions = [
  'idle', 'greeting', 'talking', 'laughing', 'joy', 'sad', 'annoyed',
  'surprised', 'sleeping', 'waking', 'dancing', 'touch', 'thinking', 'new-leaf',
] as const;

export type Emotion = (typeof emotions)[number];

export type Interaction = 'greeting' | 'touch' | 'care' | 'photo' | 'accessory' | 'return' | 'new-leaf' | 'bloom' | 'visitor';
export type DialogueContext = Interaction | 'idle';

export type Gaze = { x: number; y: number };
