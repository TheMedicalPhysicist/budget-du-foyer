// Service worker minimal : met en cache les fichiers de l'appli uniquement.
// Les données passent par Firestore, qui a son propre cache hors ligne.
const CACHE = 'budget-v21';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  // Les autres applis du foyer partagent cette adresse : on ne touche qu'à nos propres copies.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('budget-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Fichiers compilés : leur nom change à chaque version, on peut donc servir la copie locale tout de suite.
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(e.request).then((c) => c || fetch(e.request).then((r) => {
      if (r.ok) { const k = r.clone(); caches.open(CACHE).then((cache) => cache.put(e.request, k)); }
      return r;
    })));
    return;
  }
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then((cache) => cache.put(e.request, c)); }
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match(new URL('./', self.registration.scope).href)))
  );
});

// Notifications envoyées par la tâche « Notifications » (Firebase Cloud Messaging, message de données).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data?.json() || {}; } catch { d = {}; }
  const n = d.data || d.notification || {};
  e.waitUntil(self.registration.showNotification(n.title || 'Budget du foyer', {
    body: n.body || '', icon: 'icone-192.png', badge: 'icone-192.png', tag: n.tag || undefined, data: { url: n.url || './' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    return c ? c.focus().then((w) => w?.navigate?.(url)) : self.clients.openWindow(url);
  }));
});
