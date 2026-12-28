// Keeps the whole app on the phone so it opens without a connection.
// Change VERSION whenever you publish changes, or phones keep the old copy.
const VERSION = '1.0.1';
const CACHE = `can-keeper-${VERSION}`;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'app.css',
  'app.js', 'backup.js', 'barcode.js', 'config.js', 'dates.js', 'db.js', 'ingredients.js', 'lookup.js',
  'match.js', 'model.js', 'recipe-data.js', 'scanner.js',
  'zxing-reader.js', 'zxing_reader.wasm',
  'barlow-latin-400-normal.woff2', 'barlow-latin-500-normal.woff2', 'barlow-latin-600-normal.woff2',
  'barlow-condensed-latin-600-normal.woff2', 'barlow-condensed-latin-700-normal.woff2',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('can-keeper-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
