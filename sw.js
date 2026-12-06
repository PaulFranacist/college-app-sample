/* Keeps the app's pages on the phone so it opens without internet, and carries notifications (OneSignal). */
try { importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js"); } catch (e) {}

const CACHE = "three-ravens-v2";
const FILES = ["./", "index.html", "courses.html", "journal.html", "groups.html", "more.html", "alerts.html", "support.html",
  "app.css", "app.js", "manifest.webmanifest", "data/courses.json", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("three-ravens-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Fresh copy when online (given up after 4 seconds on a weak signal), the saved copy otherwise.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cached = await caches.match(e.request, { ignoreSearch: true });
    try {
      const net = fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; });
      return cached ? await Promise.race([net, new Promise((_, no) => setTimeout(no, 4000))]).catch(() => cached) : await net;
    } catch (err) {
      return cached || (await caches.match("index.html")) || Response.error();
    }
  })());
});
