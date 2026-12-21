// Blatt zum Eintragen und Bearbeiten einer Ausgabe.
// Schnellster Weg: Betrag tippen, Kategorie tippen, Speichern.
import { el, icon, toast } from './dom.js';
import { store } from '../app-store.js';
import { CATEGORIES, DEFAULT_VISIBLE, categoryById, catStyle } from '../lib/categories.js';
import { buildMemory, suggestCategory } from '../lib/suggest.js';
import { KONTEN, zahlart, createEntry, updateEntry, localDate } from '../lib/entry.js';
import { pressKey, bufferToCents, centsToBuffer, displayBuffer } from '../lib/keypad.js';
import { CURRENCIES, isCurrency, resolveRate, toEurCents } from '../lib/fx.js';
import { formatCents } from '../lib/money.js';
import { belegName, queueBeleg, pendingBeleg } from '../lib/beleg.js';
import { syncNow } from './sync.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'];
const BACK_ICON = ['M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z', 'M18 9l-6 6M12 9l6 6'];
const CLOSE_ICON = ['M6 6l12 12M18 6L6 18'];
const MORE_ICON = ['M5 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  'M15 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  'M5 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
  'M15 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z'];
const CHECK_ICON = ['M5 12.5l4.5 4.5L19 7.5'];
const CHEVRON_ICON = ['M7 10l5 5 5-5'];
const CAMERA_ICON = ['M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
  'M12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'];
const MAX_SIDE = 2000; // Belegfoto: lange Seite in Pixeln, reicht zum Lesen und spart Platz

/** Foto verkleinern und als JPEG speichern. Klappt das nicht, bleibt die Originaldatei. */
async function shrinkPhoto(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (blob) return { blob, ext: 'jpg' };
  } catch { /* Original nehmen */ }
  const ext = (file.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? 'jpg').toLowerCase();
  return { blob: file, ext };
}

const formatRate = (kurs) => kurs.toLocaleString('de-DE', { maximumSignificantDigits: 4 });

export const entriesChanged = () => window.dispatchEvent(new CustomEvent('entries-changed'));

const BANK_INFO = {
  abgeglichen: 'Abgeglichen: Betrag und Datum in den Summen kommen vom Kontoauszug.',
  fehlt: 'Steht nicht auf dem Kontoauszug. Stimmen Betrag und Zahlungsart?',
};

/** bankStatus kommt aus dem Abgleich mit bank.json ('abgeglichen', 'fehlt') und erklärt sich über dem Betrag. */
export async function openEntrySheet(entry = null, bankStatus = null) {
  const editing = Boolean(entry);
  const state = {
    buffer: editing ? centsToBuffer(entry.betragCent) : '',
    kategorie: entry ? categoryById(entry.kategorie).id : null,
    visible: await store.getSetting('sichtbareKategorien', DEFAULT_VISIBLE),
    datum: entry?.datum ?? localDate(),
    konto: zahlart(entry?.konto ?? await store.getSetting('letztesKonto', 'karte')),
    notiz: entry?.notiz ?? '',
    // true, solange die Kategorie vom Vorschlag stammt; dein eigener Tipp hat immer Vorrang
    autoKategorie: false,
    // Währung: neue Einträge starten mit der zuletzt benutzten (auf Reisen praktisch)
    waehrung: entry?.waehrung ?? await store.getSetting('letzteWaehrung', 'EUR'),
    kurs: entry?.kurs ?? 1,
    kursDatum: entry?.kursDatum ?? null,
    kursVorlaeufig: entry?.kursVorlaeufig ?? false,
    kursStatus: 'ok', // ok, laden oder fehler
    kursFehler: '',
    // Belegfoto bei Business-Ausgaben: neu aufgenommen (noch nicht gespeichert) oder schon vorhanden
    foto: null, // { blob, ext }
    beleg: entry?.beleg ?? null,
    belegWartet: editing && Boolean(await pendingBeleg(store, entry.id)),
  };
  if (!isCurrency(state.waehrung)) state.waehrung = 'EUR';
  let rateCache = await store.getSetting('kurse', {});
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

  const amountValue = el('span', { class: 'sheet__amount-value', 'aria-live': 'polite' });
  const saveBtn = el('button', { class: 'btn btn--primary', type: 'button', onclick: save }, 'Speichern');

  // Währung: das Zeichen neben dem Betrag ist eine Auswahlliste (auf dem iPhone das Drehrad)
  const currencyCode = el('span', { class: 'sheet__currency-code' });
  const currencySelect = el('select', {
    class: 'sheet__currency-select', 'aria-label': 'Währung',
    onchange: (ev) => {
      state.waehrung = ev.target.value;
      // Bei neuen Ausgaben gilt die Wahl ab sofort für alle weiteren, auch ohne Speichern
      if (!editing) store.setSetting('letzteWaehrung', state.waehrung);
      loadRate();
    },
  }, CURRENCIES.map((c) => el('option', { value: c.code, selected: c.code === state.waehrung }, `${c.code} · ${c.name}`)));
  const currencyPicker = el('span', { class: 'sheet__currency' }, currencyCode, icon(CHEVRON_ICON), currencySelect);
  const fxLine = el('p', { class: 'sheet__fx', 'aria-live': 'polite' });

  // Kurs holen, wenn Währung oder Datum wechseln. Nur die letzte Anfrage zählt.
  let rateRequest = 0;
  let ratePromise = Promise.resolve();
  function loadRate() {
    const req = ++rateRequest;
    if (state.waehrung === 'EUR') {
      Object.assign(state, { kurs: 1, kursDatum: null, kursVorlaeufig: false, kursStatus: 'ok' });
      update();
      return;
    }
    state.kursStatus = 'laden';
    update();
    ratePromise = resolveRate(state.waehrung, state.datum, { cache: rateCache })
      .then(async (r) => {
        if (req !== rateRequest) return;
        Object.assign(state, { kurs: r.kurs, kursDatum: r.kursDatum, kursVorlaeufig: r.vorlaeufig, kursStatus: 'ok' });
        if (r.cache !== rateCache) {
          rateCache = r.cache;
          await store.setSetting('kurse', rateCache);
        }
        update();
      })
      .catch((err) => {
        if (req !== rateRequest) return;
        Object.assign(state, { kursStatus: 'fehler', kursFehler: err.message });
        update();
      });
  }

  function renderFx() {
    const eur = state.waehrung === 'EUR';
    currencyCode.textContent = eur ? '€' : state.waehrung;
    fxLine.hidden = eur;
    if (eur) return;
    const cents = bufferToCents(state.buffer);
    fxLine.classList.toggle('is-pending', state.kursVorlaeufig || state.kursStatus === 'fehler');
    if (state.kursStatus === 'laden') fxLine.textContent = 'Kurs wird geholt …';
    else if (state.kursStatus === 'fehler') fxLine.textContent = state.kursFehler;
    else {
      const main = cents > 0
        ? `≈ ${formatCents(toEurCents(cents, state.kurs))}`
        : `1 ${state.waehrung} = ${formatRate(state.kurs)} €`;
      fxLine.textContent = state.kursVorlaeufig ? `${main} · Kurs vorläufig` : main;
    }
  }

  function update() {
    amountValue.textContent = displayBuffer(state.buffer);
    amountValue.parentElement?.classList.toggle('is-empty', state.buffer === '');
    renderFx();
    renderGrid();
    renderMore();
    renderBeleg();
    saveBtn.disabled = bufferToCents(state.buffer) === 0 || !state.kategorie || state.kursStatus === 'fehler';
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

  // Datum, Zahlungsart, Notiz
  const dateInput = el('input', {
    class: 'chip', type: 'date', value: state.datum, 'aria-label': 'Datum',
    onchange: (ev) => {
      if (!ev.target.value) return;
      state.datum = ev.target.value;
      if (state.waehrung !== 'EUR') loadRate(); // Kurs gilt immer für den Tag der Ausgabe
    },
  });
  const kontoSelect = el('select', {
    class: 'chip', 'aria-label': 'Zahlungsart',
    onchange: (ev) => { state.konto = ev.target.value; },
  }, Object.entries(KONTEN).map(([id, name]) => el('option', { value: id, selected: id === state.konto }, name)));
  // Belegfoto: erscheint nur bei Business. Auf dem iPhone öffnet sich direkt die Kamera.
  const belegLabel = el('span', {});
  const belegInput = el('input', {
    class: 'visually-hidden', type: 'file', accept: 'image/*', capture: 'environment',
    onchange: async (ev) => {
      const file = ev.target.files?.[0];
      ev.target.value = '';
      if (!file) return;
      belegChip.classList.add('is-busy');
      state.foto = await shrinkPhoto(file);
      belegChip.classList.remove('is-busy');
      update();
    },
  });
  const belegChip = el('label', { class: 'chip beleg-chip' }, icon(CAMERA_ICON), belegLabel, belegInput);

  function renderBeleg() {
    const show = state.kategorie === 'business' || Boolean(state.foto) || Boolean(state.beleg);
    belegChip.hidden = !show;
    const has = Boolean(state.foto || state.beleg);
    belegChip.classList.toggle('has-beleg', has);
    belegLabel.textContent = has ? 'Beleg ✓' : 'Beleg';
    belegInput.setAttribute('aria-label', state.foto ? 'Beleg fotografiert, neues Foto aufnehmen'
      : state.beleg ? (state.belegWartet ? 'Beleg wartet auf Upload, neues Foto aufnehmen' : 'Beleg liegt in der Dropbox, neues Foto aufnehmen')
        : 'Beleg fotografieren');
  }

  const notizInput = el('input', {
    class: 'field', type: 'text', 'aria-label': 'Notiz', placeholder: 'Notiz, z. B. Rewe', value: state.notiz,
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

  const bankInfo = editing && BANK_INFO[bankStatus] && el('div', { class: 'sheet__bank' },
    el('p', {}, BANK_INFO[bankStatus]),
    bankStatus === 'fehlt' && el('button', {
      class: 'sheet__bank-keep', type: 'button',
      onclick: async () => {
        await store.saveEntry(updateEntry(entry, { geprueft: true }));
        close();
        toast('Bleibt so');
        entriesChanged();
      },
    }, 'So behalten'));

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
        bankInfo,
        el('div', { class: 'sheet__money' },
          el('p', { class: 'sheet__amount' }, amountValue, currencyPicker),
          fxLine),
        catGrid,
        el('div', { class: 'sheet__details' }, dateInput, kontoSelect, belegChip),
        el('div', { class: 'sheet__note' }, notizInput, hint),
        keypad,
        el('div', { class: 'sheet__actions' }, deleteBtn, saveBtn),
        morePanel,
      ),
    ),
  );

  async function save() {
    // Läuft der Kursabruf noch, kurz darauf warten (höchstens ein paar Sekunden)
    if (state.kursStatus === 'laden') {
      saveBtn.disabled = true;
      await ratePromise;
    }
    if (state.kursStatus === 'fehler') return toast(state.kursFehler);
    const input = {
      betragCent: bufferToCents(state.buffer),
      kategorie: state.kategorie,
      datum: state.datum,
      konto: state.konto,
      notiz: state.notiz,
      waehrung: state.waehrung,
      kurs: state.kurs,
      kursDatum: state.kursDatum,
      kursVorlaeufig: state.kursVorlaeufig,
    };
    try {
      let saved = editing ? updateEntry(entry, input) : createEntry(input);
      // Neues Foto: Name aus Datum, Notiz und Betrag, dann in die Warteschlange zum Hochladen
      if (state.foto) saved = updateEntry(saved, { beleg: belegName(saved, state.foto.ext) });
      await store.saveEntry(saved);
      if (state.foto) {
        await queueBeleg(store, saved, state.foto.blob);
        syncNow();
      }
      // Nur neue Ausgaben merken sich Zahlungsart und Währung (z. B. auf Reisen Bar und Baht)
      if (!editing) {
        await store.setSetting('letztesKonto', state.konto);
        await store.setSetting('letzteWaehrung', state.waehrung);
      }
      close();
      toast(state.foto ? 'Gespeichert, Beleg wird hochgeladen' : editing ? 'Geändert' : 'Gespeichert');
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
  // Neue Ausgabe in Fremdwährung: Tageskurs gleich holen. Beim Bearbeiten bleibt der gespeicherte Kurs.
  if (!editing && state.waehrung !== 'EUR') loadRate();
  dialog.showModal();
  saveBtn.blur();
}
