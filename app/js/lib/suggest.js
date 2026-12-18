// Kategorie-Vorschlag aus der Notiz, ganz ohne KI.
// Reihenfolge: 1. was du selbst schon so eingetragen hast (jüngster Eintrag gewinnt),
// 2. eine allgemeine Stichwortliste mit typischen Händlern.

import { LEGACY } from './categories.js';

const KEYWORDS = {
  // Nur Essbares aus dem Supermarkt, Bäcker, Markt
  lebensmittel: ['rewe', 'edeka', 'aldi', 'lidl', 'netto', 'penny', 'kaufland', 'real', 'baecker', 'baeckerei', 'backhaus',
    'too good to go', 'tgtg', 'supermarkt', 'lebensmittel', 'einkauf', 'biomarkt', 'denns', 'alnatura', 'obst', 'gemuese',
    'wochenmarkt', 'asia markt', 'kiosk'],
  // Alles Alltägliche, das kein Essen ist: Drogerie, Hygiene, Haushalt
  alltag: ['dm', 'rossmann', 'mueller drogerie', 'drogerie', 'hygiene', 'hautpflege', 'shampoo', 'zahnpasta', 'duschgel',
    'deo', 'klopapier', 'toilettenpapier', 'putzmittel', 'waschmittel', 'spuelmittel', 'haushalt', 'besen', 'muellbeutel',
    'apotheke', 'medikament', 'pflaster', 'tedi', 'action', 'baumarkt', 'obi', 'hornbach', 'bauhaus', 'friseur'],
  // Essen und Trinken außer Haus
  ausgehen: ['kaffee', 'cafe', 'coffee', 'starbucks', 'bar', 'kneipe', 'restaurant', 'pizza', 'doener', 'burger', 'sushi',
    'ramen', 'pho', 'eis', 'brunch', 'fruehstueck', 'mittagessen', 'abendessen', 'essen gehen', 'drinks', 'bier', 'wein',
    'cocktail', 'cocktails', 'aperol', 'lieferando', 'wolt', 'uber eats', 'imbiss', 'mensa', 'trinkgeld'],
  // Events, Hobbys, Geschenke
  fun: ['kino', 'konzert', 'festival', 'eventim', 'ticketmaster', 'theater', 'opernhaus', 'museum', 'ausstellung', 'tickets',
    'eintritt', 'comedy', 'lesung', 'workshop', 'kurs', 'hobby', 'bowling', 'bouldern', 'klettern', 'schwimmbad', 'sauna',
    'escape room', 'freizeitpark', 'party', 'geschenk', 'geburtstag', 'blumen', 'mitbringsel'],
  shopping: ['amazon', 'zalando', 'h m', 'zara', 'ikea', 'primark', 'uniqlo', 'tk maxx', 'vinted', 'kleiderkreisel', 'about you',
    'kleidung', 'klamotten', 'schuhe', 'deko', 'buchhandlung', 'thalia', 'etsy'],
  mobilitaet: ['flixbus', 'flixtrain', 'db', 'bahn', 'deutsche bahn', 'logpay', 'rheinbahn', 'vrr', 'deutschlandticket',
    'lime', 'dott', 'bolt', 'uber', 'taxi', 'nextbike', 'leihrad', 'tanken', 'tankstelle', 'parken', 'scooter', 'bus', 'zug',
    'flug', 'ryanair', 'eurowings', 'lufthansa', 'easyjet', 'condor', 'gepaeck', 'mietwagen', 'faehre'],
  unterkuenfte: ['booking', 'airbnb', 'hotel', 'hostel', 'unterkunft', 'ferienwohnung', 'pension', 'camping', 'campingplatz'],
  // Arbeitsmittel wie Elektronik
  business: ['elektronik', 'mediamarkt', 'media markt', 'saturn', 'cyberport', 'notebooksbilliger', 'apple store', 'laptop',
    'kamera', 'objektiv', 'mikrofon', 'stativ', 'festplatte', 'sd karte', 'ladekabel', 'kabel', 'adapter', 'monitor',
    'buerobedarf', 'druckerei', 'business'],
  gebuehren: ['gebuehr', 'gebuehren', 'entgelt', 'kontofuehrung', 'mahnung', 'bussgeld', 'strafzettel', 'zinsen', 'porto'],
};

/** Kleinbuchstaben, Umlaute ausgeschrieben, alles außer Buchstaben und Ziffern wird Leerzeichen. */
export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Stichworte einmal vorbereiten: [normalisiertes Stichwort, Kategorie], längste zuerst
const KEYWORD_LIST = Object.entries(KEYWORDS)
  .flatMap(([kategorie, words]) => words.map((w) => [normalize(w), kategorie]))
  .sort((a, b) => b[0].length - a[0].length);

function matchKeyword(text) {
  const hay = ` ${text} `;
  for (const [kw, kategorie] of KEYWORD_LIST) {
    // Ganzes Wort, oder Wortanfang bei Stichworten ab 4 Buchstaben („baeckerei“ passt zu „baecker“)
    if (hay.includes(` ${kw} `) || (kw.length >= 4 && hay.includes(` ${kw}`))) return kategorie;
  }
  return null;
}

/**
 * Gedächtnis aus deinen bisherigen Einträgen: Notiz (und ihr erstes Wort) → Kategorie.
 * Bei mehreren Einträgen mit gleicher Notiz zählt der zuletzt geänderte.
 */
export function buildMemory(entries) {
  const memory = new Map();
  const remember = (key, kategorie, when) => {
    const prev = memory.get(key);
    if (!prev || when > prev.when) memory.set(key, { kategorie, when });
  };
  for (const e of entries) {
    const key = normalize(e.notiz);
    if (!key) continue;
    const kategorie = LEGACY[e.kategorie] ?? e.kategorie;
    remember(`satz:${key}`, kategorie, e.geaendert ?? '');
    const first = key.split(' ')[0];
    if (first.length >= 3) remember(`wort:${first}`, kategorie, e.geaendert ?? '');
  }
  return memory;
}

/** Vorschlag für eine Notiz: { kategorie, quelle: 'gelernt' | 'stichwort' } oder null. */
export function suggestCategory(notiz, memory) {
  const text = normalize(notiz);
  if (!text) return null;

  const first = text.split(' ')[0];
  const learned = memory.get(`satz:${text}`) ?? (first.length >= 3 ? memory.get(`wort:${first}`) : undefined);
  if (learned) return { kategorie: learned.kategorie, quelle: 'gelernt' };

  const kategorie = matchKeyword(text);
  return kategorie ? { kategorie, quelle: 'stichwort' } : null;
}
