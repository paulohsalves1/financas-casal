// REGRA DE ATUALIZAÇÃO: Sempre que alterar o index.html ou qualquer arquivo em js/, incremente a versão abaixo
const CACHE_NAME = 'financas-alves-v3.66-modular';

const CORE_ASSETS = [
  './',
  './index.html',
  './sw.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './js/auth.js',
  './js/config.js',
  './js/navegacao.js',
  './js/transacoes.js',
  './js/cartoes.js',
  './js/contas.js',
  './js/planejamento-previsoes.js',
  './js/casal-regras.js',
  './js/importacao-backup.js',
  './js/sync.js',
  './js/push.js',
  './js/utils-graficos.js',
  './js/main.js',
  './vendor/tailwind-3.4.17.css',
  './vendor/fontawesome-6.5.1.min.css',
  './vendor/webfonts/fa-solid-900.woff2',
  './vendor/webfonts/fa-regular-400.woff2',
  './vendor/webfonts/fa-brands-400.woff2',
  './vendor/webfonts/fa-v4compatibility.woff2',
  './vendor/chart-4.4.1.umd.min.js',
  './vendor/xlsx-0.18.5.full.min.js',
  './vendor/lz-string-1.5.0.min.js',
  './vendor/alpine-3.13.5.min.js',
  './vendor/firebase-app-compat-10.14.1.js',
  './vendor/firebase-messaging-compat-10.14.1.js',
  './vendor/firebase-auth-compat-10.14.1.js',
  './vendor/firebase-database-compat-10.14.1.js'
];

// Suporte a Notificações Push em Segundo Plano (Firebase Cloud Messaging - Web/PWA)
try {
  importScripts('./vendor/firebase-app-compat-10.14.1.js');
  importScripts('./vendor/firebase-messaging-compat-10.14.1.js');

  if (!firebase.apps.length) {
    firebase.initializeApp({
      apiKey: "AIzaSyBODcAfLJ1gOw35KgYNPw8TTwP9XO2rbCI",
      authDomain: "financas-paulo-isabela.firebaseapp.com",
      databaseURL: "https://financas-paulo-isabela-default-rtdb.firebaseio.com",
      projectId: "financas-paulo-isabela",
      storageBucket: "financas-paulo-isabela.firebasestorage.app",
      messagingSenderId: "851470825434",
      appId: "1:851470825434:web:5ebd4d84747cfb5e0cf2e3"
    });
  }

  const messaging = firebase.messaging();
  messaging.onBackgroundMessage((payload) => {
    const title = (payload.notification && payload.notification.title) || (payload.data && payload.data.title) || 'Finanças Alves';
    const body = (payload.notification && payload.notification.body) || (payload.data && payload.data.body) || 'Você tem lançamentos pendentes para conferir.';
    return self.registration.showNotification(title, {
      body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: 'financas-alves-push',
      data: { url: (payload.data && payload.data.url) || './' }
    });
  });
} catch (err) {
  console.warn('FCM background listener indisponível no Service Worker:', err);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Nunca servir cache estático para o Firebase Realtime Database ou Firebase Auth
  if (
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('firebasedatabase.app') ||
    url.hostname.includes('googleapis.com')
  ) {
    return;
  }

  // Navegação (index.html): busca na rede ignorando cache HTTP para atualizar rápido, com fallback offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then(
            (cached) => cached || caches.match('./index.html') || caches.match('./')
          )
        )
    );
    return;
  }

  // Módulos locais (./js/*.js): network-first com cache local para evitar mistura de versões entre módulos
  if (url.origin === self.location.origin && url.pathname.includes('/js/')) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Demais recursos estáticos (CDNs, ícones, fontes): cache primeiro com atualização em segundo plano
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && (response.status === 200 || response.type === 'opaque')) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
