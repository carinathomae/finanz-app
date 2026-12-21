// Karte in der Übersicht: Umsatzsteuer-Voranmeldung fürs letzte Quartal steht an.
// Bleibt stehen, bis Carina „Erledigt“ tippt. Der Haken wird über die Dropbox mitgesichert.
import { el } from './dom.js';
import { store } from '../app-store.js';
import { USTVA_KEY, ustvaReminder, quarterLabel } from '../lib/ustva.js';
import { localDate } from '../lib/entry.js';

const dayText = (datum) =>
  new Date(`${datum}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });

function deadlineText({ faellig, tage, ueberfaellig }) {
  if (ueberfaellig) return `Frist war ${dayText(faellig)}, bitte sofort abgeben.`;
  if (tage === 0) return 'Heute fällig, über ELSTER abgeben und zahlen.';
  if (tage === 1) return 'Morgen fällig, über ELSTER abgeben und zahlen.';
  return `Fällig ${dayText(faellig)} (noch ${tage} Tage), über ELSTER abgeben und zahlen.`;
}

export async function ustvaBanner(rerender) {
  const erledigt = await store.getSetting(USTVA_KEY, []);
  const r = ustvaReminder(localDate(), erledigt);
  if (!r) return null;
  const done = async () => {
    if (!confirm(`Voranmeldung für das ${quarterLabel(r.quartal)} abgegeben?`)) return;
    await store.setSetting(USTVA_KEY, [...erledigt, r.quartal]);
    rerender();
  };
  return el('div', { class: `card ustva-reminder${r.ueberfaellig ? ' is-over' : ''}`, role: 'status' },
    el('span', { class: 'ustva-reminder__text' },
      el('strong', {}, `USt-Voranmeldung ${quarterLabel(r.quartal)}`),
      el('span', {}, deadlineText(r))),
    el('button', { class: 'ustva-reminder__btn', type: 'button', onclick: done }, 'Erledigt'));
}
