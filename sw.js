// オフラインでも開けるようにアプリ本体をキャッシュ（ネット優先、失敗時はキャッシュ）
const CACHE = 'kintore-log-v21';
const FILES = ['./', './index.html', './css/app.css', './manifest.webmanifest', './js/app.js', './js/core.js', './js/util.js', './js/parser.js', './js/stats.js', './js/store.js', './js/apply.js', './js/charts.js', './js/seed-log.js', './js/views-main.js', './js/views-record.js', './js/views-data.js', './js/ocr.js', './js/coach.js', './js/foods.js', './js/illust.js', './js/feedback.js', './js/views-food.js', './js/exguide.js', './js/protein-table.js', './js/steps.js', './js/stepsparse.js', './js/foodsearch.js', './js/food-db.js', './js/food-generic.js', './js/ocr-clean.js', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' })).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
