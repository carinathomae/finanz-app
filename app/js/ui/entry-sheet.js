// Blatt zum Eintragen und Bearbeiten einer Ausgabe.
// Schnellster Weg: Betrag tippen, Kategorie tippen, Speichern.
import { el, icon, toast } from './dom.js';
import { store } from '../app-store.js';
import { CATEGORIES, DEFAULT_VISIBLE, categoryById, catStyle } from '../lib/categories.js';
import { buildMemory, suggestCategory } from '../lib/suggest.js';
import { KONTEN, createEntry, updateEntry, localDate } from '../lib/entry.js';
import { pressKey, bufferToCents, centsToBuffer, displayBuffer } from '../lib/keypad.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'];
const BACK_ICON = ['M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z', 'M18 9l-6 6M12 9l6 6'];
const CLOSE_ICON = ['M6 6l12 12M18 6L6 18'];
const MORE_ICON = ['M5 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  'M15 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  'M5 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
  'M15 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z'];
const CHECK_ICON = ['M5 12.5l4.5 4.5L19 7.5'];

export const entriesChanged = () => window.dispatchEvent(new CustomEvent('entries-changed'));

export async function openEntrySheet(entry = null) {
  const editing = Boolean(entry);
  const state = {
    buffer: editing ? centsToBuffer(entry.betragCent) : '',
    kategorie: entry ? categoryById(entry.kategorie).id : null,
    visible: await store.getSetting('sichtbareKategorien', DEFAULT_VISIBLE),
    datum: entry?.datum ?? localDate(),
    konto: entry?.konto ?? await store.getSetting('letztesKonto', 'sparkasse'),
    notiz: entry?.notiz ?? '',
    // true, solange die Kategorie vom Vorschlag stammt; dein eigener Tipp hat immer Vorrang
    autoKategorie: false,
  };
  // Gedächtnis aus deinen Einträgen: Korrekturen lernt die App so von selbst
  const memory = buildMemory(await store.allEntries());

  const hint = el('p', { class: 'suggest-hint', 'aria-live': 'polite' });

  function applySuggestion() {
    if (state.kategorie && !state.autoKategorie) return;
    const s = suggestCategory(state.notiz, memory);
    state.kategorie = s?.kategorie ?? null;
    state.autoKategorie = Boolean(s);
    hint.replaceChildren(...(s
      ? [s.quelle === 'gelernt' ? 'wie zuletzt: ' : 'Vorschlag: ', el('b', {}, categoryById(s.kategorie).short)]
      : []));
    update();
  }

  const amountValue = el('span', { class: 'sheet__amount-value' });
  const saveBtn = el('button', { class: 'btn btn--primary', type: 'button', onclick: save }, 'Speichern');

  function update() {
    amountValue.textContent = displayBuffer(state.buffer);
    amountValue.parentElement?.classList.toggle('is-empty', state.buffer === '');
    renderGrid();
    renderMore();
    saveBtn.disabled = bufferToCents(state.buffer) === 0 || !state.kategorie;
  }

  function choose(id) {
    state.kategorie = id;
    state.autoKategorie = false;
    hint.replaceChildren();
    update();
  }

  // Kategorien als Kacheln: nur die eingeschalteten. Alle anderen liegen hinter „Mehr“ oben rechts.
  const catGrid = el('div', { class: 'cat-grid', role: 'group', 'aria-label': 'Kategorie' });
  const morePanel = el('div', { class: 'more-panel', id: 'kategorien-mehr', hidden: true });
  const moreBtn = el('button', {
    class: 'sheet__more',
    type: 'button',
    'aria-controls': 'kategorien-mehr',
    onclick: () => { moreOpen = !moreOpen; update(); },
  });
  let moreOpen = false;

  function renderGrid() {
    const tiles = CATEGORIES.filter((c) => state.visible.includes(c.id)).map((c) => el('button', {
      class: 'cat-tile cat-scope',
      type: 'button',
      'data-id': c.id,
      'aria-label': c.name,
      'aria-pressed': String(c.id === state.kategorie),
      style: catStyle(c),
      onclick: () => choose(c.id),
    }, el('span', { class: 'cat-icon' }, icon(c.icon)), el('span', { class: 'cat-tile__label' }, c.short)));
    catGrid.replaceChildren(...tiles);

    // Ist eine ausgeblendete Kategorie gewählt, zeigt der Mehr-Knopf sie an
    const hidden = state.kategorie && !state.visible.includes(state.kategorie) ? categoryById(state.kategorie) : null;
    moreBtn.className = `sheet__more${hidden && !moreOpen ? ' cat-scope is-picked' : ''}`;
    moreBtn.style.cssText = hidden && !moreOpen ? catStyle(hidden) : '';
    moreBtn.setAttribute('aria-expanded', String(moreOpen));
    moreBtn.setAttribute('aria-label', moreOpen ? 'Alle Kategorien schließen'
      : hidden ? `${hidden.name} gewählt, alle Kategorien zeigen` : 'Alle Kategorien zeigen');
    moreBtn.replaceChildren(...(moreOpen
      ? [el('span', {}, 'Fertig')]
      : [icon(hidden ? hidden.icon : MORE_ICON), el('span', {}, hidden ? hidden.short : 'Mehr')]));
  }

  // Liste über dem Blatt: Zeile antippen wählt die Kategorie, der Schalter legt fest, ob sie oben erscheint
  function renderMore() {
    morePanel.hidden = !moreOpen;
    if (!moreOpen) return;
    morePanel.replaceChildren(
      el('p', { class: 'more-panel__head' },
        el('span', {}, 'Alle Kategorien'), el('span', {}, 'oben zeigen')),
      el('ul', { class: 'list' }, CATEGORIES.map((c) => {
        const selected = c.id === state.kategorie;
        return el('li', { class: 'more-row cat-scope', style: catStyle(c) },
          el('button', {
            class: 'more-row__pick', type: 'button', 'aria-pressed': String(selected),
            onclick: () => { moreOpen = false; choose(c.id); },
          },
          el('span', { class: 'cat-icon' }, icon(c.icon)),
          el('span', { class: 'more-row__name' }, c.name),
          selected && el('span', { class: 'more-row__check', 'aria-hidden': 'true' }, icon(CHECK_ICON))),
          el('input', {
            class: 'switch', type: 'checkbox', role: 'switch',
            'aria-label': `${c.short} oben anzeigen`,
            checked: state.visible.includes(c.id),
            onchange: async (ev) => {
              const on = ev.target.checked;
              state.visible = CATEGORIES.map((x) => x.id)
                .filter((id) => (id === c.id ? on : state.visible.includes(id)));
              await store.setSetting('sichtbareKategorien', state.visible);
              renderGrid();
            },
          }));
      })),
    );
  }

  // Ziffernfeld
  const keypad = el('div', { class: 'keypad' },
    KEYS.map((k) => el('button', {
      class: 'keypad__key',
      type: 'button',
      'aria-label': k === 'back' ? 'Letzte Ziffer entfernen' : k === ',' ? 'Komma' : k,
      onclick: () => { state.buffer = pressKey(state.buffer, k); update(); },
    }, k === 'back' ? icon(BACK_ICON) : k)));

  // Datum, Konto, Notiz
  const dateInput = el('input', {
    class: 'chip', type: 'date', value: state.datum, 'aria-label': 'Datum',
    onchange: (ev) => { if (ev.target.value) state.datum = ev.target.value; },
  });
  const kontoSelect = el('select', {
    class: 'chip', 'aria-label': 'Konto',
    onchange: (ev) => { state.konto = ev.target.value; },
  }, Object.entries(KONTEN).map(([id, name]) => el('option', { value: id, selected: id === state.konto }, name)));
  const notizInput = el('input', {
    class: 'field', type: 'text', placeholder: 'Notiz, z. B. Rewe', value: state.notiz,
    autocomplete: 'off', enterkeyhint: 'done', maxlength: '120',
    oninput: (ev) => { state.notiz = ev.target.value; applySuggestion(); },
  });

  // Löschen in zwei Schritten, ohne Systemdialog
  let confirmDelete = false;
  const deleteBtn = editing && el('button', {
    class: 'btn btn--danger', type: 'button',
    onclick: async () => {
      if (!confirmDelete) {
        confirmDelete = true;
        deleteBtn.textContent = 'Wirklich löschen?';
        return;
      }
      await store.deleteEntry(entry.id);
      close();
      toast('Gelöscht');
      entriesChanged();
    },
  }, 'Löschen');

  const dialog = el('dialog', { class: 'sheet', 'aria-label': editing ? 'Ausgabe bearbeiten' : 'Neue Ausgabe' },
    el('div', { class: 'sheet__inner' },
      el('div', { class: 'sheet__head' },
        el('h2', { class: 'sheet__title' }, editing ? 'Bearbeiten' : 'Neue Ausgabe'),
        el('div', { class: 'sheet__head-actions' },
          moreBtn,
          el('button', { class: 'sheet__close', type: 'button', 'aria-label': 'Schließen', onclick: () => close() }, icon(CLOSE_ICON)),
        ),
      ),
      // Alles auf einen Screen: die Kategorienliste legt sich über den Rest statt ihn nach unten zu schieben
      el('div', { class: 'sheet__body' },
        el('p', { class: 'sheet__amount', 'aria-live': 'polite' }, amountValue, el('span', { class: 'sheet__currency' }, '€')),
        catGrid,
        el('div', { class: 'sheet__details' }, dateInput, kontoSelect),
        el('div', { class: 'sheet__note' }, notizInput, hint),
        keypad,
        el('div', { class: 'sheet__actions' }, deleteBtn, saveBtn),
        morePanel,
      ),
    ),
  );

  async function save() {
    const input = {
      betragCent: bufferToCents(state.buffer),
      kategorie: state.kategorie,
      datum: state.datum,
      konto: state.konto,
      notiz: state.notiz,
    };
    try {
      const saved = editing ? updateEntry(entry, input) : createEntry(input);
      await store.saveEntry(saved);
      // Nur neue Ausgaben merken sich das Konto (z. B. auf Reisen Revolut)
      if (!editing) await store.setSetting('letztesKonto', state.konto);
      close();
      toast(editing ? 'Geändert' : 'Gespeichert');
      entriesChanged();
    } catch (err) {
      toast(err.message);
    }
  }

  function close() {
    dialog.close();
  }

  dialog.addEventListener('close', () => dialog.remove());
  // Tippen neben das Blatt schließt es
  dialog.addEventListener('click', (ev) => { if (ev.target === dialog) close(); });

  document.body.append(dialog);
  update();
  dialog.showModal();
  saveBtn.blur();
}
