// Summen für die Übersicht. Alle Beträge in Euro-Cent (betragEurCent).
import { monthOf, daysInMonth } from './dates.js';
import { SCHEMA_VERSION } from './entry.js';

/**
 * Zusammenfassung eines Monats.
 * Laufender Monat: „heute“ und Tagesschnitt bis heute.
 * Vergangener Monat: kein „heute“, Schnitt über alle Tage des Monats.
 */
export function summarizeMonth(entries, month, today) {
  const inMonth = entries.filter((e) => monthOf(e.datum) === month);
  const total = inMonth.reduce((sum, e) => sum + e.betragEurCent, 0);

  const currentMonth = monthOf(today);
  const isCurrent = month === currentMonth;
  const days = isCurrent ? Number(today.slice(8, 10)) : month < currentMonth ? daysInMonth(month) : 0;

  const sums = new Map();
  for (const e of inMonth) sums.set(e.kategorie, (sums.get(e.kategorie) ?? 0) + e.betragEurCent);
  const byCategory = [...sums]
    .map(([kategorie, cent]) => ({ kategorie, cent, anteil: total ? cent / total : 0 }))
    .sort((a, b) => b.cent - a.cent);

  return {
    month,
    isCurrent,
    total,
    today: isCurrent ? inMonth.filter((e) => e.datum === today).reduce((s, e) => s + e.betragEurCent, 0) : null,
    days,
    average: days ? Math.round(total / days) : 0,
    count: inMonth.length,
    byCategory,
  };
}

/** Frühester Monat mit Einträgen (Grenze fürs Zurückblättern), sonst der aktuelle. */
export function firstMonth(entries, currentMonth) {
  let first = currentMonth;
  for (const e of entries) {
    const m = monthOf(e.datum);
    if (m < first) first = m;
  }
  return first;
}

/** Inhalt der Export-Datei: alle Einträge plus Angaben zur Datei. */
export function buildExport(entries, now = new Date()) {
  return {
    app: 'finanzen',
    schemaVersion: SCHEMA_VERSION,
    exportiert: now.toISOString(),
    anzahl: entries.length,
    eintraege: entries,
  };
}
