// Erinnerung an die vierteljährliche Umsatzsteuer-Voranmeldung (ab dem 1. Quartal 2027).
// Abgabe und Zahlung bis zum 10. nach Quartalsende (§ 18 Abs. 1 und 2 UStG).
// Fällt der 10. auf ein Wochenende, verschiebt sich die Frist auf den Montag (§ 108 Abs. 3 AO).
// Feiertage sind nicht eingerechnet.

export const USTVA_KEY = 'ustvaErledigt';
export const USTVA_START = '2027-Q1';

const pad = (n) => String(n).padStart(2, '0');

/** Quartal „JJJJ-Qn“ zu einem Datum JJJJ-MM-TT */
export function quarterOf(datum) {
  const y = Number(datum.slice(0, 4));
  const m = Number(datum.slice(5, 7));
  return `${y}-Q${Math.ceil(m / 3)}`;
}

/** Quartal davor */
export function previousQuarter(quarter) {
  const [y, q] = quarter.split('-Q').map(Number);
  return q === 1 ? `${y - 1}-Q4` : `${y}-Q${q - 1}`;
}

/** Fälliger Tag JJJJ-MM-TT: der 10. nach Quartalsende, Wochenende auf Montag geschoben */
export function dueDate(quarter) {
  const [y, q] = quarter.split('-Q').map(Number);
  const date = new Date(q === 4 ? y + 1 : y, q === 4 ? 0 : q * 3, 10);
  while (date.getDay() === 0 || date.getDay() === 6) date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** „1. Quartal 2027“ */
export function quarterLabel(quarter) {
  const [y, q] = quarter.split('-Q');
  return `${q}. Quartal ${y}`;
}

/**
 * Offene Voranmeldung oder null. Ab dem 1. Tag nach Quartalsende zeigt die App den Hinweis,
 * bis das Quartal als erledigt markiert ist. Ältere offene Quartale kommen zuerst.
 */
export function ustvaReminder(today, erledigt = []) {
  const done = new Set(erledigt);
  let quarter = previousQuarter(quarterOf(today));
  const open = [];
  while (quarter >= USTVA_START && open.length < 8) {
    if (!done.has(quarter)) open.unshift(quarter);
    quarter = previousQuarter(quarter);
  }
  if (!open.length) return null;
  const q = open[0];
  const faellig = dueDate(q);
  const tage = Math.round((new Date(faellig) - new Date(today)) / 86400000);
  return { quartal: q, faellig, tage, ueberfaellig: tage < 0 };
}
