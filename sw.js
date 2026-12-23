/* The admin page no longer works offline: the Zibaldone, which needed that, has moved to a site of its own. A browser that
   still has the old worker picks this one up, which clears what it kept and removes itself. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.delete('khyal-admin').then(function () { return self.registration.unregister(); })); });
