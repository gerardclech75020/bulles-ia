// Réseau d'abord, copie hors ligne en secours : le contenu n'est jamais figé.
const CACHE = 'bulles-v2';
const FILES = ['./', 'style.css', 'app.js', 'i18n.js', 'config.js', 'manifest.webmanifest', 'data/categories.json', 'data/platforms.json', 'data/health.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bulles-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  const fresh = url.searchParams.has('fresh'); // demande explicite du bouton Analyser : pas de secours, l'échec doit se voir
  const key = url.origin + url.pathname;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // GitHub Pages autorise 10 minutes de copie locale : no-cache fait vérifier chaque fichier auprès du serveur.
      const r = await (e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' }));
      if (r.ok) e.waitUntil(cache.put(key, r.clone()));
      return r;
    } catch (err) {
      const hit = !fresh && (await cache.match(key) || (e.request.mode === 'navigate' && await cache.match('./')));
      if (hit) return hit;
      throw err;
    }
  })());
});
