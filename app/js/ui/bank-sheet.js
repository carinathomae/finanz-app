// Kleines Blatt für eine Buchung aus dem Kontoauszug: Kategorie antippen, fertig.
// Betrag, Datum und Händler gehören der Bank und lassen sich nicht ändern.
import { el, icon, toast } from './dom.js';
import { store } from '../app-store.js';
import { CATEGORIES, categoryById, catStyle } from '../lib/categories.js';
import { KONTEN, zahlart, localDate } from '../lib/entry.js';
import { dayLabel } from '../lib/dates.js';
import { formatCents } from '../lib/money.js';
import { entriesChanged } from './entry-sheet.js';

const CLOSE_ICON = ['M6 6l12 12M18 6L6 18'];
const CHECK_ICON = ['M5 12.5l4.5 4.5L19 7.5'];

export function openBankSheet(entry) {
  const current = categoryById(entry.kategorie).id;

  async function choose(c) {
    if (c.id !== current) {
      try {
        await store.setCorrection(entry.bankId, c.id);
      } catch (err) {
        toast(err.message);
        return;
      }
      toast(`Jetzt unter ${c.short}`);
      entriesChanged();
    }
    dialog.close();
  }

  const dialog = el('dialog', { class: 'sheet', 'aria-label': 'Kategorie ändern' },
    el('div', { class: 'sheet__inner' },
      el('div', { class: 'sheet__head' },
        el('h2', { class: 'sheet__title' }, 'Kategorie ändern'),
        el('button', { class: 'sheet__close', type: 'button', 'aria-label': 'Schließen', onclick: () => dialog.close() }, icon(CLOSE_ICON))),
      el('div', { class: 'bank-sheet__info' },
        el('p', { class: 'bank-sheet__amount' }, formatCents(entry.betragEurCent)),
        el('p', { class: 'bank-sheet__name' }, entry.notiz || 'Ohne Namen'),
        el('p', { class: 'bank-sheet__meta' }, `${dayLabel(entry.datum, localDate())} · ${KONTEN[zahlart(entry.konto)]} · aus Auszug`)),
      el('ul', { class: 'list bank-sheet__list' }, CATEGORIES.map((c) => el('li', { class: 'more-row cat-scope', style: catStyle(c) },
        el('button', {
          class: 'more-row__pick', type: 'button', 'aria-pressed': String(c.id === current),
          onclick: () => choose(c),
        },
        el('span', { class: 'cat-icon' }, icon(c.icon)),
        el('span', { class: 'more-row__name' }, c.name),
        c.id === current && el('span', { class: 'more-row__check', 'aria-hidden': 'true' }, icon(CHECK_ICON))))))));

  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (ev) => { if (ev.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
}
