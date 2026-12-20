// Sicherung nach Dropbox: app.json schreiben, lesen und ohne Verlust zusammenführen.
// Geschrieben wird nur, wenn die Datei noch den Stand hat, den wir kennen (Revision).
import { SCHEMA_VERSION, validateEntry } from './entry.js';
import { SYNC_SETTINGS } from './store.js';
import { DropboxError } from './dropbox.js';

export const APP_FILE = '/app.json';
export const SYNC_KEY = 'sync'; // { rev, hash, zuletzt }

const broken = () => new DropboxError('kaputt', 'app.json in der Dropbox ist nicht lesbar. Es wurde nichts überschrieben.');

/** Inhalt ohne Zeitstempel der Datei, in fester Reihenfolge, damit gleiche Daten gleich aussehen. */
function content({ eintraege, einstellungen, korrekturen = {} }) {
  const settings = {};
  for (const key of SYNC_SETTINGS) if (einstellungen[key]) settings[key] = einstellungen[key];
  return {
    eintraege: [...eintraege].sort((a, b) => (a.id < b.id ? -1 : 1)),
    einstellungen: settings,
    korrekturen: Object.fromEntries(Object.keys(korrekturen).sort()
      .map((id) => [id, { kategorie: korrekturen[id].kategorie, geaendert: korrekturen[id].geaendert }])),
  };
}

async function hashOf(doc) {
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** app.json prüfen. Lieber abbrechen als etwas Unverstandenes überschreiben. */
export function parseAppFile(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { throw broken(); }
  if (doc?.schemaVersion > SCHEMA_VERSION) {
    throw new DropboxError('version', 'Die Sicherung stammt aus einer neueren App-Version. Bitte die App aktualisieren.');
  }
  const okEntry = (e) => typeof e?.id === 'string' && typeof e.geaendert === 'string'
    && (e.geloescht === true || (typeof e.erstellt === 'string' && validateEntry(e).length === 0));
  if (doc?.schemaVersion !== SCHEMA_VERSION || !Array.isArray(doc.eintraege) || !doc.eintraege.every(okEntry)) throw broken();
  const einstellungen = doc.einstellungen ?? {};
  if (!Object.values(einstellungen).every((s) => s && typeof s === 'object' && 'wert' in s)) throw broken();
  const korrekturen = doc.korrekturen ?? {};
  if (typeof korrekturen !== 'object' || Array.isArray(korrekturen)
    || !Object.values(korrekturen).every((k) => typeof k?.kategorie === 'string' && typeof k.geaendert === 'string')) throw broken();
  return content({ eintraege: doc.eintraege, einstellungen, korrekturen });
}

/** Einmal abgleichen. Gibt { geaendert } zurück: true, wenn aus der Dropbox etwas Neues kam. */
export async function syncOnce({ store, dropbox, now = () => new Date() }) {
  let { rev: knownRev, hash: knownHash } = await store.getSetting(SYNC_KEY, {});
  let changed = false;

  for (let attempt = 0; attempt < 4; attempt++) {
    let rev = await dropbox.fileRev(APP_FILE);
    if (rev && rev !== knownRev) {
      const remote = parseAppFile(await dropbox.readRev(rev));
      for (const e of remote.eintraege) changed = (await store.mergeEntry(e)) || changed;
      for (const [key, s] of Object.entries(remote.einstellungen)) changed = (await store.mergeSetting(key, s)) || changed;
      changed = (await store.mergeCorrections(remote.korrekturen)) || changed;
      knownRev = rev;
      knownHash = await hashOf(remote);
    }

    const local = content(await store.snapshot());
    const hash = await hashOf(local);
    if (!rev || hash !== knownHash) {
      const geaendert = now().toISOString();
      const uploaded = await dropbox.upload(APP_FILE, JSON.stringify({ schemaVersion: SCHEMA_VERSION, geaendert, ...local }), rev);
      if (!uploaded) continue; // jemand war schneller: neuen Stand holen und zusammenführen
      rev = uploaded;
    }
    await store.setSetting(SYNC_KEY, { rev, hash, zuletzt: now().toISOString() });
    return { geaendert: changed };
  }
  throw new DropboxError('server', 'Die Datei in der Dropbox ändert sich gerade ständig.');
}

/** Text für die Einstellungen. */
export function syncText({ phase, zuletzt }, now = new Date()) {
  if (phase === 'laeuft') return 'sichert …';
  if (phase === 'offline') return 'wartet auf Internet';
  if (phase === 'fehler') return 'hat nicht geklappt';
  if (!zuletzt) return 'noch nie';
  const d = new Date(zuletzt);
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `heute, ${time}`;
  return `${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${time}`;
}
