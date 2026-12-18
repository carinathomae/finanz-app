// Geometrie fürs Kreisdiagramm: Anteile als Bruchteile des Kreises (0 bis 1).
// Die Stücke folgen der festen Farb-Reihenfolge (CHART_ORDER), nicht der Größe:
// nur so sind benachbarte Farben geprüft unterscheidbar.

export function donutSegments(byCategory, order) {
  const items = byCategory.filter((c) => c.cent > 0);
  const total = items.reduce((s, c) => s + c.cent, 0);
  if (!total) return [];
  const rank = (id) => {
    const i = order.indexOf(id);
    return i === -1 ? order.length : i;
  };
  let start = 0;
  return [...items]
    .sort((a, b) => rank(a.kategorie) - rank(b.kategorie))
    .map((c) => {
      const length = c.cent / total;
      const seg = { kategorie: c.kategorie, cent: c.cent, start, length };
      start += length;
      return seg;
    });
}
