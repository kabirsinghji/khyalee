/* Lets the admin page open with no signal, so a thought can be written down anywhere. Only admin.html uses it. It always
   asks the network first and falls back on the last copy it saw; GitHub is never answered from here. */
var FILES = ['admin.html', 'style.css', 'draft.css', 'draft.js', 'notes.js', 'graph.js', 'favicon.svg', 'data/khyal.json', 'fonts/eb-garamond-12-regular.woff2', 'fonts/eb-garamond-12-italic.woff2', 'fonts/ibm-plex-mono-latin-400-normal.woff2'];
self.addEventListener('install', function (e) { self.skipWaiting(); e.waitUntil(caches.open('khyal-admin').then(function (c) { return c.addAll(FILES); })); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); e.waitUntil(caches.open('khyal-admin').then(function (c) { return c.put(e.request, copy); })); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || Response.error(); }); }));
});
