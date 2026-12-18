// Offline cache for the Nagpur plan map.
// App files and data: served from cache instantly, refreshed in the background.
// Map tiles: served from cache if seen before, otherwise fetched once and kept (up to TILE_MAX).
const V = 'v1';
const SHELL = 'shell-' + V, DATA = 'data-' + V, TILES = 'tiles-v1', META = 'meta-v1';
const TILE_MAX = 12000;   // roughly 300-400 MB of imagery
const META_MAX = 2000;
const APP = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/osm.js', 'js/wayback.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/geoman/leaflet-geoman.min.js', 'vendor/geoman/leaflet-geoman.css',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'data/osm.json', 'data/wayback.json'];
const TILE_HOSTS = ['server.arcgisonline.com', 'wayback.maptiles.arcgis.com', 'tiles.maps.eox.at', 'tile.openstreetmap.org'];
const META_HOSTS = ['metadata.maptiles.arcgis.com', 's3-us-west-2.amazonaws.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(APP.filter(u => !u.startsWith('data/'))))
    .then(() => caches.open(DATA)).then(c => Promise.all(['data/osm.json', 'data/wayback.json'].map(u => c.add(u).catch(() => {}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, DATA, TILES, META].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// cached copy right away, fresh copy fetched behind it for next time
async function staleWhileRevalidate(req, cacheName, e) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreSearch: cacheName !== META });
  const net = fetch(req).then(r => { if (r.ok) { cache.put(req, r.clone()); if (cacheName === META && ++puts % 100 === 0) trim(META, META_MAX); } return r; }).catch(() => null);
  if (hit) { e.waitUntil(net); return hit; }
  return (await net) || new Response('', { status: 504 });
}
let puts = 0;
async function trim(cacheName, max) {
  const cache = await caches.open(cacheName), keys = await cache.keys();
  // oldest first: drop the oldest 10% once over the limit
  if (keys.length > max) await Promise.all(keys.slice(0, keys.length - Math.floor(max * 0.9)).map(k => cache.delete(k)));
}
async function cacheFirst(req, cacheName, max, e) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const r = await fetch(req);
    if (r.ok && r.type !== 'opaque') { cache.put(req, r.clone()); if (++puts % 200 === 0) e.waitUntil(trim(cacheName, max)); }
    return r;
  } catch (err) { return new Response('', { status: 504 }); }
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    e.respondWith(staleWhileRevalidate(req, u.pathname.includes('/data/') ? DATA : SHELL, e));
    return;
  }
  if (TILE_HOSTS.includes(u.hostname)) { e.respondWith(cacheFirst(req, TILES, TILE_MAX, e)); return; }
  if (META_HOSTS.includes(u.hostname)) { e.respondWith(staleWhileRevalidate(req, META, e)); return; }
  // everything else (OpenStreetMap live queries, search) goes straight to the network
});
