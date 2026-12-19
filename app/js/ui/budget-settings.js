// Einstellungen > Budgets: Tagesbudget, Monatsbudget, Grenzen pro Kategorie.
// Alles optional. Gespeichert unter „budgets“ als { tag:{an,cent}, monat:{an,cent}, grenzen:{id:{an,cent}} },
// so bleibt ein Betrag erhalten, wenn man das Budget nur ausschaltet.
import { el, icon, toast } from './dom.js';
import { store } from '../app-store.js';
import { CATEGORIES, catStyle } from '../lib/categories.js';
import { parseAmount, formatCents } from '../lib/money.js';
import { normalizeBudgets } from '../lib/budget.js';

export const BUDGET_KEY = 'budgets';
const CHEVRON = ['M9 5l7 7-7 7'];

let limitsOpen = false;

const toInput = (cent) =>
  cent ? (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';

/** Betragsfeld: leer erlaubt (heißt „kein Betrag“), ungültige Eingabe wird zurückgesetzt. */
function amountField({ cent, label, placeholder, onSave }) {
  return el('input', {
    class: 'field budget-field',
    type: 'text',
    inputmode: 'decimal',
    enterkeyhint: 'done',
    autocomplete: 'off',
    'aria-label': label,
    placeholder,
    value: toInput(cent),
    onkeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); },
    onchange: async (ev) => {
      const text = ev.target.value.trim();
      const value = text === '' ? 0 : parseAmount(text);
      if (value == null) {
        toast('Bitte einen Betrag wie 40 oder 12,50 eingeben');
        ev.target.value = toInput(cent);
        return;
      }
      cent = value;
      ev.target.value = toInput(value);
      await onSave(value);
    },
  });
}

export async function budgetCard(rerender) {
  const raw = await store.getSetting(BUDGET_KEY, {});
  const budgets = { tag: { an: false, cent: 0 }, monat: { an: false, cent: 0 }, grenzen: {}, ...raw };
  const save = async (message) => {
    await store.setSetting(BUDGET_KEY, budgets);
    if (message) toast(message);
  };

  // Tages- und Monatsbudget: Schalter in der Zeile, Betrag darunter, wenn an
  const mainBudget = (key, label, unit, example) => {
    const b = budgets[key];
    return el('li', { class: 'budget-item' },
      el('label', { class: 'list__row budget-item__head' },
        el('span', {}, label),
        el('input', {
          class: 'switch', type: 'checkbox', role: 'switch', 'aria-label': `${label} verwenden`,
          checked: b.an,
          onchange: async (ev) => {
            budgets[key] = { ...budgets[key], an: ev.target.checked };
            await save(ev.target.checked ? null : `${label} aus`);
            rerender();
          },
        })),
      b.an && el('div', { class: 'budget-item__amount' },
        amountField({
          cent: b.cent,
          label: `${label} in Euro`,
          placeholder: `z. B. ${example}`,
          onSave: async (cent) => {
            budgets[key] = { an: true, cent };
            await save(cent ? `${label}: ${formatCents(cent)}` : `${label} ohne Betrag`);
          },
        }),
        el('span', { class: 'budget-item__unit' }, unit)),
    );
  };

  const countText = () => {
    const n = Object.keys(normalizeBudgets(budgets).grenzen).length;
    return n ? `${n} aktiv` : 'keine';
  };
  // Zähler direkt anpassen statt neu zu zeichnen: sonst schließt sich auf dem iPhone die Tastatur
  const countLabel = el('span', {}, countText());

  const limitsList = limitsOpen && el('ul', { class: 'list budget-limits' }, CATEGORIES.map((c) => {
    const g = budgets.grenzen[c.id];
    return el('li', { class: 'budget-limit cat-scope', style: catStyle(c) },
      el('span', { class: 'cat-icon' }, icon(c.icon)),
      el('span', { class: 'budget-limit__name' }, c.short),
      amountField({
        cent: g?.an ? g.cent : 0,
        label: `Monatsgrenze ${c.short} in Euro`,
        placeholder: 'keine',
        onSave: async (cent) => {
          if (cent) budgets.grenzen = { ...budgets.grenzen, [c.id]: { an: true, cent } };
          else {
            const { [c.id]: _, ...rest } = budgets.grenzen;
            budgets.grenzen = rest;
          }
          countLabel.textContent = countText();
          await save(cent ? `${c.short}: höchstens ${formatCents(cent)} im Monat` : `${c.short}: keine Grenze`);
        },
      }),
      el('span', { class: 'budget-item__unit' }, '€'));
  }));

  return el('div', { class: 'stack budget-settings' },
    el('div', { class: 'card' },
      el('ul', { class: 'list' },
        mainBudget('tag', 'Tagesbudget', '€ pro Tag', '40'),
        mainBudget('monat', 'Monatsbudget', '€ im Monat', '1.000'),
        el('li', {},
          el('button', {
            class: 'list__row list__row--action budget-limits__toggle', type: 'button',
            'aria-expanded': String(limitsOpen),
            onclick: () => { limitsOpen = !limitsOpen; rerender(); },
          },
          el('span', {}, 'Grenzen pro Kategorie'),
          el('span', { class: 'list__hint' }, countLabel, icon(CHEVRON)))),
      ),
      limitsList,
    ),
    el('p', { class: 'budget-note' },
      'Alles freiwillig. Ohne Budget zählt die App nur zusammen. Jeder Tag und jeder Monat startet neu, Fixkosten zählen nie mit.'),
  );
}
