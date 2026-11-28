import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { URL } from 'node:url';

async function worker() {
  const listeners = new Map();
  const shown = [];
  const opened = [];
  let focused = 0;
  let closed = 0;
  let claimed = 0;
  let skipped = 0;
  let clients = [];
  const self = {
    location: { origin: 'https://garden.example' },
    addEventListener: (name, handler) => listeners.set(name, handler),
    skipWaiting: async () => { skipped++; },
    registration: { showNotification: async (title, options) => { shown.push({ title, options }); } },
    clients: {
      claim: async () => { claimed++; },
      matchAll: async () => clients,
      openWindow: async url => { opened.push(url); },
    },
  };
  runInNewContext(await readFile(new URL('../public/online-push-sw.js', import.meta.url), 'utf8'), { self, URL });
  const dispatch = async (name, data = {}) => {
    const tasks = [];
    listeners.get(name)({ ...data, waitUntil: task => tasks.push(task) });
    await Promise.all(tasks);
  };
  return { listeners, shown, opened, dispatch,
    get focused() { return focused; }, get closed() { return closed; },
    get claimed() { return claimed; }, get skipped() { return skipped; },
    setClients: urls => { clients = urls.map(url => ({ url, focus: async () => { focused++; } })); },
    click: options => dispatch('notificationclick', {
      notification: { ...options, close: () => { closed++; } },
    }),
  };
}

const kinds = [
  ['care', '/online/care', /soil/i, /почв/i],
  ['photo', '/online/photos', /photo/i, /фото/i],
  ['gift', '/online/mail', /gift/i, /подар/i],
  ['message', '/online/messages', /messag/i, /сообщ/i],
  ['comment', '/online/feed', /comment/i, /коммент/i],
  ['test', '/online/settings#care-notifications', /test/i, /тест/i],
];

test('the worker replaces an older active version without installing a fetch handler', async () => {
  const w = await worker();
  assert.equal(w.listeners.has('fetch'), false);
  await w.dispatch('install');
  await w.dispatch('activate');
  assert.equal(w.skipped, 1);
  assert.equal(w.claimed, 1);
});

test('each allowed kind uses its own generic localized text and fixed same-origin destination', async () => {
  const w = await worker();
  for (const [kind, path, english, russian] of kinds) {
    for (const [language, pattern] of [['en', english], ['ru', russian]]) {
      await w.dispatch('push', { data: { json: () => ({ language, kind, title: 'UNTRUSTED', body: 'UNTRUSTED', url: 'https://evil.example', tag: 'UNTRUSTED' }) } });
      const { title, options } = w.shown.at(-1);
      assert.equal(title, 'BLOOMVERSE');
      assert.match(options.body, pattern);
      assert.equal(options.icon, '/online-icon-192.png');
      assert.equal(options.lang, language);
      assert.doesNotMatch(JSON.stringify(options), /UNTRUSTED|evil\.example/);
      await w.click(options);
      assert.equal(w.opened.at(-1), 'https://garden.example' + path);
    }
  }
  assert.equal(w.closed, 12);
  assert.equal(w.opened.length, 12);
});

test('unknown kind, malformed data, and legacy notification clicks fall back to care', async () => {
  const w = await worker();
  for (const json of [() => { throw new Error('invalid'); }, () => null, () => ({ kind: 'constructor' }), () => ({ kind: 'https://evil.example' })]) {
    await w.dispatch('push', { data: { json } });
    assert.match(w.shown.at(-1).options.body, /soil/i);
    await w.click(w.shown.at(-1).options);
    assert.equal(w.opened.at(-1), 'https://garden.example/online/care');
  }
  await w.click({ data: { kind: 'unknown', url: 'https://evil.example' } });
  assert.equal(w.opened.at(-1), 'https://garden.example/online/care');
});

test('notification click focuses an existing exact same-origin window', async () => {
  const w = await worker();
  w.setClients(['https://evil.example/online/care', 'https://garden.example/online/care']);
  await w.click({ data: { kind: 'care', url: 'https://evil.example' } });
  assert.equal(w.closed, 1);
  assert.equal(w.focused, 1);
  assert.equal(w.opened.length, 0);
});
