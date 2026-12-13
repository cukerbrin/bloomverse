import { URL } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const file = name => new URL('../widgets/shared/' + name, import.meta.url);
const catalog = JSON.parse(readFileSync(file('catalog.json')));
const ids = ['fred','bella','spike','monti','sana','ivy','zizi','lily','arlo','curly','gera'];

test('eleven companions each have an approved name, species and twelve localized lines', () => {
  assert.equal(catalog.version, 1);
  assert.deepEqual(catalog.characters.map(c => c.id), ids);
  for (const {name, species, lines} of catalog.characters) {
    assert.equal(lines.length, 12);
    for (const language of ['ru','en']) {
      const alphabet = language === 'ru' ? /[а-яё]/i : /[a-z]/i;
      assert.match(name[language], alphabet);
      assert.match(species[language], alphabet);
      assert.equal(new Set(lines.map(pair => pair[language])).size, lines.length);
      for (const pair of lines) {
        assert.match(pair[language], alphabet);
        assert.ok(pair[language].length <= 48);
      }
    }
  }
});

test('all eleven companions have packaged portraits and rooms', async () => {
  for (const id of ids) {
    const portrait = await sharp(readFileSync(file('art/' + id + '.png'))).metadata();
    assert.equal(portrait.hasAlpha, true);
    assert.equal(Math.max(portrait.width, portrait.height), 480);
    const room = await sharp(readFileSync(file('art/room_' + id + '.jpg'))).metadata();
    assert.deepEqual([room.width, room.height], [800,480]);
  }
});

test('cross-platform examples cover frozen clocks, mute, sleep, restart and two complete cycles', () => {
  for (const vector of JSON.parse(readFileSync(file('hourly.json')))) {
    const slot = Math.max(0, vector.previous, Math.floor(vector.elapsedMs / 3600000));
    assert.equal(vector.slot, slot);
    assert.equal(vector.line, vector.enabled ? slot % 12 : null);
  }
});
