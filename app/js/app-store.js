// Der eine Speicher der App, geteilt von allen Bildschirmen.
import { createStore, idbBackend } from './lib/store.js';

export const store = createStore(idbBackend());

// iOS bitten, die Daten nicht bei Speichermangel zu löschen
navigator.storage?.persist?.().catch(() => {});
