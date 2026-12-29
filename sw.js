/* CardX service worker — v1
 * Caches same-origin static media and offers a repeat-visit offline shell fallback.
 * Never caches API, checkout, Firebase, account, or order data.
 */
'use strict';
const VERSION = 'cardx-static-v2';
const SHELL = ['./shop.webmanifest', './favicon.png', './apple-touch-icon.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './logo.jpg', './splash.jpg'];
const STATIC_EXT = /\.(?:png|jpe?g|webp|avif|gif|svg|ico|woff2?)$/i;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cardx-static-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || /firebase|firestore|auth|razorpay|checkout|order|wallet/i.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    // sirf home page offline ke liye save hota hai; admin/policies kabhi uski jagah nahi
    const home = new URL('./', self.location).pathname;
    if (url.pathname !== home && url.pathname !== home + 'index.html') return;
    event.respondWith(fetch(req).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(VERSION).then(cache => cache.put('./index.html', copy)).catch(() => {}));
      }
      return response;
    }).catch(async () => (await caches.match('./index.html')) || Response.error()));
    return;
  }
  if (STATIC_EXT.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(req);
      const update = fetch(req).then(response => {
        if (response && response.ok && response.type === 'basic') cache.put(req, response.clone()).catch(() => {});
        return response;
      }).catch(() => null);
      return hit || (await update) || Response.error();
    })());
  }
});
// ===== Push notification =====
self.addEventListener('push', event => {
  let msg = {};
  try { msg = event.data.json(); } catch (e) {}
  const d = msg.data || msg;
  event.waitUntil(self.registration.showNotification(d.title || 'CardX', {
    body: d.body || '',
    icon: d.icon || './icon-192.png',
    image: d.image || undefined,
    data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  let url = new URL(event.notification.data?.url || './', self.location.href);
  if (url.origin !== self.location.origin) url = new URL('./', self.location.href);
  event.waitUntil(self.clients.openWindow(url.href));
});
