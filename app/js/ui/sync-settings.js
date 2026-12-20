// Einstellungen > Dropbox: verbinden (Code einfügen), neu verbinden, trennen.
import { el, toast } from './dom.js';
import { store } from '../app-store.js';
import { createDropbox } from '../lib/dropbox.js';

export const dropbox = createDropbox({ store });

const actionRow = (label, hint, onclick) =>
  el('button', { class: 'list__row list__row--action', type: 'button', onclick },
    el('span', {}, label), el('span', { class: 'list__hint' }, hint));

export async function dropboxCard(rerender) {
  const status = await dropbox.status();
  const listCard = (...rows) =>
    el('div', { class: 'card' }, el('ul', { class: 'list' }, rows.map((r) => el('li', {}, r))));

  if (status === 'verbunden') {
    return listCard(
      el('div', { class: 'list__row' }, el('span', {}, 'Dropbox'), el('span', { class: 'list__hint' }, 'verbunden')),
      actionRow('Verbindung', 'trennen', async () => {
        if (!confirm('Dropbox trennen? Deine Einträge bleiben auf dem iPhone.')) return;
        const revoked = await dropbox.disconnect();
        toast(revoked ? 'Dropbox getrennt' : 'Vom Gerät getrennt');
        rerender();
      }),
    );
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
