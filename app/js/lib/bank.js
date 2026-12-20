// bank.json lesen (schreibt nur Claude am PC) und mit den eigenen Einträgen zusammenrechnen.
// Gespeicherte Einträge bleiben dabei unverändert, das Ergebnis ist nur für die Anzeige und die Summen.
import { categoryById } from './categories.js';
import { isKonto, zahlart } from './entry.js';
import { addDays } from './dates.js';
import { DropboxError } from './dropbox.js';

export const BANK_FILE = '/bank.json';
export const BANK_KEY = 'bank';
export const BANK_REV_KEY = 'bankRev';
export const BANK_SCHEMA = 1;

// Kartenzahlungen landen oft erst Tage später auf dem Auszug. So lange gilt ein Eintrag nicht als vermisst.
const BOOKING_DELAY_DAYS = 5;

const ARTEN = new Set(['ausgabe', 'einnahme', 'fixkosten', 'umbuchung']);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isText = (s) => typeof s === 'string';
// Auszüge und Buchungen ohne Angabe gehören zur Sparkasse
const kontoOf = (x) => x.konto ?? 'sparkasse';

/** Text aus bank.json prüfen. Ist etwas kaputt, gilt die ganze Datei nicht und der alte Stand bleibt. */
export function parseBank(text) {
  const fail = () => new DropboxError('bank', 'bank.json ist nicht lesbar. Die App nutzt den letzten Stand weiter.');
  let bank;
  try { bank = JSON.parse(text); } catch { throw fail(); }
  if (bank?.schemaVersion > BANK_SCHEMA) {
    throw new DropboxError('bank', 'bank.json braucht eine neuere App-Version. Bitte die App aktualisieren.');
  }
  if (bank?.schemaVersion !== BANK_SCHEMA) throw fail();
  const lists = ['auszuege', 'buchungen', 'paare', 'fixkosten', 'monatskarten'];
  for (const name of lists) if (!Array.isArray(bank[name] ?? [])) throw fail();
  const ok = (bank.auszuege ?? []).every((a) => isDate(a?.von) && isDate(a.bis) && isKonto(kontoOf(a)))
    && (bank.buchungen ?? []).every((b) => isText(b?.id) && isDate(b.datum) && ARTEN.has(b.art) && isKonto(kontoOf(b))
      && Number.isInteger(b.betragCent) && b.betragCent > 0)
    && (bank.paare ?? []).every((p) => isText(p?.bankId) && isText(p.eintragId));
  if (!ok) throw fail();
  return bank;
}

const byNewest = (a, b) => b.datum.localeCompare(a.datum) || b.erstellt.localeCompare(a.erstellt);

/** Eintrag mit Betrag und Datum der Bank, aber eigener Kategorie und Notiz. */
function matched(entry, b) {
  const foreign = entry.waehrung !== 'EUR';
  return {
    ...entry,
    datum: b.datum,
    betragCent: foreign ? entry.betragCent : b.betragCent,
    betragEurCent: b.betragCent,
    kursVorlaeufig: false,
    status: 'abgeglichen',
    original: entry,
  };
}

const fromBank = (b, korrekturen) => ({
  id: `bank:${b.id}`,
  bankId: b.id,
  datum: b.datum,
  betragCent: b.betragCent,
  waehrung: 'EUR',
  kurs: 1,
  betragEurCent: b.betragCent,
  kategorie: categoryById(korrekturen[b.id]?.kategorie ?? b.kategorie).id,
  konto: kontoOf(b),
  notiz: (b.gegenpartei || b.zweck || '').trim(),
  status: 'auszug',
  erstellt: b.datum,
});

/**
 * Einträge und Bankbuchungen zusammenführen, neueste oben. Status in der Anzeige:
 * 'abgeglichen' (steht auch auf dem Auszug), 'auszug' (nur auf dem Auszug),
 * 'fehlt' (vorläufiger Eintrag mit Karte, alle Auszüge für den Tag sind da, aber keine Buchung), sonst wie gespeichert.
 * Einnahmen, Fixkosten und Umbuchungen zählen nie, auch nicht wenn ein Eintrag dazu gehört.
 * korrekturen: in der App geänderte Kategorien von Buchungen ohne eigenen Eintrag.
 */
export function mergeBank(entries, bank, korrekturen = {}) {
  const bookings = new Map((bank?.buchungen ?? []).map((b) => [b.id, b]));
  const known = new Set(entries.map((e) => e.id));
  const pairs = new Map(); // Eintrag → Buchung, jede höchstens einmal
  const used = new Set();
  for (const { bankId, eintragId } of bank?.paare ?? []) {
    if (!bookings.has(bankId) || !known.has(eintragId) || used.has(bankId) || pairs.has(eintragId)) continue;
    pairs.set(eintragId, bookings.get(bankId));
    used.add(bankId);
  }

  // Ein Eintrag verrät nicht, welche Bank es war. Deshalb müssen für den Tag die Auszüge aller Banken da sein,
  // von denen es bis dahin schon welche gab.
  const covered = (datum) => {
    const begun = (bank?.auszuege ?? []).filter((a) => a.von <= datum);
    const open = new Set(begun.map(kontoOf));
    for (const a of begun) if (datum <= a.bis) open.delete(kontoOf(a));
    return begun.length > 0 && open.size === 0;
  };
  const missing = (e) => e.status === 'vorlaeufig' && !e.geprueft && zahlart(e.konto) === 'karte'
    && covered(e.datum) && covered(addDays(e.datum, BOOKING_DELAY_DAYS));

  const own = [];
  for (const e of entries) {
    const b = pairs.get(e.id);
    if (!b) own.push(missing(e) ? { ...e, status: 'fehlt', original: e } : e);
    else if (b.art === 'ausgabe') own.push(matched(e, b));
  }
  const rest = [...bookings.values()].filter((b) => b.art === 'ausgabe' && !used.has(b.id)).map((b) => fromBank(b, korrekturen));
  return [...own, ...rest].sort(byNewest);
}

/** Neue bank.json holen, falls es eine gibt. true = hier hat sich etwas geändert. */
export async function syncBank({ store, dropbox }) {
  const rev = await dropbox.fileRev(BANK_FILE);
  if (!rev || rev === await store.getSetting(BANK_REV_KEY)) return false;
  await store.setSetting(BANK_KEY, parseBank(await dropbox.readRev(rev)));
  await store.setSetting(BANK_REV_KEY, rev);
  return true;
}
