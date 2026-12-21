// Ein Eintrag = eine Ausgabe. Beträge in Cent, Datum als lokales JJJJ-MM-TT.

export const SCHEMA_VERSION = 1;

// Zur Auswahl stehen nur Karte und Bar. Welche Bank es war, klärt der Abgleich mit den Auszügen.
export const KONTEN = {
  karte: 'Karte',
  bar: 'Bar',
};

// Bankkonten in bank.json und in Einträgen aus älteren App-Versionen. Sie zählen alle als Karte.
const BANKKONTEN = new Set(['sparkasse', 'revolut', 'paypal']);
export const isKonto = (konto) => Object.hasOwn(KONTEN, konto) || BANKKONTEN.has(konto);
export const zahlart = (konto) => (konto === 'bar' ? 'bar' : 'karte');

// Karte bleibt vorläufig bis zum Abgleich, Bar steht auf keinem Auszug
const statusFor = (konto) => (zahlart(konto) === 'karte' ? 'vorlaeufig' : 'endgueltig');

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
  if (!isKonto(e.konto)) errors.push('Zahlungsart ist unbekannt.');
  if (typeof e.waehrung !== 'string' || !/^[A-Z]{3}$/.test(e.waehrung)) errors.push('Währung ist ungültig.');
  if (typeof e.kurs !== 'number' || !(e.kurs > 0)) errors.push('Kurs ist ungültig.');
  if (!Number.isInteger(e.betragEurCent) || e.betragEurCent < 0) errors.push('Euro-Betrag ist ungültig.');
  if (typeof e.notiz !== 'string') errors.push('Notiz ist ungültig.');
  // Dateiname des Belegfotos im Dropbox-Ordner „Belege“, nur bei Ausgaben mit Foto
  if (e.beleg !== undefined && (typeof e.beleg !== 'string' || !e.beleg)) errors.push('Beleg ist ungültig.');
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
  const konto = input.konto ?? 'karte';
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
    ...(input.beleg !== undefined && { beleg: input.beleg }),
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
