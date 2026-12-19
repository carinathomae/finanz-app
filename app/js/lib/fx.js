// Fremdwährungen: Tageskurs der Europäischen Zentralbank über die Frankfurter-API.
// Was die EZB nicht führt (Sri Lanka, Vietnam), kommt aus der freien currency-api
// über jsDelivr. Beide kostenlos und ohne Anmeldung, verschickt wird nur Währung und Datum.
//
// kurs = Euro pro 1 Einheit der Fremdwährung, z. B. THB 0,0273.
// Der Kurs wird mit dem Eintrag gespeichert: alte Einträge ändern sich nie von selbst.
// Ohne Internet gilt der letzte bekannte Kurs, der Eintrag ist dann „Kurs vorläufig“.
import { updateEntry, localDate } from './entry.js';

export const API = 'https://api.frankfurter.dev/v1';
export const API_EXTRA = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api';

/** Alle wählbaren Währungen, Euro zuerst, Reiseländer weit oben. */
export const CURRENCIES = [
  ['EUR', 'Euro'], ['USD', 'US-Dollar'], ['GBP', 'Britisches Pfund'], ['CHF', 'Schweizer Franken'],
  ['THB', 'Thailändischer Baht'], ['IDR', 'Indonesische Rupiah'], ['LKR', 'Sri-Lanka-Rupie'],
  ['VND', 'Vietnamesischer Dong'], ['JPY', 'Japanischer Yen'], ['CNY', 'Chinesischer Yuan'],
  ['MYR', 'Malaysischer Ringgit'], ['SGD', 'Singapur-Dollar'], ['PHP', 'Philippinischer Peso'],
  ['KRW', 'Südkoreanischer Won'], ['HKD', 'Hongkong-Dollar'],
  ['INR', 'Indische Rupie'], ['AUD', 'Australischer Dollar'], ['NZD', 'Neuseeland-Dollar'],
  ['CAD', 'Kanadischer Dollar'], ['MXN', 'Mexikanischer Peso'], ['BRL', 'Brasilianischer Real'],
  ['ZAR', 'Südafrikanischer Rand'], ['TRY', 'Türkische Lira'], ['ILS', 'Israelischer Schekel'],
  ['DKK', 'Dänische Krone'], ['NOK', 'Norwegische Krone'], ['SEK', 'Schwedische Krone'],
  ['ISK', 'Isländische Krone'], ['PLN', 'Polnischer Złoty'], ['CZK', 'Tschechische Krone'],
  ['HUF', 'Ungarischer Forint'], ['RON', 'Rumänischer Leu'],
].map(([code, name]) => ({ code, name }));

const CODES = new Set(CURRENCIES.map((c) => c.code));
export const isCurrency = (code) => CODES.has(code);

/** Nicht bei der EZB: diese Kurse kommen aus der zweiten Quelle. */
const EXTRA = new Set(['LKR', 'VND']);

// Notfall-Kurse für den allerersten Eintrag ohne Internet (Stand 18.12.2026, je 1 €).
// Werden immer als „vorläufig“ gespeichert und online durch den Tageskurs ersetzt.
const FALLBACK_DATE = '2026-12-18';
const FALLBACK_PER_EUR = {
  AUD: 1.6548, BRL: 6.0752, CAD: 1.5453, CHF: 0.9293, CNY: 7.1757, CZK: 24.5, DKK: 7.4756,
  GBP: 0.83648, HKD: 8.3868, HUF: 365.7, IDR: 19717.36, ILS: 3.5508, INR: 98.813, ISK: 136.4,
  JPY: 172.87, KRW: 1439.74, LKR: 356.39, MXN: 21.3959, MYR: 4.4807, NOK: 10.7, NZD: 1.9989,
  PHP: 68.66, PLN: 4.4383, RON: 5.3497, SEK: 11.283, SGD: 1.3933, THB: 36.608, TRY: 55.0372,
  USD: 1.0704, VND: 27955, ZAR: 18.9676,
};

function fallbackRate(code) {
  const perEur = FALLBACK_PER_EUR[code];
  return perEur ? { kurs: Number((1 / perEur).toPrecision(6)), kursDatum: FALLBACK_DATE } : null;
}

/** Fremdbetrag (×100) in Euro-Cent. */
export const toEurCents = (betragCent, kurs) => Math.round(betragCent * kurs);

/** Euro-Cent in eine Fremdwährung (×100), für die Anzeigewährung. */
export const fromEurCents = (eurCent, kurs) => Math.round(eurCent / kurs);

async function getJson(url, fetchFn, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { signal: ctrl.signal });
    if (!res.ok) {
      const err = new Error(`Kurs nicht abrufbar (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const checkRate = (kurs) => {
  if (typeof kurs !== 'number' || !(kurs > 0)) throw new Error('Kurs fehlt in der Antwort');
  return kurs;
};

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Holt den Kurs eines Tages. Für Wochenenden liefert die EZB den letzten Werktag,
 * für Tage in der Zukunft fragen wir nach dem neuesten Kurs.
 */
export async function fetchRate(waehrung, datum, { fetchFn = globalThis.fetch, today = localDate(), timeoutMs = 6000 } = {}) {
  if (!isCurrency(waehrung) || waehrung === 'EUR') throw new Error(`Für ${waehrung} gibt es keinen Kurs.`);
  const day = datum > today ? 'latest' : datum;

  if (!EXTRA.has(waehrung)) {
    const data = await getJson(`${API}/${day}?base=${waehrung}&symbols=EUR`, fetchFn, timeoutMs);
    return { kurs: checkRate(data?.rates?.EUR), kursDatum: typeof data.date === 'string' ? data.date : day };
  }

  // Zweite Quelle: der heutige Kurs erscheint erst im Lauf des Tages, dann gilt der neueste
  const code = waehrung.toLowerCase();
  const load = async (d) => {
    const data = await getJson(`${API_EXTRA}@${d}/v1/currencies/${code}.json`, fetchFn, timeoutMs);
    return { kurs: checkRate(data?.[code]?.eur), kursDatum: typeof data.date === 'string' ? data.date : d };
  };
  try {
    return await load(day);
  } catch (err) {
    if (day === 'latest' || err.status !== 404 || daysBetween(day, today) > 3) throw err;
    return load('latest');
  }
}

/**
 * Kurs für einen neuen oder geänderten Eintrag. `cache` sind die zuletzt bekannten Kurse
 * ({ THB: { kurs, kursDatum } }), die Antwort enthält den aktualisierten Stand.
 */
export async function resolveRate(waehrung, datum, { cache = {}, fetchFn, today = localDate() } = {}) {
  if (waehrung === 'EUR') return { kurs: 1, kursDatum: datum, vorlaeufig: false, cache };
  try {
    const { kurs, kursDatum } = await fetchRate(waehrung, datum, { fetchFn, today });
    const known = cache[waehrung];
    const next = !known || kursDatum >= known.kursDatum ? { ...cache, [waehrung]: { kurs, kursDatum } } : cache;
    return { kurs, kursDatum, vorlaeufig: false, cache: next };
  } catch {
    const known = cache[waehrung] ?? fallbackRate(waehrung);
    if (!known) throw new Error(`Für ${waehrung} ist noch kein Kurs bekannt.`);
    return { kurs: known.kurs, kursDatum: known.kursDatum, vorlaeufig: true, cache };
  }
}

/**
 * Zieht vorläufige Kurse nach, sobald wieder Internet da ist.
 * Gibt nur die geänderten Einträge zurück. Bricht beim ersten Fehler ab (dann ist man offline).
 */
export async function refreshPending(entries, { fetchFn, today = localDate(), now = new Date() } = {}) {
  const pending = entries.filter((e) => e.kursVorlaeufig && e.waehrung !== 'EUR');
  const rates = new Map();
  const updated = [];
  for (const e of pending) {
    const key = `${e.waehrung} ${e.datum}`;
    if (!rates.has(key)) {
      try {
        rates.set(key, await fetchRate(e.waehrung, e.datum, { fetchFn, today }));
      } catch {
        break;
      }
    }
    const { kurs, kursDatum } = rates.get(key);
    updated.push(updateEntry(e, { kurs, kursDatum, kursVorlaeufig: false }, { now }));
  }
  return updated;
}
