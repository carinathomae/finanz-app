// Datumshelfer für lokale Datumsangaben im Format JJJJ-MM-TT.

const parse = (datum) => {
  const [y, m, d] = datum.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const format = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function addDays(datum, days) {
  const date = parse(datum);
  date.setDate(date.getDate() + days);
  return format(date);
}

export function monthOf(datum) {
  return datum.slice(0, 7);
}

/** Monat „JJJJ-MM“ um n Monate verschieben */
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** „Dezember 2026“ */
export function monthLabel(month) {
  return parse(`${month}-01`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** „Heute“, „Gestern“ oder z. B. „Di., 15. Dezember“ */
export function dayLabel(datum, today) {
  if (datum === today) return 'Heute';
  if (datum === addDays(today, -1)) return 'Gestern';
  return parse(datum).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });
}
