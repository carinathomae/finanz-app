// Fixkosten, Reports (noch leer) und Einstellungen.
import { el, emptyState, toast } from './dom.js';
import { hasCustomBackground, setBackgroundFromFile, resetBackground } from './background.js';
import { store } from '../app-store.js';
import { buildExport } from '../lib/aggregate.js';
import { localDate } from '../lib/entry.js';
import { budgetCard } from './budget-settings.js';
import { THEMES, getTheme, setTheme } from './theme.js';
import { CURRENCIES } from '../lib/fx.js';
import { DISPLAY_KEY, refreshDisplayRate } from './fx-sync.js';

const ICONS = {
  calendar: ['M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M3 10h18M8 3v4M16 3v4'],
  chart: ['M4 20V10M10 20V4M16 20v-7M22 20H2'],
};

/** Alle Einträge als JSON-Datei speichern (auf dem iPhone: „In Dateien sichern“). */
async function exportData() {
  const data = buildExport(await store.allEntries());
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `finanzen-export-${localDate()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  toast(`${data.anzahl} ${data.anzahl === 1 ? 'Eintrag' : 'Einträge'} exportiert`);
}

export function renderFixed(root) {
  root.append(
    el('div', { class: 'card' },
      emptyState({
        iconPaths: ICONS.calendar,
        title: 'Fixkosten folgen',
        text: 'Miete, Versicherungen und Abos erscheinen hier, sobald die Dropbox verbunden ist.',
      }),
    ),
  );
}

export function renderReports(root) {
  root.append(
    el('div', { class: 'card' },
      emptyState({
        iconPaths: ICONS.chart,
        title: 'Noch keine Reports',
        text: 'Nach dem ersten Abgleich mit deinem Kontoauszug findest du hier eine Karte pro Monat.',
      }),
    ),
  );
}

export function renderSettings(root) {
  const row = (label, hint) =>
    el('li', {}, el('div', { class: 'list__row' }, el('span', {}, label), el('span', { class: 'list__hint' }, hint)));
  const actionRow = (label, hint, onclick) =>
    el('li', {}, el('button', { class: 'list__row list__row--action', type: 'button', onclick },
      el('span', {}, label), el('span', { class: 'list__hint' }, hint)));

  const rerender = () => { root.replaceChildren(); renderSettings(root); };

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/*',
    class: 'visually-hidden',
    'aria-label': 'Hintergrundbild auswählen',
    onchange: async (event) => {
      const [file] = event.target.files;
      if (!file) return;
      try {
        await setBackgroundFromFile(file);
        toast('Hintergrundbild gespeichert');
        rerender();
      } catch (err) {
        toast(err.message);
      }
    },
  });

  const custom = hasCustomBackground();

  // Aussehen: drei Knöpfe nebeneinander, wirkt sofort
  const current = getTheme();
  const themeRow = el('li', {},
    el('div', { class: 'list__row' },
      el('span', { id: 'aussehen-label' }, 'Aussehen'),
      el('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'aussehen-label' },
        THEMES.map((t) => el('label', { class: 'segmented__opt' },
          el('input', {
            class: 'visually-hidden', type: 'radio', name: 'aussehen', value: t.id,
            'aria-label': t.name, checked: t.id === current,
            onchange: () => setTheme(t.id),
          }),
          el('span', { 'aria-hidden': 'true' }, t.label))),
      ),
    ),
  );

  // Budgets kommen aus dem Speicher und werden nachgereicht; Änderungen zeichnen nur diesen Teil neu
  const budgetSlot = el('div', {});
  const fillBudgets = async () => {
    const scrollY = window.scrollY;
    budgetSlot.replaceChildren(await budgetCard(fillBudgets));
    window.scrollTo(0, scrollY);
  };
  fillBudgets();

  // Anzeigewährung: Euro bleibt die Rechenwährung, die gewählte erscheint zusätzlich in der Übersicht
  const displaySelect = el('select', {
    class: 'list__select', 'aria-label': 'Anzeigewährung',
    onchange: async (ev) => {
      const code = ev.target.value;
      await store.setSetting(DISPLAY_KEY, code);
      if (code === 'EUR') return toast('Nur Euro');
      await refreshDisplayRate();
      const known = (await store.getSetting('kurse', {}))[code];
      toast(known ? `Übersicht zeigt zusätzlich ${code}` : `Kurs für ${code} folgt, sobald du online bist`);
    },
  }, CURRENCIES.map((c) => el('option', { value: c.code }, c.code === 'EUR' ? 'nur Euro' : `${c.code} · ${c.name}`)));
  store.getSetting(DISPLAY_KEY, 'EUR').then((code) => { displaySelect.value = code; });

  root.append(
    el('div', { class: 'stack' },
      el('p', { class: 'section-title' }, 'Darstellung'),
      el('div', { class: 'card' },
        fileInput,
        el('ul', { class: 'list' },
          themeRow,
          actionRow('Hintergrundbild', custom ? 'Eigenes Bild · ändern' : 'Palmen · ändern', () => fileInput.click()),
          custom && actionRow('Standardbild verwenden', 'zurücksetzen', async () => {
            await resetBackground();
            toast('Palmen sind zurück');
            rerender();
          }),
        ),
      ),
      el('p', { class: 'section-title' }, 'Budgets'),
      budgetSlot,
      el('p', { class: 'section-title' }, 'Allgemein'),
      el('div', { class: 'card' },
        el('ul', { class: 'list' },
          el('li', {}, el('label', { class: 'list__row' }, el('span', {}, 'Anzeigewährung'), displaySelect)),
          row('Dropbox', 'nicht verbunden'),
          actionRow('Daten exportieren', 'als Datei sichern', exportData),
        ),
      ),
    ),
  );
}
