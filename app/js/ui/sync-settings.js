// Einstellungen > Dropbox: verbinden (Code einfügen), neu verbinden, trennen.
import { el, toast } from './dom.js';
import { syncText } from '../lib/sync.js';
import { uploadStatement, uploadReminder, UPLOAD_KEY } from '../lib/inbox.js';
import { BANK_KEY } from '../lib/bank.js';
import { localDate } from '../lib/entry.js';
import { monthLabel } from '../lib/dates.js';
import { store } from '../app-store.js';
import { dropbox, syncNow, syncStatus, disconnectDropbox } from './sync.js';

const actionRow = (label, hint, onclick) =>
  el('button', { class: 'list__row list__row--action', type: 'button', onclick },
    el('span', {}, label), el('span', { class: 'list__hint' }, hint));

// Außerhalb der Karte, weil sie sich bei jedem Sync neu zeichnet
let uploading = false;
let uploadNote = null; // { text, fehler }

async function sendStatement(files, rerender) {
  if (!files.length || uploading) return;
  uploading = true;
  uploadNote = null;
  rerender();
  try {
    const names = [];
    for (const file of files) {
      names.push(await uploadStatement(file, { dropbox }));
      await store.setSetting(UPLOAD_KEY, localDate());
    }
    uploadNote = { text: `${names.join(', ')} ${names.length === 1 ? 'ist' : 'sind'} hochgeladen und ${names.length === 1 ? 'wird' : 'werden'} beim nächsten Abgleich verarbeitet.` };
    toast('Hochgeladen');
  } catch (err) {
    if (!err.art) console.error(err);
    uploadNote = {
      fehler: true,
      text: err.art === 'offline' ? 'Kein Internet. Die Datei wurde nicht hochgeladen.'
        : err.art ? err.message : 'Das Hochladen hat nicht geklappt. Versuch es noch einmal.',
    };
  }
  uploading = false;
  rerender();
}

// Mehrere Dateien auf einmal, z. B. beide Banken
const fileInput = (rerender) => el('input', {
  class: 'visually-hidden', type: 'file', multiple: true, disabled: uploading,
  accept: '.csv,.pdf,text/csv,text/comma-separated-values,application/pdf',
  onchange: (ev) => sendStatement([...ev.target.files], rerender),
});

/** Ganze Zeile öffnet die Dateiauswahl (auf dem iPhone die Dateien-App). */
function uploadRow(rerender) {
  return el('label', { class: 'list__row list__row--action upload-row' },
    el('span', {}, 'Kontoauszug hochladen'),
    el('span', { class: 'list__hint' }, uploading ? 'lädt …' : 'CSV oder PDF'),
    fileInput(rerender));
}

/** Banner für die Übersicht ab dem 5. des Monats, solange die CSV fehlt. Nur mit verbundener Dropbox. */
export async function uploadBanner(rerender) {
  if (await dropbox.status() !== 'verbunden') return null;
  const [last, bank] = await Promise.all([store.getSetting(UPLOAD_KEY, null), store.getSetting(BANK_KEY, null)]);
  const month = uploadReminder(localDate(), last, bank?.stand);
  if (!month) return null;
  return el('label', { class: 'card upload-reminder', role: 'status' },
    el('span', { class: 'upload-reminder__text' },
      el('strong', {}, `Kontoauszüge für ${monthLabel(month).split(' ')[0]}`),
      el('span', {}, uploading ? 'lädt …' : 'Lade die CSV-Dateien deiner Banken hoch.')),
    el('span', { class: 'upload-reminder__btn', 'aria-hidden': 'true' }, 'Hochladen'),
    fileInput(rerender));
}

export async function dropboxCard(rerender) {
  const status = await dropbox.status();
  const listCard = (...rows) =>
    el('div', { class: 'card' }, el('ul', { class: 'list' }, rows.map((r) => el('li', {}, r))));

  if (status === 'verbunden') {
    const sync = await syncStatus();
    const card = listCard(
      actionRow('Zuletzt gesichert', syncText(sync), () => syncNow()),
      uploadRow(rerender),
      actionRow('Dropbox verbunden', 'trennen', async () => {
        if (!confirm('Dropbox trennen? Deine Einträge bleiben auf dem iPhone.')) return;
        const revoked = await disconnectDropbox();
        toast(revoked ? 'Dropbox getrennt' : 'Vom Gerät getrennt');
        rerender();
      }),
    );
    if (uploadNote) {
      card.append(el('p', { class: uploadNote.fehler ? 'connect__error' : 'upload-note', role: 'status' }, uploadNote.text));
    }
    if (sync.phase === 'fehler') card.append(el('p', { class: 'connect__error', role: 'alert' }, sync.message));
    return card;
  }

  if (!(await dropbox.isPending())) {
    return listCard(actionRow('Dropbox', status === 'abgelaufen' ? 'neu verbinden' : 'verbinden', async () => {
      await dropbox.begin();
      rerender();
    }));
  }

  const error = el('p', { class: 'connect__error', role: 'alert', id: 'dropbox-fehler' });
  const input = el('input', {
    class: 'field connect__code', type: 'text', id: 'dropbox-code', autocomplete: 'off', autocapitalize: 'off',
    autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Code einfügen',
    'aria-describedby': 'dropbox-fehler',
  });
  const submit = el('button', { class: 'btn btn--primary', type: 'submit' }, 'Verbinden');
  const form = el('form', {
    class: 'connect',
    onsubmit: async (ev) => {
      ev.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      error.textContent = '';
      try {
        await dropbox.finish(input.value);
        toast('Dropbox verbunden');
        rerender();
        syncNow();
      } catch (err) {
        error.textContent = err.art ? err.message : 'Das hat nicht geklappt. Versuch es noch einmal.';
        submit.disabled = false;
      }
    },
  },
  el('p', { class: 'connect__step' }, '1. Öffne Dropbox, tippe auf „Zulassen“ und kopiere den Code.'),
  // Echter Link statt window.open: den blockiert das iPhone nicht
  el('a', { class: 'btn connect__open', href: await dropbox.begin(), target: '_blank', rel: 'noopener noreferrer' }, 'Dropbox öffnen'),
  el('label', { class: 'connect__step', for: 'dropbox-code' }, '2. Füge den Code hier ein.'),
  input, error,
  el('div', { class: 'connect__actions' },
    el('button', { class: 'btn connect__open', type: 'button', onclick: async () => { await dropbox.cancel(); rerender(); } }, 'Abbrechen'),
    submit));
  return el('div', { class: 'card' }, form);
}
