// Speicher der App. Im Browser IndexedDB, in Tests ein Speicher im Arbeitsspeicher.
// Beide „Backends“ haben dieselben vier Funktionen: get, put, delete, getAll.

import { validateEntry } from './entry.js';

const STORES = ['entries', 'settings', 'files'];

const clone = (v) => (v === undefined || v instanceof Blob ? v : structuredClone(v));

/** Speicher im Arbeitsspeicher, für Tests. */
export function memoryBackend() {
  const data = new Map(STORES.map((s) => [s, new Map()]));
  return {
    async get(store, key) { return clone(data.get(store).get(key)); },
    async put(store, key, value) { data.get(store).set(key, clone(value)); },
    async delete(store, key) { data.get(store).delete(key); },
    async getAll(store) { return [...data.get(store).values()].map(clone); },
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
  };
}

const byNewest = (a, b) =>
  b.datum.localeCompare(a.datum) || b.erstellt.localeCompare(a.erstellt);

export function createStore(backend) {
  return {
    async saveEntry(entry) {
      const errors = validateEntry(entry);
      if (errors.length) throw new Error(errors.join(' '));
      await backend.put('entries', entry.id, entry);
      return entry;
    },
    getEntry: (id) => backend.get('entries', id),
    deleteEntry: (id) => backend.delete('entries', id),

    async allEntries() {
      return (await backend.getAll('entries')).sort(byNewest);
    },

    /** Alle Einträge eines Monats („2026-12“), neueste oben. */
    async entriesForMonth(month) {
      if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`Monat muss JJJJ-MM sein, nicht „${month}“.`);
      const all = await backend.getAll('entries');
      return all.filter((e) => e.datum.startsWith(`${month}-`)).sort(byNewest);
    },

    async getSetting(key, fallback) {
      const value = await backend.get('settings', key);
      return value === undefined ? fallback : value;
    },
    setSetting: (key, value) => backend.put('settings', key, value),
    deleteSetting: (key) => backend.delete('settings', key),

    getFile: (key) => backend.get('files', key),
    setFile: (key, blob) => backend.put('files', key, blob),
    deleteFile: (key) => backend.delete('files', key),
  };
}
