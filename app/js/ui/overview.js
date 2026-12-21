// Übersicht: Monat wählen (Pfeile oder Wischen), Summen, Kategorien mit Beträgen.
// Nur variable Kosten; Fixkosten haben ihre eigene Seite.
import { el, icon, emptyState } from './dom.js';
import { store } from '../app-store.js';
import { categoryById, catStyle } from '../lib/categories.js';
import { localDate } from '../lib/entry.js';
import { monthOf, shiftMonth, monthLabel } from '../lib/dates.js';
import { formatCents } from '../lib/money.js';
import { firstMonth } from '../lib/aggregate.js';
import { fromEurCents } from '../lib/fx.js';
import { DISPLAY_KEY } from './fx-sync.js';
import { evaluateBudgets, normalizeBudgets } from '../lib/budget.js';
import { BUDGET_KEY } from './budget-settings.js';
import { meter, restLine, hintBar, dayChart } from './budget-view.js';
import { donutChart } from './donut.js';
import { entryRow } from './list.js';
import { viewEntries } from './bank-view.js';
import { fixedCard } from './fixed.js';
import { uploadBanner } from './sync-settings.js';
import { ustvaBanner } from './ustva.js';

const PREV = ['M15 5l-7 7 7 7'];
const NEXT = ['M9 5l7 7-7 7'];
const COINS = ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9 9.5c0-1 1.3-1.8 3-1.8s3 .8 3 1.8-1.3 1.6-3 2-3 1-3 2 1.3 1.8 3 1.8 3-.8 3-1.8', 'M12 6v1.7M12 16.3V18'];

// Gewählter Monat bleibt beim Wechsel zwischen den Tabs erhalten
let selectedMonth = null;
let selectedCat = null;

const pct = (anteil) => `${Math.round(anteil * 100)} %`;

// Kachel mit Zahl. Weitere Zeilen (Text oder fertige Elemente) darunter.
function kpi(label, value, ...extras) {
  return el('div', { class: 'card kpi' },
    el('p', { class: 'kpi__label' }, label),
    el('p', { class: 'kpi__value' }, value),
    extras.map((x) => (typeof x === 'string' ? el('p', { class: 'kpi__sub' }, x) : x)));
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
  const entries = await viewEntries();
  const earliest = firstMonth(entries, current);

  if (!selectedMonth || selectedMonth > current || selectedMonth < earliest) selectedMonth = current;
  const month = selectedMonth;
  // Ohne eingeschaltetes Budget sind r.tag, r.monat und r.tage leer: dann nur Summen
  const rawBudgets = await store.getSetting(BUDGET_KEY, {});
  const budgets = normalizeBudgets(rawBudgets);
  const r = evaluateBudgets(entries, month, today, rawBudgets);
  const s = r.summary;
  // Anzeigewährung (z. B. auf Reisen): Euro bleibt groß, die Landeswährung steht klein darunter
  const anzeige = await store.getSetting(DISPLAY_KEY, 'EUR');
  const anzeigeKurs = anzeige !== 'EUR' ? (await store.getSetting('kurse', {}))[anzeige]?.kurs : null;
  const local = (cents) => (anzeigeKurs ? `≈ ${formatCents(fromEurCents(cents, anzeigeKurs), anzeige)}` : null);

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

  // Große Zahl oben: Monatssumme. Mit Monatsbudget zusätzlich Rest und Balken.
  const heroSub = (text, cls = '') => text && el('p', { class: `hero__sub ${cls}` }, text);
  const hero = el('div', { class: 'hero' },
    el('p', { class: 'hero__label' }, s.isCurrent ? 'Diesen Monat ausgegeben' : `Im ${name} ausgegeben`),
    el('p', { class: 'hero__value' }, formatCents(s.total)),
    heroSub(local(s.total)),
    r.monat && (r.monat.over
      ? heroSub(`${formatCents(r.monat.over)} über dem Monatsbudget`, 'is-over')
      : heroSub(`Noch ${formatCents(r.monat.rest)} von ${formatCents(r.monat.budget)}`)),
    r.monat && meter(r.monat.spent, r.monat.budget, 'Monatsbudget verbraucht'),
    r.monat && s.isCurrent && heroSub(`Tag ${r.monat.tag} von ${r.monat.tage}, ${Math.floor(r.monat.anteil * 100)} % ausgegeben`),
    !r.monat && s.isCurrent && heroSub(`${s.count} ${s.count === 1 ? 'Ausgabe' : 'Ausgaben'} bisher`));

  const kpis = s.isCurrent
    ? el('div', { class: 'kpis' },
      kpi('Heute', formatCents(s.today),
        local(s.today),
        r.tag && restLine(r.tag),
        r.tag && meter(r.tag.spent, r.tag.budget, 'Tagesbudget verbraucht')),
      kpi('Pro Tag', formatCents(s.average), local(s.average), 'im Schnitt'))
    : el('div', { class: 'kpis' },
      kpi('Pro Tag', formatCents(s.average), local(s.average), 'im Schnitt'),
      kpi('Ausgaben', String(s.count), s.count === 1 ? 'Eintrag' : 'Einträge'));
  kpis.firstChild.classList.add('kpi--yellow');
  kpis.lastChild.classList.add('kpi--lavender');

  // Hinweise nur für den laufenden Monat, Monatsleiste für jeden Monat mit Tagesbudget
  const hints = s.isCurrent ? hintBar(r.hinweise) : null;
  const days = r.tage && dayChart(r.tage, budgets.tag, today);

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

  // Fixkosten nur als Verweis mit Monatssumme, nie in den Zahlen oben (nur im laufenden Monat)
  const fixed = s.isCurrent ? await fixedCard() : null;
  const reminder = s.isCurrent ? await uploadBanner(rerender) : null;
  const steuer = s.isCurrent ? await ustvaBanner(rerender) : null;
  const stack = el('div', { class: 'stack' }, nav, steuer, reminder, hero, kpis, hints, days, body, fixed);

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
