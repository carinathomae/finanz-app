// Reports: eine Karte pro Monat aus bank.json, neueste oben. Tippen klappt die Details auf.
import { el, icon, emptyState } from './dom.js';
import { store } from '../app-store.js';
import { BANK_KEY } from '../lib/bank.js';
import { monthCards } from '../lib/reports.js';
import { monthLabel } from '../lib/dates.js';
import { formatCents } from '../lib/money.js';

const CHART = ['M4 20V10M10 20V4M16 20v-7M22 20H2'];
const CHEVRON = ['M9 5l7 7-7 7'];

// Offene Karten bleiben beim Wechsel zwischen den Tabs offen. Zu Beginn ist nur der neueste Monat offen.
let open = null;

const row = (label, cents, cls = '') => el('div', { class: `report-row ${cls}` },
  el('dt', {}, label), el('dd', {}, formatCents(cents)));

const posten = (title, items) => items.length > 0 && el('div', { class: 'report-part' },
  el('h3', { class: 'report-part__title' }, title),
  el('dl', { class: 'report-rows' }, items.map(([label, cent]) => row(label, cent))));

function reportCard(k) {
  const id = `report-${k.monat}`;
  const details = el('div', { class: 'report__details', id, hidden: !open.has(k.monat) },
    el('dl', { class: 'report-rows' },
      row('Einnahmen', k.einnahmenCent),
      row('Fixkosten', -k.fixCent),
      row('Variable Kosten', -k.variabelCent),
      row('Überschuss', k.ueberschussCent, 'is-sum'),
      row('Steuerrücklage', -k.ruecklageCent),
      row('Bleibt dir', k.bleibtCent, 'is-sum')),
    posten('Wofür am meisten', k.top.map((t) => [t.kategorie, t.cent])),
    posten('Ausreißer', k.ausreisser.map((a) => [a.text, a.cent])),
    k.text && el('p', { class: 'report__text' }, k.text));

  const toggle = el('button', {
    class: 'report__head', type: 'button',
    'aria-expanded': String(open.has(k.monat)), 'aria-controls': id,
    onclick: () => {
      const next = !open.has(k.monat);
      if (next) open.add(k.monat); else open.delete(k.monat);
      toggle.setAttribute('aria-expanded', String(next));
      details.hidden = !next;
    },
  },
  el('span', { class: 'report__main' },
    el('span', { class: 'report__month' }, monthLabel(k.monat)),
    el('span', { class: 'report__value' }, formatCents(k.bleibtCent)),
    el('span', { class: 'report__sub' }, 'bleibt dir nach allen Abzügen')),
  el('span', { class: 'report__chev' }, icon(CHEVRON)));

  return el('article', { class: 'card report' }, toggle, details);
}

export async function renderReports(root) {
  const cards = monthCards(await store.getSetting(BANK_KEY, null));
  if (!cards.length) {
    root.append(el('div', { class: 'card' }, emptyState({
      iconPaths: CHART,
      title: 'Noch keine Reports',
      text: 'Nach dem ersten Abgleich mit deinem Kontoauszug findest du hier eine Karte pro Monat.',
    })));
    return;
  }
  open ??= new Set([cards[0].monat]);
  root.append(el('div', { class: 'stack' },
    cards.map(reportCard),
    el('p', { class: 'report-note' }, 'Einnahmen sind nur Geld von Kund:innen. Die Steuerrücklage ist geschätzt, keine Steuerberatung.')));
}
