// Ein Eintrag = eine Ausgabe. Beträge in Cent, Datum als lokales JJJJ-MM-TT.

export const SCHEMA_VERSION = 1;

export const KONTEN = {
  sparkasse: 'Sparkasse',
  bar: 'Bar',
  revolut: 'Revolut',
  paypal: 'PayPal-Guthaben',
};

// Für diese Konten gibt es Kontoauszüge: Einträge bleiben vorläufig bis zum Abgleich
const MIT_AUSZUG = new Set(['sparkasse', 'revolut']);
const statusFor = (konto) => (MIT_AUSZUG.has(konto) ? 'vorlaeufig' : 'endgueltig');

export function localDate(d = new Date()) {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const isValidDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
};

/** Gibt eine Liste verständlicher Fehlermeldungen zurück, leer = gültig. */
export function validateEntry(e) {
  const errors = [];
  if (!Number.isInteger(e.betragCent) || e.betragCent <= 0) errors.push('Betrag muss größer als 0 sein.');
  if (!isValidDate(e.datum)) errors.push('Datum ist ungültig.');
  if (typeof e.kategorie !== 'string' || e.kategorie === '') errors.push('Bitte eine Kategorie wählen.');
  if (!(e.konto in KONTEN)) errors.push('Konto ist unbekannt.');
  if (typeof e.waehrung !== 'string' || !/^[A-Z]{3}$/.test(e.waehrung)) errors.push('Währung ist ungültig.');
  if (typeof e.kurs !== 'number' || !(e.kurs > 0)) errors.push('Kurs ist ungültig.');
  if (!Number.isInteger(e.betragEurCent) || e.betragEurCent < 0) errors.push('Euro-Betrag ist ungültig.');
  if (typeof e.notiz !== 'string') errors.push('Notiz ist ungültig.');
  return errors;
}

function assertValid(e) {
  const errors = validateEntry(e);
  if (errors.length) throw new Error(errors.join(' '));
  return e;
}

/** Legt einen neuen Eintrag an. Wirft einen Fehler, wenn etwas fehlt. */
export function createEntry(input, { now = new Date(), id = crypto.randomUUID() } = {}) {
  const waehrung = input.waehrung ?? 'EUR';
  const kurs = waehrung === 'EUR' ? 1 : input.kurs;
  const konto = input.konto ?? 'sparkasse';
  const e = {
    id,
    schemaVersion: SCHEMA_VERSION,
    datum: input.datum ?? localDate(now),
    betragCent: input.betragCent,
    waehrung,
    kurs,
    betragEurCent: Math.round(input.betragCent * kurs),
    // Tag des Kurses (Wochenende: letzter Werktag) und ob er noch nachgezogen werden muss
    kursDatum: waehrung === 'EUR' ? null : (input.kursDatum ?? null),
    kursVorlaeufig: waehrung !== 'EUR' && Boolean(input.kursVorlaeufig),
    kategorie: input.kategorie,
    konto,
    notiz: (input.notiz ?? '').trim(),
    status: statusFor(konto),
    erstellt: now.toISOString(),
    geaendert: now.toISOString(),
  };
  return assertValid(e);
}

/** Ändert einen Eintrag und gibt eine neue Kopie zurück. ID und Erstellzeit bleiben. */
export function updateEntry(entry, changes, { now = new Date() } = {}) {
  const next = { ...entry, ...changes, id: entry.id, erstellt: entry.erstellt, geaendert: now.toISOString() };
  if (next.waehrung === 'EUR') Object.assign(next, { kurs: 1, kursDatum: null, kursVorlaeufig: false });
  next.betragEurCent = Math.round(next.betragCent * next.kurs);
  next.notiz = (next.notiz ?? '').trim();
  if ('konto' in changes && entry.status !== 'abgeglichen') next.status = statusFor(next.konto);
  return assertValid(next);
}
