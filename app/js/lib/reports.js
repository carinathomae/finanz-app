// Monatskarten aus bank.json (schreibt nur Claude am PC). Die App rechnet nichts nach, sie prüft und zeigt.

const isCent = (n) => Number.isInteger(n);
const isPosten = (list, name) => Array.isArray(list ?? [])
  && (list ?? []).every((p) => typeof p?.[name] === 'string' && p[name] && isCent(p.cent));

/** Was an einer Karte nicht stimmt, als Text. null = alles in Ordnung. */
export function cardError(k) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(k?.monat ?? '')) return 'Monat fehlt oder ist ungültig';
  for (const name of ['einnahmenCent', 'fixCent', 'variabelCent', 'ueberschussCent', 'bleibtCent']) {
    if (!isCent(k[name])) return `${name} ist kein ganzer Centbetrag`;
  }
  if (k.einnahmenCent - k.fixCent - k.variabelCent !== k.ueberschussCent) return 'Einnahmen minus Kosten ergibt nicht den Überschuss';
  if (k.bleibtCent > k.ueberschussCent) return '„bleibt dir“ ist größer als der Überschuss';
  if (!isPosten(k.top, 'kategorie')) return 'top ist ungültig';
  if (!isPosten(k.ausreisser, 'text')) return 'ausreisser ist ungültig';
  if (typeof (k.text ?? '') !== 'string') return 'text ist ungültig';
  return null;
}

/** Gültige Karten, neuester Monat oben. Kaputte Karten werden ausgelassen, der Rest bleibt sichtbar. */
export function monthCards(bank) {
  return (bank?.monatskarten ?? [])
    .filter((k) => !cardError(k))
    .sort((a, b) => b.monat.localeCompare(a.monat))
    .map((k) => ({
      ...k,
      ruecklageCent: k.ueberschussCent - k.bleibtCent,
      top: (k.top ?? []).slice(0, 3),
      ausreisser: k.ausreisser ?? [],
      text: (k.text ?? '').trim(),
    }));
}

/** Neue Karten einsetzen: je Monat ersetzt die neue die alte. Wirft bei einer ungültigen Karte. */
export function putCards(old, added) {
  const cards = new Map((old ?? []).map((k) => [k.monat, k]));
  for (const k of added) {
    const error = cardError(k);
    if (error) throw new Error(`Monatskarte ${k?.monat ?? '?'}: ${error}.`);
    cards.set(k.monat, k);
  }
  return [...cards.values()].sort((a, b) => a.monat.localeCompare(b.monat));
}
