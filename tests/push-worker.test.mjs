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
  let clients = [];
  const self = {
    location: { origin: 'https://garden.example' },
    addEventListener: (name, handler) => listeners.set(name, handler),
    skipWaiting: async () => {},
    registration: { showNotification: async (title, options) => { shown.push({ title, options }); } },
    clients: {
      claim: async () => {},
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
    setClients: urls => { clients = urls.map(url => ({ url, focus: async () => { focused++; } })); },
    notification: { data: { url: 'https://evil.example' }, close: () => { closed++; } },
  };
}

test('push worker never intercepts fetch and only renders its own localized care/test text', async () => {
  const w = await worker();
  assert.equal(w.listeners.has('fetch'), false);
  await w.dispatch('push', { data: { json: () => ({ language: 'ru', kind: 'care', body: 'UNTRUSTED' }) } });
  assert.equal(w.shown[0].title, 'BLOOMVERSE');
  assert.match(w.shown[0].options.body, /почву/);
  assert.doesNotMatch(w.shown[0].options.body, /UNTRUSTED/);
  assert.equal(w.shown[0].options.icon, '/online-icon-192.png');
  await w.dispatch('push', { data: { json: () => ({ language: 'en', kind: 'test' }) } });
  assert.match(w.shown[1].options.body, /test notification/);
  await w.dispatch('push', { data: { json: () => { throw Error('invalid'); } } });
  assert.equal(w.shown.length, 3);
  assert.match(w.shown[2].options.body, /soil/i);
});

test('notification click only opens same-origin care and focuses an existing exact window', async () => {
  const w = await worker();
  await w.dispatch('notificationclick', { notification: w.notification });
  assert.deepEqual(w.opened, ['https://garden.example/online/care']);
  assert.equal(w.closed, 1);
  w.setClients(['https://evil.example/online/care', 'https://garden.example/online/care']);
  await w.dispatch('notificationclick', { notification: w.notification });
  assert.equal(w.focused, 1);
  assert.equal(w.opened.length, 1);
});
