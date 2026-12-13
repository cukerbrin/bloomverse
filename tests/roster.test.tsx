import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { characterIds, roster } from '../src/features/roster';
import { CompanionRig } from '../src/features/monstera/CompanionRig';
import { giftReaction } from '../src/features/online/giftReactions';
import { avatars, speciesOptions } from '../src/features/online/api';
import { greenhousePlants } from '../src/features/greenhouse/greenhousePlants';
import catalog from '../widgets/shared/catalog.json';

const newcomers = ['sana', 'ivy', 'zizi', 'lily', 'arlo', 'curly', 'gera'] as const;

it('shares stable avatars and plant metadata across gardens and widget clients', () => {
  expect(characterIds).toHaveLength(11);
  expect(avatars).toEqual(characterIds);
  expect(greenhousePlants.map(plant => plant.sprite)).toEqual(characterIds);
  expect(catalog.characters.map(plant => plant.id)).toEqual(characterIds);
  expect(speciesOptions.map(option => option.value)).toEqual([...characterIds.map(id => roster[id].species), 'Другое']);
});

it('keeps badge reactions distinct for every new companion in both languages', () => {
  for (const locale of ['ru', 'en'] as const) {
    for (const phase of ['received', 'equipped'] as const) {
      const lines = newcomers.flatMap(id => ['badge_star', 'badge_moon', 'badge_friendship'].map(item => giftReaction(id, item, phase, locale)));
      expect(new Set(lines).size).toBe(lines.length);
    }
  }
});

it.each(newcomers)('%s has its own touch effect and eyelids without a separate skin download', character => {
  const props = {
    character, emotion: 'touch' as const, talking: false, blinking: false, gaze: { x: 0, y: 0 },
    activeLeaf: null, responseKey: 1, paused: false, reducedMotion: false, accessory: false,
    onTouch: () => {}, onGaze: () => {}, locale: 'ru' as const,
  };
  const view = render(<CompanionRig {...props}/>);
  expect(view.getByTestId('original-art')).toHaveAttribute('href', '/greenhouse/' + character + '.png');
  expect(view.queryByTestId('face-skin-loader')).toBeNull();
  expect(view.container.querySelector('.companion-signature :is(path, ellipse)')).not.toBeNull();
  view.rerender(<CompanionRig {...props} emotion="sleeping" />);
  expect(view.getByTestId('companion-face')).toHaveAttribute('data-eyes', 'sleep');
  expect(view.container.querySelector('.companion-signature')).toBeNull();
});
