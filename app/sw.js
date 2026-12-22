// Cache only the public application shell. Auth, API responses and user media never enter CacheStorage.
const CACHE = 'belkhi-shell-release';
const SHELL = ['./login.css?v=1','./deal.js','./deal.css','./deal-files.js','./deal-files.css','./workspace-crm/document-storage.js', './', './offline.html', './style.css?v=20261210-templates', './accounts.css?v=20261202-1', './workspace.css?v=20261220-owner', './design-tokens.css?v=20261112-pill-2', './tender-wizard.css?v=20261119-compact-2', './tender-feed.css?v=20261210-templates', './pwa.css', './pwa.js', './manifest.webmanifest'];
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('belkhi-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request,{cache:"no-cache"}).catch(() => caches.match('./offline.html'))); return;
  }
  if (!/\.(?:js|css|jpg|png|svg|webmanifest)$/.test(url.pathname)) return;
  event.respondWith(fetch(event.request, /\.(?:js|css)$/.test(url.pathname) ? {cache:"no-cache"} : {}).then(response => {
    if (response.ok) { const copy = response.clone(); event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy))); }
    return response;
  }).catch(() => caches.match(event.request)));
});
