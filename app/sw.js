// Service Worker: hält alle App-Dateien auf dem Gerät, damit die App offline startet.
// Daten (Einträge, Einstellungen, eigenes Bild) liegen in IndexedDB und sind davon unberührt.
//
// Ablauf bei einer neuen Version: Die GitHub-Action setzt VERSION (Commit-Kennung). Dadurch
// ändert sich diese Datei, das Gerät lädt den neuen Worker im Hintergrund, er wartet, und die
// App zeigt „Neue Version“. Erst nach dem Tippen übernimmt er und die Seite lädt neu.

const VERSION = '__VERSION__';
const CACHE = `finanzen-${VERSION}`;

// Jede Datei aus app/ außer dieser. tests/sw.test.js prüft, dass keine fehlt.
const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'fonts/inter-latin.woff2',
  'fonts/inter-latin-ext.woff2',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon.svg',
  'js/app-store.js',
  'js/main.js',
  'js/lib/aggregate.js',
  'js/lib/bank.js',
  'js/lib/beleg.js',
  'js/lib/budget.js',
  'js/lib/categories.js',
  'js/lib/dates.js',
  'js/lib/donut.js',
  'js/lib/dropbox.js',
  'js/lib/entry.js',
  'js/lib/inbox.js',
  'js/lib/keypad.js',
  'js/lib/fx.js',
  'js/lib/fixed.js',
  'js/lib/money.js',
  'js/lib/reports.js',
  'js/lib/store.js',
  'js/lib/suggest.js',
  'js/lib/sync.js',
  'js/lib/ustva.js',
  'js/ui/bank-sheet.js',
  'js/ui/bank-view.js',
  'js/ui/budget-settings.js',
  'js/ui/budget-view.js',
  'js/ui/dom.js',
  'js/ui/donut.js',
  'js/ui/entry-sheet.js',
  'js/ui/list.js',
  'js/ui/overview.js',
  'js/ui/reports.js',
  'js/ui/router.js',
  'js/ui/sync-settings.js',
  'js/ui/sync.js',
  'js/ui/update.js',
  'js/ui/fx-sync.js',
  'js/ui/fixed.js',
  'js/ui/views.js',
  'js/ui/ustva.js',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' umgeht den HTTP-Cache, sonst könnten alte Dateien in die neue Version rutschen
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))),
  );
  // Kein skipWaiting hier: Die neue Version übernimmt erst, wenn Carina tippt.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('finanzen-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  // Nur eigene Dateien. Später Dropbox und Wechselkurse gehen direkt ins Netz.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Jede Seite der App ist dieselbe index.html (Ansichten laufen über #/…)
    event.respondWith(
      caches.match('index.html', { cacheName: CACHE }).then((cached) => cached || fetch(request)),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { cacheName: CACHE, ignoreSearch: true }).then((cached) => cached || fetch(request)),
  );
});
