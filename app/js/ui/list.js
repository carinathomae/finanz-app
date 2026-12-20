// Buchungsliste: Einträge des Monats, nach Tagen gruppiert, neueste oben.
import { el, icon, emptyState } from './dom.js';
import { viewEntries } from './bank-view.js';
import { categoryById, catStyle } from '../lib/categories.js';
import { KONTEN, zahlart, localDate } from '../lib/entry.js';
import { dayLabel, monthOf } from '../lib/dates.js';
import { formatCents } from '../lib/money.js';
import { openEntrySheet } from './entry-sheet.js';
import { openBankSheet } from './bank-sheet.js';

const STATUS_TEXT = {
  vorlaeufig: 'vorläufig',
  endgueltig: null,
  abgeglichen: 'abgeglichen',
  auszug: 'aus Auszug',
  fehlt: 'nicht im Auszug gefunden, prüfen?',
};

/** Eine Buchungszeile. Mit `today` steht das Datum vorne in der zweiten Zeile (für gefilterte Listen). */
export function entryRow(entry, today = null) {
  const cat = categoryById(entry.kategorie);
  const status = STATUS_TEXT[entry.status];
  const when = today ? dayLabel(entry.datum, today) : null;
  // Fremdwährung: Originalbetrag groß, Euro-Wert klein darunter
  const foreign = entry.waehrung && entry.waehrung !== 'EUR';
  const amount = formatCents(entry.betragCent, entry.waehrung);
  const eur = foreign ? `≈ ${formatCents(entry.betragEurCent)}` : null;
  const kurs = foreign && entry.kursVorlaeufig ? 'Kurs vorläufig' : null;
  // Buchungen aus dem Auszug gehören der Bank: nur die Kategorie lässt sich ändern
  const fromBank = entry.status === 'auszug';
  return el('li', {},
    el('button', {
      class: 'entry cat-scope', type: 'button', style: catStyle(cat),
      'aria-label': `${[entry.notiz || cat.name, amount, eur, kurs, status].filter(Boolean).join(', ')}, ${fromBank ? 'Kategorie ändern' : 'bearbeiten'}`,
      onclick: () => (fromBank ? openBankSheet(entry) : openEntrySheet(entry.original ?? entry, entry.status)),
    },
      el('span', { class: 'cat-icon' }, icon(cat.icon)),
      el('span', { class: 'entry__text' },
        el('span', { class: 'entry__title' }, entry.notiz || cat.short),
        el('span', { class: `entry__meta${entry.status === 'fehlt' ? ' is-missing' : ''}` },
          [when, !when && entry.notiz ? cat.short : null, KONTEN[zahlart(entry.konto)], status, kurs].filter(Boolean).join(' · ')),
      ),
      el('span', { class: 'entry__amount' },
        el('span', {}, amount),
        eur && el('span', { class: 'entry__eur' }, eur)),
    ));
}

export async function renderEntries(root) {
  const today = localDate();
  const entries = (await viewEntries()).filter((e) => monthOf(e.datum) === monthOf(today));

  if (entries.length === 0) {
    root.append(el('div', { class: 'card' }, emptyState({
      iconPaths: ['M8 6h13M8 12h13M8 18h13', 'M3 6h.01M3 12h.01M3 18h.01'],
      title: 'Noch keine Buchungen',
      text: 'Alles, was du einträgst, landet hier. Nach einem Abgleich kommen Buchungen aus deinem Kontoauszug dazu.',
    })));
    return;
  }

  // Nach Tag gruppieren (Liste ist schon nach Datum sortiert)
  const days = new Map();
  for (const e of entries) {
    if (!days.has(e.datum)) days.set(e.datum, []);
    days.get(e.datum).push(e);
  }

  root.append(el('div', { class: 'stack' },
    [...days].map(([datum, list]) => {
      const sum = list.reduce((s, e) => s + e.betragEurCent, 0);
      return el('section', { class: 'card day' },
        el('h2', { class: 'day__head' },
          el('span', {}, dayLabel(datum, today)),
          el('span', { class: 'day__sum' }, formatCents(sum))),
        el('ul', { class: 'list entries' }, list.map((e) => entryRow(e))),
      );
    })));
}
