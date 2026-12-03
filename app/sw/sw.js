// Intone's service worker: it makes the app work offline. Nothing else.
//
// - On install it stores every file the build produced (the list is written
//   into this file at build time, see vite.config.ts) in one versioned cache.
// - Every request is answered from that cache. A request for something that is
//   not in it (there should be none) goes to the network, unchanged.
// - It never caches anything it fetched itself, never touches another origin,
//   and never sends a request the page did not make, apart from the install.
// - A new version waits until every tab on the old one is closed, so a running
//   session never has its files swapped under it.
//
// The cache name and the file list below are filled in when the app is built.
const CACHE = 'intone-__VERSION__';
const FILES = __PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('intone-') && key !== CACHE).map((key) => caches.delete(key))))
      // The very first install has no older version, so taking control of the open page is safe.
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // A page load of any path is the app's one page.
  const target = request.mode === 'navigate' ? '/index.html' : request;
  // ignoreVary: the files do not vary by request header, but a server may still send "Vary: Origin",
  // and a module script's request carries an Origin the install-time request did not.
  event.respondWith(caches.match(target, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(request)));
});
