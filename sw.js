const CACHE_NAME = 'financas-alves-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.url.includes('firebaseio.com')) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

// Recebe o Push do Firebase mesmo com o app fechado
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { notification: { title: 'Finanças Alves', body: event.data ? event.data.text() : 'Você tem contas pendentes.' } };
  }

  const notif = payload.notification || payload.data || {};
  const title = notif.title || '🔔 Finanças Alves';
  const options = {
    body: notif.body || 'Toque para conferir os vencimentos do dia.',
    icon: './icon-192.png',
    badge: './icon-192.png',
    vibrate: [200, 100, 200],
    data: { url: notif.url || './' }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Abre o app ao tocar na notificação
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
