// Der eine Speicher der App, geteilt von allen Bildschirmen.
import { createStore, idbBackend } from './lib/store.js';

// Eigene Änderungen melden, damit die Sicherung nach Dropbox anläuft
export const store = createStore(idbBackend(), {
  onChange: () => window.dispatchEvent(new CustomEvent('daten-geaendert')),
});

// iOS bitten, die Daten nicht bei Speichermangel zu löschen
navigator.storage?.persist?.().catch(() => {});
