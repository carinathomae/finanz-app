// Budgets: alles optional. Ohne Einstellung gibt es nur Summen.
// Beträge in Euro-Cent. Fixkosten sind keine Einträge und zählen hier nie mit.
import { daysInMonth } from './dates.js';
import { summarizeMonth } from './aggregate.js';

/**
 * Gespeicherte Einstellung → aktive Budgets.
 * Gespeichert wird { tag: {an, cent}, monat: {an, cent}, grenzen: { kategorie: {an, cent} } },
 * damit ein ausgeschaltetes Budget seinen Wert behält. Aktiv ist nur „an“ mit Betrag > 0.
 */
export function normalizeBudgets(raw) {
  const active = (b) => (b && b.an && Number.isInteger(b.cent) && b.cent > 0 ? b.cent : null);
  const grenzen = {};
  for (const [kategorie, b] of Object.entries(raw?.grenzen ?? {})) {
    const cent = active(b);
    if (cent) grenzen[kategorie] = cent;
  }
  return { tag: active(raw?.tag), monat: active(raw?.monat), grenzen };
}

/** Warnstufe: 0, 80 (ab 80 %) oder 100 (ab 100 %). Ganzzahlig gerechnet. */
export function level(spent, limit) {
  if (spent >= limit) return 100;
  if (spent * 5 >= limit * 4) return 80;
  return 0;
}

/** Tagesbudget für heute. Rot erst, wenn mehr als das Budget ausgegeben ist. */
export function dayBudget(spent, budget) {
  if (!budget) return null;
  return {
    budget,
    spent,
    rest: Math.max(0, budget - spent),
    over: Math.max(0, spent - budget),
    status: spent > budget ? 'rot' : 'gruen',
  };
}

/** Monatsbudget mit Tempo („Tag 12 von 31, schon 61 % ausgegeben“). Jeder Monat startet neu. */
export function monthBudget(spent, budget, month, today) {
  if (!budget) return null;
  const tage = daysInMonth(month);
  const current = today.slice(0, 7);
  const tag = month === current ? Number(today.slice(8, 10)) : month < current ? tage : 0;
  return {
    budget,
    spent,
    rest: Math.max(0, budget - spent),
    over: Math.max(0, spent - budget),
    anteil: spent / budget,
    tag,
    tage,
    stufe: level(spent, budget),
  };
}

/** Kategorie-Grenzen des Monats, höchster Anteil zuerst. */
export function categoryLimits(byCategory, grenzen) {
  const spent = new Map(byCategory.map((c) => [c.kategorie, c.cent]));
  return Object.entries(grenzen)
    .map(([kategorie, grenze]) => {
      const cent = spent.get(kategorie) ?? 0;
      return { kategorie, cent, grenze, anteil: cent / grenze, stufe: level(cent, grenze) };
    })
    .sort((a, b) => b.anteil - a.anteil);
}

/**
 * Monatsleiste: ein Punkt pro Tag. Jeder Tag hat das volle Tagesbudget, ohne Übertrag.
 * Status: 'rot' (drüber), 'gruen' (vorbei und im Budget), 'heute' (läuft noch), 'zukunft'.
 */
export function dayStrip(entries, month, today, budget) {
  if (!budget) return null;
  const perDay = new Map();
  for (const e of entries) {
    if (e.datum.startsWith(month)) perDay.set(e.datum, (perDay.get(e.datum) ?? 0) + e.betragEurCent);
  }
  return Array.from({ length: daysInMonth(month) }, (_, i) => {
    const datum = `${month}-${String(i + 1).padStart(2, '0')}`;
    const cent = perDay.get(datum) ?? 0;
    const isToday = datum === today;
    let status;
    if (cent > budget) status = 'rot';
    else if (datum > today) status = 'zukunft';
    else if (isToday) status = 'heute';
    else status = 'gruen';
    return { datum, tag: i + 1, cent, isToday, status };
  });
}

/**
 * Alles für die Übersicht eines Monats: Summen plus die eingeschalteten Budgets und Hinweise.
 * Ohne Budgets sind tag, monat und tage null und es gibt keine Hinweise.
 */
export function evaluateBudgets(entries, month, today, rawBudgets) {
  const budgets = normalizeBudgets(rawBudgets);
  const summary = summarizeMonth(entries, month, today);
  const tag = summary.isCurrent ? dayBudget(summary.today, budgets.tag) : null;
  const monat = monthBudget(summary.total, budgets.monat, month, today);
  const grenzen = categoryLimits(summary.byCategory, budgets.grenzen);

  const hinweise = [];
  if (tag?.status === 'rot') hinweise.push({ art: 'tag', stufe: 100, over: tag.over });
  if (monat?.stufe) hinweise.push({ art: 'monat', stufe: monat.stufe, cent: monat.spent, budget: monat.budget });
  for (const g of grenzen) {
    if (g.stufe) hinweise.push({ art: 'kategorie', kategorie: g.kategorie, stufe: g.stufe, cent: g.cent, grenze: g.grenze });
  }

  return { summary, tag, monat, grenzen, tage: dayStrip(entries, month, today, budgets.tag), hinweise };
}
