/* global self, URL */

const notificationRoutes = { care: '/online/care', photo: '/online/photos', gift: '/online/mail', message: '/online/messages', comment: '/online/feed', test: '/online/settings#care-notifications' };
const notificationText = {
  en: {
    care: 'Time to check the soil. Water only if needed.',
    photo: 'How has your green friend grown? Add a new photo to its story.',
    gift: 'A gift from a friend is waiting in your plant’s mailbox!',
    message: 'A friend has written to your plant. Open your messages.',
    comment: 'A friend commented on your plant’s post.',
    test: 'This browser received a BLOOMVERSE test notification.',
  },
  ru: {
    care: 'Пора проверить почву. Поливайте только при необходимости.',
    photo: 'Как подрос ваш зелёный друг? Добавьте новое фото в историю растения.',
    gift: 'В почте вашего растения ждёт подарок от друга!',
    message: 'Друг написал вашему растению. Загляните в сообщения.',
    comment: 'Друг оставил комментарий к публикации вашего растения.',
    test: 'Этот браузер получил тестовое уведомление BLOOMVERSE.',
  },
};
const safeKind = value => typeof value === 'string' && Object.hasOwn(notificationRoutes, value) ? value : 'care';

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json(); } catch { payload = undefined; }
  const lang = payload?.language === 'ru' ? 'ru' : 'en';
  const kind = safeKind(payload?.kind);
  event.waitUntil(self.registration.showNotification('BLOOMVERSE', {
    body: notificationText[lang][kind],
    icon: '/online-icon-192.png',
    lang,
    tag: 'bloomverse-' + kind,
    data: { kind },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(notificationRoutes[safeKind(event.notification.data?.kind)], self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => client.url === target);
    if (existing) await existing.focus();
    else await self.clients.openWindow(target);
  })());
});
