// Service worker: makes the app open and run with no connection at all.
//
// Everything the app needs is precached on install, so a session at the gym with no
// signal behaves exactly like one at home. Your logs never travel — they live in
// IndexedDB on the phone — so the only thing the network was ever needed for was
// fetching these files.

const VERSION = 'v2';
const CACHE = `fitness-coach-${VERSION}`;

// Written by build.mjs from the files it actually copied into dist/.
// It used to be a hand-kept list "in step with build.mjs", which is precisely
// how an offline app loses a module nobody remembered to add and only fails
// once you are at the gym with no signal.
const ASSETS = ['./', /* __BUILD_ASSETS__ */];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // Individually, so one bad path cannot leave the app uninstallable.
      .then((c) => Promise.all(ASSETS.map((a) => c.add(new Request(a, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // How the app learns a newer version exists: never answered from a cache.
  if (url.pathname.endsWith('/version.json')) return;

  // Navigations: serve the shell from cache so launching offline works, and
  // refresh it in the background when there is a connection.
  if (req.mode === 'navigate') {
    e.respondWith(
      caches.match('index.html').then((hit) => {
        const live = fetch(req)
          .then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put('index.html', res.clone()));
            return res;
          })
          .catch(() => hit);
        return hit || live;
      }),
    );
    return;
  }

  // Everything else: cache first (instant, offline-proof), revalidate after.
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) {
        fetch(req)
          .then((res) => { if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone())); })
          .catch(() => {});
        return hit;
      }
      return fetch(req)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => new Response('offline', { status: 503, statusText: 'offline' }));
    }),
  );
});
