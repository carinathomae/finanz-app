// Fixkosten-Seite: reine Übersicht aus bank.json, Bestätigen geänderter Beträge per Tap.
import { el, icon, emptyState, toast } from './dom.js';
import { store } from '../app-store.js';
import { formatCents } from '../lib/money.js';
import { RHYTHMEN, fixedOverview, confirmChange } from '../lib/fixed.js';
import { BANK_KEY } from '../lib/bank.js';

// bank.json legt der Dropbox-Sync im Speicher ab, Bestätigungen gehören zu den eigenen Einstellungen
export const CONFIRMED_KEY = 'fixkostenBestaetigt';

const CALENDAR = ['M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M3 10h18M8 3v4M16 3v4'];
const ALERT = ['M12 3l9.5 16.5h-19z', 'M12 10v4M12 17.2v.3'];
const CHEVRON = ['M9 5l7 7-7 7'];

const deDate = (d) => (d ? d.split('-').reverse().join('.') : '');

/** Fixkosten-Übersicht aus dem Speicher. */
export async function loadFixed() {
  const [bank, bestaetigt] = await Promise.all([
    store.getSetting(BANK_KEY, null),
    store.getSetting(CONFIRMED_KEY, []),
  ]);
  return { bank, bestaetigt, ...fixedOverview(bank, bestaetigt) };
}

function rhythmText(p) {
  if (p.rhythmus === 'monatlich') return 'monatlich';
  return `${RHYTHMEN[p.rhythmus].label} ${formatCents(p.betragCent)}`;
}

function postenRow(p, onConfirm) {
  const a = p.aenderung?.offen ? p.aenderung : null;
  const label = `${p.name}, ${formatCents(p.monatCent)} pro Monat, ${rhythmText(p)}`
    + (a ? `, geändert von ${formatCents(a.vonCent)} auf ${formatCents(p.betragCent)}` : '');
  return el('li', { class: `fix-row${a ? ' is-changed' : ''}` },
    el('div', { class: 'fix-row__main', role: 'group', 'aria-label': label },
      el('div', { class: 'fix-row__text' },
        el('span', { class: 'fix-row__name' }, p.name),
        el('span', { class: 'fix-row__meta' }, rhythmText(p))),
      el('span', { class: 'fix-row__amount' }, formatCents(p.monatCent))),
    a && el('div', { class: 'fix-change' },
      el('span', { class: 'fix-badge' }, 'geändert'),
      el('span', { class: 'fix-change__text' },
        el('s', {}, formatCents(a.vonCent)), ' → ', el('b', {}, formatCents(p.betragCent)),
        a.seit ? ` seit ${deDate(a.seit)}` : ''),
      el('button', {
        class: 'fix-change__ok', type: 'button',
        'aria-label': `Neuen Betrag für ${p.name} bestätigen`,
        onclick: () => onConfirm(p),
      }, 'Bestätigen')),
  );
}

export async function renderFixed(root) {
  const data = await loadFixed();

  if (!data.posten.length) {
    root.append(el('div', { class: 'card' }, emptyState({
      iconPaths: CALENDAR,
      title: 'Fixkosten folgen',
      text: 'Miete, Versicherungen und Abos erscheinen hier, sobald die Dropbox verbunden ist.',
    })));
    return;
  }

  const rerender = () => { root.replaceChildren(); renderFixed(root); };
  const confirm = async (p) => {
    const next = confirmChange(data.bestaetigt, p.aenderung.key, data.bank);
    await store.setSetting(CONFIRMED_KEY, next);
    toast(`${p.name}: neuer Betrag übernommen`);
    rerender();
  };

  const n = data.posten.length;
  const summary = el('div', { class: 'card kpi fix-sum' },
    el('p', { class: 'kpi__label' }, 'Fixkosten pro Monat'),
    el('p', { class: 'kpi__value' }, formatCents(data.summeCent)),
    el('p', { class: 'kpi__sub' }, `${n} Posten · im Jahr ${formatCents(data.jahrCent)}`),
    data.stand && el('p', { class: 'kpi__sub' }, `Stand ${deDate(data.stand)}`),
    el('p', { class: 'kpi__sub fix-sum__note' }, 'Reine Übersicht: zählt nie ins Budget oder ins Kreisdiagramm. Jahresbeträge stehen als Monatsanteil da.'));

  const hint = data.offen > 0 && el('div', { class: 'card hints' },
    el('div', { class: 'hint hint--warn', role: 'status' },
      el('span', { class: 'hint__icon' }, icon(ALERT)),
      el('span', {}, data.offen === 1
        ? 'Ein Betrag hat sich geändert. Bestätige ihn, wenn er stimmt.'
        : `${data.offen} Beträge haben sich geändert. Bestätige sie, wenn sie stimmen.`)));

  root.append(el('div', { class: 'stack' },
    summary,
    hint,
    el('p', { class: 'section-title' }, 'Posten · pro Monat'),
    el('div', { class: 'card' }, el('ul', { class: 'list' }, data.posten.map((p) => postenRow(p, confirm)))),
  ));
}

/** Kleine Karte für die Übersicht: Monatssumme, Tippen öffnet die Fixkosten-Seite. Ohne Daten nichts. */
export async function fixedCard() {
  const data = await loadFixed();
  if (!data.posten.length) return null;
  return el('a', {
    class: 'card fix-link', href: '#/fixkosten',
    'aria-label': `Fixkosten ${formatCents(data.summeCent)} pro Monat${data.offen ? `, ${data.offen} geändert` : ''}, Liste öffnen`,
  },
  el('span', { class: 'fix-link__label' }, 'Fixkosten',
    data.offen > 0 && el('span', { class: 'fix-badge' }, 'geändert')),
  el('span', { class: 'fix-link__value' }, `${formatCents(data.summeCent)} / Monat`),
  el('span', { class: 'fix-link__chev' }, icon(CHEVRON)));
}
