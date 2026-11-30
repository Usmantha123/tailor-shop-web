/* Service worker: keeps the app working without internet.
   - The page and its files are cached; the latest version is fetched when online.
   - Data is NOT cached here: the page keeps it in IndexedDB and syncs via /api/sync. */
const CACHE = 'ts-tailor-v2';
const SHELL = ['/', '/static/css/app.css', '/static/js/app.js', '/manifest.webmanifest',
               '/static/icons/icon-192.png', '/static/icons/icon-512.png'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
    e.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    if (url.origin === location.origin && url.pathname.startsWith('/api/')) return;   // always live

    // Fonts from Google: cache first (so Urdu font works offline after the first visit)
    if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
        e.respondWith(caches.open(CACHE).then(async c => {
            const hit = await c.match(req);
            if (hit) return hit;
            const res = await fetch(req);
            c.put(req, res.clone());
            return res;
        }));
        return;
    }
    if (url.origin !== location.origin) return;

    // App page + files: try the network (fresh version), fall back to the cache when offline.
    const key = req.mode === 'navigate' ? '/' : req;
    e.respondWith((async () => {
        const c = await caches.open(CACHE);
        try {
            const res = await Promise.race([fetch(req), timeout(5000)]);
            if (res && res.ok) c.put(key, res.clone());
            return res;
        } catch (err) {
            const hit = await c.match(key, { ignoreSearch: true });
            if (hit) return hit;
            throw err;
        }
    })());
});
