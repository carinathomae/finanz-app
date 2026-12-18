// Kategorien der variablen Kosten (Stand 18.12.2026).
//
// Farben: die 8 geprüften Farbtöne der dataviz-Palette, je eine Stufe für hell und dunkel.
// Gebühren und Sonstiges sind bewusst neutral grau (eine 9. und 10. Farbe wäre nicht mehr
// unterscheidbar). Geprüft am 18.12.2026 mit validate_palette.js in CHART_ORDER als Ring:
// hell (Fläche #F3F1EC) und dunkel (Fläche #241E33) alle Farbschwäche-Abstände >= 8,
// Normalsicht >= 15. Kontrast einiger heller Töne < 3:1, deshalb immer mit Symbol und Namen.

export const CATEGORIES = [
  { id: 'lebensmittel', name: 'Lebensmittel', short: 'Lebensmittel', light: '#008a17', dark: '#0aac23',
    icon: ['M5 10h14l-1.6 9.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8z', 'M9 10l3-6 3 6', 'M10 14v3M14 14v3'] },
  { id: 'alltag', name: 'Alltag', short: 'Alltag', light: '#f2a600', dark: '#d28e05', darkInk: true,
    icon: ['M8.5 9h7v10.5a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5z', 'M12 9V5.5h3.5', 'M10 5.5h2', 'M8.5 13h7'] },
  { id: 'ausgehen', name: 'Ausgehen (Essen & Trinken)', short: 'Ausgehen', light: '#f47230', dark: '#e76624',
    icon: ['M7 3h10l-1 7a4 4 0 0 1-8 0z', 'M12 14v7', 'M8 21h8'] },
  { id: 'fun', name: 'Fun (Events, Hobbys, Geschenke)', short: 'Fun', light: '#ee7fac', dark: '#e24d8b',
    icon: ['M12 3.5l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.2l-5.1 2.7 1.1-5.6-4.2-3.9 5.7-.7z'] },
  { id: 'shopping', name: 'Shopping', short: 'Shopping', light: '#6a4ce2', dark: '#9887ef',
    icon: ['M6 8h12l-1 13H7z', 'M9 8V6a3 3 0 0 1 6 0v2'] },
  { id: 'mobilitaet', name: 'Mobilität', short: 'Mobilität', light: '#257de0', dark: '#338ced',
    icon: ['M7 4h10a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3z', 'M4 11h16', 'M8 17l-2 3M16 17l2 3', 'M8 14h.01M16 14h.01'] },
  { id: 'unterkuenfte', name: 'Unterkünfte', short: 'Unterkünfte', light: '#00b894', dark: '#00a888',
    icon: ['M3 19V6', 'M3 15h18v4', 'M21 15v-3a3 3 0 0 0-3-3h-7v6', 'M5.5 11.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0'] },
  { id: 'business', name: 'Business Expenses', short: 'Business', light: '#ec4647', dark: '#eb6263',
    icon: ['M5 6h14a1 1 0 0 1 1 1v9H4V7a1 1 0 0 1 1-1z', 'M2 19h20', 'M10 16.5h4'] },
  { id: 'gebuehren', name: 'Gebühren', short: 'Gebühren', light: '#5f6b7a', dark: '#969eab',
    icon: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6M9 12h6M9 16h3'] },
  { id: 'sonstiges', name: 'Sonstiges', short: 'Sonstiges', light: '#a59d95', dark: '#6e6862', darkInk: true,
    icon: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4', 'M12 16.5h.01'] },
];

/**
 * Feste Reihenfolge im Kreisdiagramm (nicht nach Größe sortieren!):
 * nur in dieser Reihenfolge sind benachbarte Farben geprüft unterscheidbar.
 */
export const CHART_ORDER = ['mobilitaet', 'ausgehen', 'unterkuenfte', 'alltag', 'fun',
  'lebensmittel', 'shopping', 'business', 'gebuehren', 'sonstiges'];

/** Standard: oben im Eintragen-Blatt sichtbar ist alles außer Sonstiges (das liegt hinter „Mehr“). */
export const DEFAULT_VISIBLE = CATEGORIES.map((c) => c.id).filter((id) => id !== 'sonstiges');

/** Alte Kategorien (bis 18.12.2026) und wohin sie umziehen. */
export const LEGACY = {
  events: 'fun',
  geschenke: 'fun',
  reise: 'unterkuenfte',
  gesundheit: 'alltag',
};

const byId = new Map(CATEGORIES.map((c) => [c.id, c]));

export function categoryById(id) {
  return byId.get(LEGACY[id] ?? id) ?? byId.get('sonstiges');
}

/** Gibt eine aktualisierte Kopie zurück, wenn der Eintrag noch eine alte Kategorie hat, sonst null. */
export function migrateCategory(entry) {
  const neu = LEGACY[entry.kategorie];
  return neu ? { ...entry, kategorie: neu } : null;
}

/** CSS-Variablen für ein Element mit Klasse „cat-scope“ (Farbe hell/dunkel, Schriftfarbe auf Vollfarbe). */
export function catStyle(c) {
  return `--cat-l: ${c.light}; --cat-d: ${c.dark}; --cat-ink-l: ${c.darkInk ? '#1E1A2B' : '#FFFFFF'}`;
}
