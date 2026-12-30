// Minimal service worker — caches the app shell so it installs and opens fast.
const CACHE = 'befalia-os-v69';
const SHELL = ['./index.html', './packing-panel.js', './business-panel.js', './cert-render.js', './academy-panel.js', './finance-panel.js', './subscriptions-panel.js', './aboutme-panel.js', './dating-panel.js', './social-panel.js', './social-setup.html', './home-panel.js', './food-panel.js', './health-panel.js', './relate-panel.js', './chat-panel.js', './people-panel.js', './kitchen-panel.js', './manifest.webmanifest', './favicon.ico', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);
  // Cross-origin photos (Notion/S3) must stay browser-managed. Intercepting
  // them makes the service worker fetch fail even when the image itself loads.
  if (url.origin !== self.location.origin) return;
  // Never cache API calls — always go to network for fresh Notion data.
  if (url.pathname.indexOf('/api/') === 0) return;
  if (url.pathname === '/build.json' || url.pathname === '/build.json/') return;
  e.respondWith(
    fetch(e.request).catch(function () { return caches.match(e.request); })
  );
});
