// Übersicht: Monat wählen (Pfeile oder Wischen), Summen, Kategorien mit Beträgen.
// Nur variable Kosten; Fixkosten haben ihre eigene Seite.
import { el, icon, emptyState } from './dom.js';
import { store } from '../app-store.js';
import { categoryById, catStyle } from '../lib/categories.js';
import { localDate } from '../lib/entry.js';
import { monthOf, shiftMonth, monthLabel } from '../lib/dates.js';
import { formatCents } from '../lib/money.js';
import { summarizeMonth, firstMonth } from '../lib/aggregate.js';
import { donutChart } from './donut.js';
import { entryRow } from './list.js';

const PREV = ['M15 5l-7 7 7 7'];
const NEXT = ['M9 5l7 7-7 7'];
const COINS = ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9 9.5c0-1 1.3-1.8 3-1.8s3 .8 3 1.8-1.3 1.6-3 2-3 1-3 2 1.3 1.8 3 1.8 3-.8 3-1.8', 'M12 6v1.7M12 16.3V18'];

// Gewählter Monat bleibt beim Wechsel zwischen den Tabs erhalten
let selectedMonth = null;
let selectedCat = null;

const pct = (anteil) => `${Math.round(anteil * 100)} %`;

function kpi(label, value, sub) {
  return el('div', { class: 'card' },
    el('p', { class: 'kpi__label' }, label),
    el('p', { class: 'kpi__value' }, value),
    sub && el('p', { class: 'kpi__sub' }, sub));
}

// Kreisdiagramm plus Legende (größte Kategorie oben, mit Betrag und Anteil).
// Antippen eines Stücks oder einer Zeile hebt die Kategorie hervor und zeigt ihre Buchungen.
function categoryChart(summary, selected, onSelect) {
  return el('div', { class: 'card chart-card' },
    donutChart(summary.byCategory, { selected, onSelect }),
    el('ul', { class: 'list cat-list' }, summary.byCategory.map(({ kategorie, cent, anteil }) => {
      const cat = categoryById(kategorie);
      const isSel = kategorie === selected;
      return el('li', {},
        el('button', {
          class: `cat-row cat-scope${selected && !isSel ? ' is-dimmed' : ''}`,
          type: 'button',
          style: catStyle(cat),
          'aria-pressed': String(isSel),
          'aria-label': `${cat.name}, ${formatCents(cent)}, ${pct(anteil)}${isSel ? ', Buchungen werden angezeigt' : ''}`,
          onclick: () => onSelect(kategorie),
        },
        el('span', { class: 'cat-icon' }, icon(cat.icon)),
        el('span', { class: 'cat-row__name' }, cat.short),
        el('span', { class: 'cat-row__amount' }, formatCents(cent)),
        el('span', { class: 'cat-row__pct' }, pct(anteil))));
    })));
}

function categoryEntries(entries, month, kategorie, today) {
  const list = entries
    .filter((e) => monthOf(e.datum) === month && categoryById(e.kategorie).id === kategorie)
    .sort((a, b) => b.datum.localeCompare(a.datum) || (b.erstellt ?? '').localeCompare(a.erstellt ?? ''));
  return el('div', { class: 'stack' },
    el('p', { class: 'section-title' }, `Buchungen · ${categoryById(kategorie).short}`),
    el('div', { class: 'card day' }, el('ul', { class: 'list entries' }, list.map((e) => entryRow(e, today)))));
}

export async function renderOverview(root) {
  const today = localDate();
  const current = monthOf(today);
  const entries = await store.allEntries();
  const earliest = firstMonth(entries, current);

  if (!selectedMonth || selectedMonth > current || selectedMonth < earliest) selectedMonth = current;
  const month = selectedMonth;
  const s = summarizeMonth(entries, month, today);

  const go = (n) => {
    const next = shiftMonth(month, n);
    if (next > current || next < earliest) return;
    selectedMonth = next;
    selectedCat = null;
    rerender();
  };
  const rerender = () => {
    root.replaceChildren();
    renderOverview(root);
  };
  const select = (id) => {
    selectedCat = selectedCat === id ? null : id;
    rerender();
  };
  if (selectedCat && !s.byCategory.some((c) => c.kategorie === selectedCat)) selectedCat = null;

  const canPrev = month > earliest;
  const canNext = month < current;
  const name = monthLabel(month).split(' ')[0];

  const nav = el('div', { class: 'month-nav' },
    el('button', {
      class: 'icon-btn month-nav__btn', type: 'button', 'aria-label': 'Vorheriger Monat',
      disabled: !canPrev, onclick: () => go(-1),
    }, icon(PREV)),
    el('h2', { class: 'month-nav__label', 'aria-live': 'polite' }, monthLabel(month)),
    el('button', {
      class: 'icon-btn month-nav__btn', type: 'button', 'aria-label': 'Nächster Monat',
      disabled: !canNext, onclick: () => go(1),
    }, icon(NEXT)),
  );

  const average = s.days ? `Ø ${formatCents(s.average)} pro Tag` : null;
  const kpis = s.isCurrent
    ? el('div', { class: 'kpis' },
      kpi('Heute ausgegeben', formatCents(s.today)),
      kpi('Diesen Monat', formatCents(s.total), average))
    : el('div', { class: 'kpis' },
      kpi(`Im ${name}`, formatCents(s.total), `${s.count} ${s.count === 1 ? 'Ausgabe' : 'Ausgaben'}`),
      kpi('Pro Tag', formatCents(s.average), 'im Schnitt'));

  const body = s.count === 0
    ? el('div', { class: 'card' }, emptyState({
      iconPaths: COINS,
      title: s.isCurrent ? 'Noch keine Ausgaben' : `Keine Ausgaben im ${name}`,
      text: s.isCurrent
        ? 'Tippe auf das Plus unten, um deine erste Ausgabe einzutragen.'
        : 'Für diesen Monat ist nichts eingetragen.',
    }))
    : el('div', { class: 'stack' },
      el('p', { class: 'section-title' }, 'Nach Kategorie'),
      categoryChart(s, selectedCat, select),
      selectedCat && categoryEntries(entries, month, selectedCat, today));

  const stack = el('div', { class: 'stack' }, nav, kpis, body);

  // Wischen nach links/rechts blättert ebenfalls (auf dem iPhone)
  let start = null;
  stack.addEventListener('touchstart', (ev) => {
    const t = ev.touches[0];
    start = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  stack.addEventListener('touchend', (ev) => {
    if (!start) return;
    const t = ev.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }, { passive: true });

  root.append(stack);
}
