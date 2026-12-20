// Reports (noch leer) und Einstellungen. Fixkosten stehen in fixed.js.
import { el, emptyState, toast } from './dom.js';
import { store } from '../app-store.js';
import { buildExport } from '../lib/aggregate.js';
import { localDate } from '../lib/entry.js';
import { budgetCard } from './budget-settings.js';
import { dropboxCard } from './sync-settings.js';
import { CURRENCIES } from '../lib/fx.js';
import { DISPLAY_KEY, refreshDisplayRate } from './fx-sync.js';

const ICONS = {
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
  const actionRow = (label, hint, onclick) =>
    el('li', {}, el('button', { class: 'list__row list__row--action', type: 'button', onclick },
      el('span', {}, label), el('span', { class: 'list__hint' }, hint)));

  // Budgets kommen aus dem Speicher und werden nachgereicht; Änderungen zeichnen nur diesen Teil neu
  const budgetSlot = el('div', {});
  const fillBudgets = async () => {
    const scrollY = window.scrollY;
    budgetSlot.replaceChildren(await budgetCard(fillBudgets));
    window.scrollTo(0, scrollY);
  };
  fillBudgets();

  const dropboxSlot = el('div', {});
  const fillDropbox = async () => dropboxSlot.replaceChildren(await dropboxCard(fillDropbox));
  fillDropbox();
  // Stand der Sicherung live zeigen, solange diese Seite offen ist
  const onSync = () => (dropboxSlot.isConnected ? fillDropbox() : window.removeEventListener('sync-status', onSync));
  window.addEventListener('sync-status', onSync);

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
      el('p', { class: 'section-title' }, 'Budgets'),
      budgetSlot,
      el('p', { class: 'section-title' }, 'Sicherung'),
      dropboxSlot,
      el('p', { class: 'section-title' }, 'Allgemein'),
      el('div', { class: 'card' },
        el('ul', { class: 'list' },
          el('li', {}, el('label', { class: 'list__row' }, el('span', {}, 'Anzeigewährung'), displaySelect)),
          actionRow('Daten exportieren', 'als Datei sichern', exportData),
        ),
      ),
    ),
  );
}
