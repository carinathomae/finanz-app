// Belegfotos für Business-Ausgaben. Die App legt sie im Dropbox-Ordner „Belege“ ab,
// am PC verschiebt /finanzen sie in den Ordner für Business-Belege.
import { updateEntry } from './entry.js';

export const BELEG_DIR = '/Belege';
const FILE_PREFIX = 'beleg:';

const UMLAUTE = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };

/** Teil eines Dateinamens: Umlaute ausgeschrieben, Leerzeichen als Bindestrich, nur Buchstaben, Ziffern und Bindestriche. */
function part(text) {
  return text
    .replace(/[äöüÄÖÜß]/g, (c) => UMLAUTE[c])
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

const euro = (cents) => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;

/**
 * Dateiname wie im Belegordner: JJJJ-MM-TT_Anbieter_Was_Betrag.ext
 * Das erste Wort der Notiz ist der Anbieter, der Rest beschreibt, was es war. Betrag in Euro.
 */
export function belegName({ datum, notiz = '', betragEurCent }, ext = 'jpg') {
  const [anbieter = '', ...rest] = notiz.trim().split(/\s+/);
  const parts = [datum, part(anbieter) || 'Beleg', part(rest.join(' ')), euro(betragEurCent)].filter(Boolean);
  return `${parts.join('_')}.${ext}`;
}

/** Foto merken, bis es hochgeladen ist (auch ohne Internet). */
export function queueBeleg(store, entry, blob) {
  return store.setFile(`${FILE_PREFIX}${entry.id}`, { art: 'beleg', id: entry.id, name: entry.beleg, blob });
}

export const pendingBeleg = (store, id) => store.getFile(`${FILE_PREFIX}${id}`);

/**
 * Wartende Fotos hochladen. Gelöschte Ausgaben verlieren ihr Foto.
 * Vergibt Dropbox wegen eines gleichen Namens einen anderen, steht der neue Name in der Ausgabe.
 * Gibt die Zahl der hochgeladenen Fotos zurück.
 */
export async function uploadBelege({ store, dropbox }) {
  const waiting = (await store.allFiles()).filter((f) => f?.art === 'beleg');
  let count = 0;
  for (const f of waiting) {
    const key = `${FILE_PREFIX}${f.id}`;
    const entry = await store.getEntry(f.id);
    if (!entry) {
      await store.deleteFile(key);
      continue;
    }
    const name = await dropbox.uploadNew(`${BELEG_DIR}/${f.name}`, f.blob);
    await store.deleteFile(key);
    if (name && name !== entry.beleg) await store.saveEntry(updateEntry(entry, { beleg: name }));
    count += 1;
  }
  return count;
}
