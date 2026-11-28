/* global self, URL */

const carePath = '/online/care';
const notificationText = {
  en: { care: 'Time to check the soil. Water only if needed.', test: 'This browser received a BLOOMVERSE test notification.' },
  ru: { care: 'Пора проверить почву. Поливайте только при необходимости.', test: 'Этот браузер получил тестовое уведомление BLOOMVERSE.' },
};

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json(); } catch { payload = undefined; }
  const lang = payload?.language === 'ru' ? 'ru' : 'en';
  const kind = payload?.kind === 'test' ? 'test' : 'care';
  event.waitUntil(self.registration.showNotification('BLOOMVERSE', {
    body: notificationText[lang][kind],
    icon: '/online-icon-192.png',
    lang,
    tag: kind === 'test' ? 'bloomverse-care-test' : 'bloomverse-care',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(carePath, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => client.url === target);
    if (existing) await existing.focus();
    else await self.clients.openWindow(target);
  })());
});
