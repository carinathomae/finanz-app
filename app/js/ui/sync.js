// Wann gesichert wird: beim Öffnen, kurz nach jeder Änderung, beim Zurückkehren und wenn das Internet wiederkommt.
import { store } from '../app-store.js';
import { createDropbox } from '../lib/dropbox.js';
import { syncOnce, SYNC_KEY } from '../lib/sync.js';
import { syncBank, BANK_REV_KEY } from '../lib/bank.js';
import { uploadBelege } from '../lib/beleg.js';

const AFTER_CHANGE_MS = 1500; // mehrere Änderungen kurz hintereinander gemeinsam hochladen
const RETRY_MS = 60_000;

export const dropbox = createDropbox({ store });

let phase = 'bereit'; // bereit, laeuft, offline, fehler
let message = '';
let running = null;
let again = false;
let timer;

const announce = (next, text = '') => {
  phase = next;
  message = text;
  window.dispatchEvent(new CustomEvent('sync-status'));
};

export async function syncStatus() {
  const { zuletzt } = await store.getSetting(SYNC_KEY, {});
  return { phase, message, zuletzt };
}

async function run() {
  if ((await dropbox.status()) !== 'verbunden') return;
  if (navigator.onLine === false) {
    announce('offline');
    return;
  }
  announce('laeuft');
  try {
    const { geaendert } = await syncOnce({ store, dropbox });
    if (geaendert) window.dispatchEvent(new CustomEvent('entries-changed'));
    // Erst die eigene Sicherung, dann die Bankdaten: eine kaputte bank.json hält die Sicherung nie auf
    if (await syncBank({ store, dropbox })) window.dispatchEvent(new CustomEvent('entries-changed'));
    // Belegfotos zuletzt: sie sind groß und sollen die Sicherung nicht aufhalten
    if (await uploadBelege({ store, dropbox })) window.dispatchEvent(new CustomEvent('entries-changed'));
    announce('bereit');
  } catch (err) {
    if (err.art === 'getrennt' || err.art === 'neu-verbinden') {
      announce('bereit');
      return;
    }
    if (!err.art) console.error(err);
    announce(err.art === 'offline' ? 'offline' : 'fehler', err.art ? err.message : 'Die Sicherung hat nicht geklappt.');
    if (!err.art || err.art === 'offline' || err.art === 'server') schedule(RETRY_MS);
  }
}

/** Jetzt sichern. Läuft schon etwas, folgt danach genau ein weiterer Durchgang. */
export function syncNow() {
  clearTimeout(timer);
  timer = undefined;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await run();
    } while (again);
  })().finally(() => { running = null; });
  return running;
}

function schedule(ms) {
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

export async function disconnectDropbox() {
  const revoked = await dropbox.disconnect();
  await store.deleteSetting(SYNC_KEY);
  await store.deleteSetting(BANK_REV_KEY);
  phase = 'bereit';
  return revoked;
}

export function setupSync() {
  syncNow();
  window.addEventListener('daten-geaendert', () => schedule(AFTER_CHANGE_MS));
  window.addEventListener('online', syncNow);
  window.addEventListener('offline', syncNow);
  document.addEventListener('visibilitychange', () => {
    // Beim Verlassen Wartendes sofort losschicken, beim Zurückkehren nachsehen
    if (document.visibilityState === 'visible' || timer) syncNow();
  });
}
