import { startRouter } from './ui/router.js';
import { applyBackground } from './ui/background.js';
import { openEntrySheet } from './ui/entry-sheet.js';
import { renderEntries } from './ui/list.js';
import { renderOverview } from './ui/overview.js';
import { store } from './app-store.js';
import { migrateCategory } from './lib/categories.js';
import { renderReports, renderSettings } from './ui/views.js';
import { renderFixed } from './ui/fixed.js';
import { setupUpdates } from './ui/update.js';
import { setupTheme } from './ui/theme.js';
import { setupFxSync } from './ui/fx-sync.js';

// Offline-Betrieb zuerst, unabhängig davon, ob der Rest gleich klappt
setupUpdates();
setupTheme();

// Kein Zoomen mit zwei Fingern: iOS ignoriert user-scalable=no, deshalb die Gesten selbst abfangen
for (const type of ['gesturestart', 'gesturechange']) {
  document.addEventListener(type, (ev) => ev.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', (ev) => {
  if (ev.touches.length > 1) ev.preventDefault();
}, { passive: false });

const routes = {
  uebersicht: { title: 'Übersicht', render: renderOverview },
  buchungen: { title: 'Buchungen', render: renderEntries },
  fixkosten: { title: 'Fixkosten', render: renderFixed },
  reports: { title: 'Reports', render: renderReports },
  einstellungen: { title: 'Einstellungen', render: renderSettings },
};

// Erst das Bild laden, damit die Einstellungen wissen, ob ein eigenes gesetzt ist
await applyBackground();

// Einträge mit gestrichenen Kategorien einmalig umziehen (z. B. Events → Fun)
for (const entry of await store.allEntries()) {
  const moved = migrateCategory(entry);
  if (moved) await store.saveEntry(moved);
}

// Vorläufige Wechselkurse nachziehen, sobald Internet da ist
setupFxSync();

// Kopfzeile wird beim Scrollen zur Glasleiste
const topbar = document.querySelector('.topbar');
const onScroll = () => topbar.classList.toggle('is-scrolled', window.scrollY > 8);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const router = startRouter({
  routes,
  fallback: 'uebersicht',
  viewEl: document.getElementById('view'),
  titleEl: document.getElementById('view-title'),
});

// Nach Speichern, Ändern oder Löschen die aktuelle Ansicht neu zeichnen
window.addEventListener('entries-changed', () => router.refresh());

document.getElementById('add-btn').addEventListener('click', () => openEntrySheet());
