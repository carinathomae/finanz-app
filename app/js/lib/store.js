// Speicher der App. Im Browser IndexedDB, in Tests ein Speicher im Arbeitsspeicher.
// Beide „Backends“ haben dieselben Funktionen: get, put, delete, getAll und update (lesen und schreiben in einem Zug).

import { validateEntry } from './entry.js';
import { CATEGORIES } from './categories.js';

const STORES = ['entries', 'settings', 'files'];

// Diese Einstellungen wandern mit in die Dropbox-Sicherung. Ihre Änderungszeit steht unter „zeit:<name>“.
export const SYNC_SETTINGS = ['budgets', 'sichtbareKategorien', 'anzeigeWaehrung', 'fixkostenBestaetigt', 'ustvaErledigt'];
// Geänderte Kategorien von Bankbuchungen: { [bankId]: { kategorie, geaendert } }
const CORRECTIONS_KEY = 'korrekturen';
const timeKey = (key) => `zeit:${key}`;

const clone = (v) => (v === undefined || v instanceof Blob ? v : structuredClone(v));

/** Speicher im Arbeitsspeicher, für Tests. */
export function memoryBackend() {
  const data = new Map(STORES.map((s) => [s, new Map()]));
  return {
    async get(store, key) { return clone(data.get(store).get(key)); },
    async put(store, key, value) { data.get(store).set(key, clone(value)); },
    async delete(store, key) { data.get(store).delete(key); },
    async getAll(store) { return [...data.get(store).values()].map(clone); },
    async update(store, key, fn) { data.get(store).set(key, clone(fn(clone(data.get(store).get(key))))); },
  };
}

/** IndexedDB im Browser. Öffnet die Datenbank erst beim ersten Zugriff. */
export function idbBackend(name = 'finanzen', idb = globalThis.indexedDB) {
  let dbPromise;
  const open = () => (dbPromise ??= new Promise((resolve, reject) => {
    const req = idb.open(name, 1);
    req.onupgradeneeded = () => {
      for (const s of STORES) {
        if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

  async function run(store, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = action(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error);
      tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen'));
    });
  }

  return {
    get: (store, key) => run(store, 'readonly', (os) => os.get(key)),
    put: (store, key, value) => run(store, 'readwrite', (os) => os.put(value, key)).then(() => undefined),
    delete: (store, key) => run(store, 'readwrite', (os) => os.delete(key)).then(() => undefined),
    getAll: (store) => run(store, 'readonly', (os) => os.getAll()),
    update: (store, key, fn) => run(store, 'readwrite', (os) => {
      const req = os.get(key);
      req.onsuccess = () => os.put(fn(req.result), key);
      return req;
    }).then(() => undefined),
  };
}

const byNewest = (a, b) =>
  b.datum.localeCompare(a.datum) || b.erstellt.localeCompare(a.erstellt);

/** Gewinnt der Stand aus der Dropbox? Neuer gewinnt, bei Gleichstand nur eine Löschung. */
const remoteWins = (local, remote) =>
  !local || remote.geaendert > local.geaendert
  || (remote.geaendert === local.geaendert && Boolean(remote.geloescht) && !local.geloescht);

/** onChange läuft nach eigenen Änderungen, nicht nach dem Zusammenführen aus der Dropbox. */
export function createStore(backend, { onChange = () => {}, now = () => new Date() } = {}) {
  const visibleEntries = async () => (await backend.getAll('entries')).filter((e) => !e.geloescht);
  return {
    async saveEntry(entry) {
      const errors = validateEntry(entry);
      if (errors.length) throw new Error(errors.join(' '));
      await backend.put('entries', entry.id, entry);
      onChange();
      return entry;
    },
    async getEntry(id) {
      const e = await backend.get('entries', id);
      return e?.geloescht ? undefined : e;
    },
    /** Löscht den Inhalt und lässt nur eine Markierung stehen, sonst käme der Eintrag aus der Dropbox zurück. */
    async deleteEntry(id) {
      const time = now().toISOString();
      await backend.update('entries', id, (e) => ({
        id, geloescht: true, geaendert: e?.geaendert > time ? e.geaendert : time,
      }));
      onChange();
    },

    async allEntries() {
      return (await visibleEntries()).sort(byNewest);
    },

    /** Alle Einträge eines Monats („2026-12“), neueste oben. */
    async entriesForMonth(month) {
      if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`Monat muss JJJJ-MM sein, nicht „${month}“.`);
      const all = await visibleEntries();
      return all.filter((e) => e.datum.startsWith(`${month}-`)).sort(byNewest);
    },

    async getSetting(key, fallback) {
      const value = await backend.get('settings', key);
      return value === undefined ? fallback : value;
    },
    async setSetting(key, value) {
      await backend.put('settings', key, value);
      if (!SYNC_SETTINGS.includes(key)) return;
      await backend.put('settings', timeKey(key), now().toISOString());
      onChange();
    },
    corrections: async () => (await backend.get('settings', CORRECTIONS_KEY)) ?? {},
    async setCorrection(bankId, kategorie) {
      if (!CATEGORIES.some((c) => c.id === kategorie)) throw new Error('Diese Kategorie gibt es nicht.');
      await backend.update('settings', CORRECTIONS_KEY, (all) => ({ ...all, [bankId]: { kategorie, geaendert: now().toISOString() } }));
      onChange();
    },
    /** Korrekturen aus der Dropbox übernehmen, je Buchung gewinnt die neuere. true = hier hat sich etwas geändert. */
    async mergeCorrections(remote) {
      let changed = false;
      await backend.update('settings', CORRECTIONS_KEY, (local = {}) => {
        const newer = Object.entries(remote).filter(([id, r]) => !local[id] || r.geaendert > local[id].geaendert);
        changed = newer.length > 0;
        return { ...local, ...Object.fromEntries(newer) };
      });
      return changed;
    },

    deleteSetting: (key) => backend.delete('settings', key),

    /** Alles für app.json: Einträge samt Löschmarkierungen, Einstellungen mit Änderungszeit und Korrekturen. */
    async snapshot() {
      const einstellungen = {};
      for (const key of SYNC_SETTINGS) {
        const wert = await backend.get('settings', key);
        if (wert !== undefined) einstellungen[key] = { wert, geaendert: (await backend.get('settings', timeKey(key))) ?? '' };
      }
      return { eintraege: await backend.getAll('entries'), einstellungen, korrekturen: await this.corrections() };
    },
    /** Eintrag aus der Dropbox übernehmen, wenn er neuer ist. true = hier hat sich etwas geändert. */
    async mergeEntry(remote) {
      let changed = false;
      await backend.update('entries', remote.id, (local) => {
        changed = remoteWins(local, remote);
        return changed ? remote : local;
      });
      return changed;
    },
    async mergeSetting(key, { wert, geaendert = '' }) {
      if (!SYNC_SETTINGS.includes(key)) return false;
      const local = await backend.get('settings', key);
      const localTime = (await backend.get('settings', timeKey(key))) ?? '';
      if (local !== undefined && geaendert <= localTime) return false;
      await backend.put('settings', key, wert);
      await backend.put('settings', timeKey(key), geaendert);
      return true;
    },

    getFile: (key) => backend.get('files', key),
    setFile: (key, blob) => backend.put('files', key, blob),
    deleteFile: (key) => backend.delete('files', key),
    allFiles: () => backend.getAll('files'),
  };
}
