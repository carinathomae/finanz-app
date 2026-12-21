// Kontoauszug in den Dropbox-Ordner „Eingang“ legen. Gelesen wird er nur am PC, nie in der App.
import { localDate } from './entry.js';
import { addDays, monthOf, shiftMonth } from './dates.js';

export const UPLOAD_KEY = 'letzterUpload';
export const REMINDER_DAY = 5;

/**
 * Erinnerung an die CSV des Vormonats: ab dem 5. jedes Monats, bis in diesem Monat etwas hochgeladen wurde
 * oder bank.json den ganzen Vormonat schon abdeckt. Gibt den fehlenden Monat (JJJJ-MM) zurück oder null.
 */
export function uploadReminder(today, letzterUpload = null, bankStand = null) {
  if (Number(today.slice(8, 10)) < REMINDER_DAY) return null;
  const month = monthOf(today);
  if (letzterUpload && monthOf(letzterUpload) === month) return null;
  const previous = shiftMonth(month, -1);
  if (bankStand && bankStand >= addDays(`${month}-01`, -1)) return null;
  return previous;
}

const MAX_BYTES = 10 * 1024 * 1024;

/** Verständliche Fehlermeldung oder null, wenn die Datei passt. */
export function checkStatement({ name, size }) {
  if (!/\.(csv|pdf)$/i.test(name)) return 'Bitte eine CSV- oder PDF-Datei wählen.';
  if (!size) return 'Die Datei ist leer.';
  if (size > MAX_BYTES) return 'Die Datei ist größer als 10 MB.';
  return null;
}

/** „Eingang/JJJJ-MM-TT_<Originalname>“, ohne Zeichen, die Windows oder Dropbox nicht mögen. */
export function inboxPath(name, today = localDate()) {
  const safe = name.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  const ext = safe.slice(safe.lastIndexOf('.'));
  return `/Eingang/${today}_${safe.slice(0, -ext.length).slice(0, 100).trim() || 'Auszug'}${ext}`;
}

/** Lädt die Datei hoch und gibt den Namen im Eingang zurück. */
export async function uploadStatement(file, { dropbox, today }) {
  const problem = checkStatement(file);
  if (problem) throw Object.assign(new Error(problem), { art: 'datei' });
  let bytes;
  try {
    bytes = await file.arrayBuffer(); // erst ganz lesen, dann senden: kein halber Upload
  } catch {
    throw Object.assign(new Error('Die Datei lässt sich nicht lesen. Liegt sie schon auf dem iPhone?'), { art: 'datei' });
  }
  return dropbox.uploadNew(inboxPath(file.name, today), bytes);
}
