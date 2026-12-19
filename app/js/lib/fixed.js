// Fixkosten: reine Übersicht aus bank.json. Zählen nie in Budgets oder im Kreisdiagramm.
//
// Format (Teil von bank.json, schreibt nur Claude am PC):
// {
//   "stand": "JJJJ-MM-TT",
//   "fixkosten": [
//     { "id": "abo-musik", "name": "Musik-Abo", "betragCent": 1199, "rhythmus": "monatlich",
//       "aenderung": { "vonCent": 999, "seit": "JJJJ-MM-TT" } }
//   ]
// }
// betragCent ist immer der aktuelle Betrag pro Zahlung. rhythmus: monatlich, quartal, halbjahr, jahr.
// aenderung (optional): alter Betrag pro Zahlung und ab wann der neue gilt.
// Bestätigte Änderungen merkt sich das iPhone selbst (Einstellung, Liste von Schlüsseln).

export const RHYTHMEN = {
  monatlich: { monate: 1, label: 'monatlich' },
  quartal: { monate: 3, label: 'vierteljährlich' },
  halbjahr: { monate: 6, label: 'halbjährlich' },
  jahr: { monate: 12, label: 'jährlich' },
};

const isCent = (v) => Number.isInteger(v) && v >= 0;

/** Monatsanteil in Cent, z. B. 120 € jährlich ergibt 10 € pro Monat. */
export function monthlyCents(betragCent, rhythmus = 'monatlich') {
  const r = RHYTHMEN[rhythmus] ?? RHYTHMEN.monatlich;
  return Math.round(betragCent / r.monate);
}

/** Eindeutiger Schlüssel einer Änderung. Ändert sich der Betrag erneut, gibt es einen neuen Schlüssel. */
export function changeKey(posten) {
  if (!posten?.aenderung) return null;
  return `${posten.id}|${posten.aenderung.seit ?? ''}|${posten.betragCent}`;
}

/** Gültige Posten aus bank.json lesen. Kaputte Einträge werden übersprungen statt die Seite zu stören. */
export function readFixed(bank) {
  const list = Array.isArray(bank?.fixkosten) ? bank.fixkosten : [];
  return list.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string'
    && p.name.trim() && isCent(p.betragCent) && p.aktiv !== false);
}

/**
 * Alles, was die Seite braucht: Posten mit Monatsbetrag (größter oben), Summe und offene Änderungen.
 * @param {object} bank  Inhalt von bank.json (oder null vor dem ersten Sync)
 * @param {string[]} bestaetigt  Schlüssel bereits bestätigter Änderungen
 */
export function fixedOverview(bank, bestaetigt = []) {
  const done = new Set(bestaetigt);
  const posten = readFixed(bank).map((p) => {
    const rhythmus = RHYTHMEN[p.rhythmus] ? p.rhythmus : 'monatlich';
    const a = p.aenderung;
    const hatAenderung = a && isCent(a.vonCent) && a.vonCent !== p.betragCent;
    const key = hatAenderung ? changeKey(p) : null;
    return {
      id: p.id,
      name: p.name.trim(),
      rhythmus,
      betragCent: p.betragCent,
      monatCent: monthlyCents(p.betragCent, rhythmus),
      aenderung: hatAenderung ? {
        key,
        vonCent: a.vonCent,
        seit: a.seit ?? null,
        offen: !done.has(key),
      } : null,
    };
  }).sort((x, y) => y.monatCent - x.monatCent || x.name.localeCompare(y.name, 'de'));

  const summeCent = posten.reduce((s, p) => s + p.monatCent, 0);
  return {
    stand: bank?.stand ?? null,
    posten,
    summeCent,
    jahrCent: summeCent * 12,
    offen: posten.filter((p) => p.aenderung?.offen).length,
  };
}

/**
 * Änderung bestätigen. Gibt die neue Liste der Schlüssel zurück.
 * Schlüssel, die in bank.json nicht mehr vorkommen, fallen dabei weg, damit die Liste klein bleibt.
 */
export function confirmChange(bestaetigt, key, bank) {
  const current = new Set(readFixed(bank).map(changeKey).filter(Boolean));
  const next = new Set((bestaetigt ?? []).filter((k) => current.has(k)));
  if (current.has(key)) next.add(key);
  return [...next];
}
