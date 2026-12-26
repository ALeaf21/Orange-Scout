const CACHE = 'orange-scout-v11';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'config.js', 'manifest.json', 'icon.svg', 'src/forms/definitions.js', 'src/forms/render.js', 'src/components/data.js', 'src/components/charts.js', 'src/components/events.js', 'src/components/teams.js', SDK + 'app.js', SDK + 'auth.js', SDK + 'firestore.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(Promise.all([
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('orange-scout-') && key !== CACHE).map(key => caches.delete(key)))),
  clients.claim()
])));
// Network first so updates arrive; cache when offline.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(u.hostname))) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});