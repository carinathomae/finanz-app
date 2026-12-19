// Budget-Anzeige auf der Übersicht: Runterzähl-Zeilen, Fortschrittsbalken, Hinweis-Leiste, Monatsleiste.
// Erscheint nur, wenn ein Budget eingeschaltet ist. Rechnung in lib/budget.js.
import { el, icon } from './dom.js';
import { categoryById } from '../lib/categories.js';
import { formatCents } from '../lib/money.js';
import { dayLabel } from '../lib/dates.js';

const WARN = ['M12 4l9 16H3z', 'M12 10v4', 'M12 17h.01'];
const ALERT = ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 8v5', 'M12 16h.01'];

/** Dünner Balken: wie viel vom Budget verbraucht ist. Über 100 % rot und voll. */
export function meter(spent, budget, label) {
  const over = spent > budget;
  const pct = Math.min(100, Math.round((spent / budget) * 100));
  return el('div', {
    class: `meter${over ? ' is-over' : ''}`, role: 'meter',
    'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(budget), 'aria-valuenow': String(Math.min(spent, budget)),
  }, el('span', { class: 'meter__fill', style: `width:${pct}%` }));
}

/** „Noch 16,60 € von 40,00 €“ oder rot „8,20 € drüber“ */
export function restLine(b) {
  return b.over
    ? el('p', { class: 'kpi__sub is-over' }, `${formatCents(b.over)} drüber`)
    : el('p', { class: 'kpi__sub' }, `Noch ${formatCents(b.rest)} von ${formatCents(b.budget)}`);
}

function hintText(h) {
  if (h.art === 'tag') return `Tagesbudget heute um ${formatCents(h.over)} überschritten`;
  if (h.art === 'monat') {
    return h.cent > h.budget
      ? `Monatsbudget um ${formatCents(h.cent - h.budget)} überschritten`
      : h.stufe === 100
        ? 'Monatsbudget ist aufgebraucht'
        : `Monatsbudget zu ${Math.floor((h.cent / h.budget) * 100)} % verbraucht`;
  }
  return `${categoryById(h.kategorie).short}: ${formatCents(h.cent)} von ${formatCents(h.grenze)}`;
}

/** Hinweis-Leiste: Symbol und Text, nie nur Farbe. 80 % = Achtung (gelb), 100 % = drüber (rot). */
export function hintBar(hinweise) {
  if (!hinweise.length) return null;
  return el('div', { class: 'card hints', role: 'status' },
    el('ul', { class: 'list' }, hinweise.map((h) =>
      el('li', { class: `hint hint--${h.stufe === 100 ? 'bad' : 'warn'}` },
        el('span', { class: 'hint__icon' }, icon(h.stufe === 100 ? ALERT : WARN)),
        el('span', {}, hintText(h)),
        el('span', { class: 'visually-hidden' }, h.stufe === 100 ? '(überschritten)' : '(Achtung)')))));
}

/**
 * Monatsleiste: eine Säule pro Tag, gestrichelte Linie = Tagesbudget.
 * Säule über der Linie = Tag drüber (rot). Antippen zeigt Datum und Betrag.
 */
export function dayChart(tage, budget, today) {
  const MAX = 1.6; // Säulen bis 160 % des Budgets, darüber abgeschnitten
  const lineAt = (1 / MAX) * 100;
  const overDays = tage.filter((d) => d.status === 'rot').length;
  const pastDays = tage.filter((d) => d.status !== 'zukunft').length;

  const caption = el('p', { class: 'days__caption', 'aria-live': 'polite' },
    overDays ? `${overDays} von ${pastDays} ${pastDays === 1 ? 'Tag' : 'Tagen'} über dem Tagesbudget` : `Bisher kein Tag über dem Tagesbudget`);
  const summary = caption.textContent;

  const bars = el('div', {
    class: 'days__bars', role: 'img',
    'aria-label': `${summary}. Tagesbudget ${formatCents(budget)}.`,
    style: `--line:${lineAt}%`,
  },
  el('span', { class: 'days__line', 'aria-hidden': 'true' }),
  tage.map((d) => {
    const h = d.status === 'zukunft' ? 0 : Math.min(d.cent / budget, MAX) / MAX;
    return el('span', {
      class: `days__bar is-${d.status}`,
      style: `--h:${(h * 100).toFixed(1)}%`,
      title: `${dayLabel(d.datum, today)}: ${formatCents(d.cent)}`,
    });
  }));

  // Ganze Breite ist Tippfläche: Spalte aus der Position bestimmen
  let selected = -1;
  bars.addEventListener('click', (ev) => {
    const rect = bars.getBoundingClientRect();
    const i = Math.min(tage.length - 1, Math.max(0, Math.floor(((ev.clientX - rect.left) / rect.width) * tage.length)));
    bars.children[selected + 1]?.classList.remove('is-picked');
    if (i === selected) {
      selected = -1;
      caption.textContent = summary;
      return;
    }
    selected = i;
    bars.children[i + 1].classList.add('is-picked');
    const d = tage[i];
    caption.textContent = d.status === 'zukunft'
      ? `${dayLabel(d.datum, today)}: noch nicht`
      : `${dayLabel(d.datum, today)}: ${formatCents(d.cent)}${d.cent > budget ? `, ${formatCents(d.cent - budget)} drüber` : ''}`;
  });

  return el('div', { class: 'card days' },
    el('div', { class: 'days__head' },
      el('span', {}, 'Tage im Monat'),
      el('span', { class: 'days__legend' },
        el('span', { class: 'days__key days__key--line', 'aria-hidden': 'true' }), `${formatCents(budget)} pro Tag`)),
    bars,
    el('div', { class: 'days__axis', 'aria-hidden': 'true' },
      el('span', {}, '1.'), el('span', {}, `${tage.length}.`)),
    caption);
}
