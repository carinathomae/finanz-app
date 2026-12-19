// Geld wird intern immer in Cent (ganze Zahl) gerechnet, nie mit Kommazahlen.

/**
 * Liest eine Betragseingabe und gibt Cent zurück, oder null bei ungültiger Eingabe.
 * Versteht „12,5“, „1.234,56“, „12.50“, „1.234“ (Tausenderpunkt) und Zahlen.
 * Negative Beträge und mehr als zwei Nachkommastellen sind ungültig.
 */
export function parseAmount(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return null;
    return Math.round(input * 100);
  }
  if (typeof input !== 'string') return null;

  let s = input.replace(/[\s €]/g, '');
  if (s === '' || !/^[\d.,]+$/.test(s)) return null;

  if (s.includes(',')) {
    // Deutsches Format: Punkte sind Tausendertrenner, Komma ist das Dezimalzeichen
    if (s.split(',').length > 2) return null;
    const [whole, frac] = s.split(',');
    if (whole !== '' && !/^\d{1,3}(\.\d{3})*$|^\d+$/.test(whole)) return null;
    s = `${whole.replace(/\./g, '') || '0'}.${frac}`;
  } else if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.some((p) => p === '')) return null;
    const last = parts[parts.length - 1];
    // „1.234“ oder „1.234.567“: Tausenderpunkte. Sonst ist der eine Punkt das Dezimalzeichen.
    if (last.length === 3 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = parts.join('');
    else if (parts.length > 2) return null;
  }

  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const [, whole, frac = ''] = m;
  if (frac.length > 2) return null;
  if (whole === '' && frac === '') return null;
  return Number(whole || '0') * 100 + Number(frac.padEnd(2, '0'));
}

const formatters = new Map();

/** Währungen, die im Alltag ohne Nachkommastellen gezeigt werden (z. B. 50.000 IDR). */
export const ZERO_DECIMALS = new Set(['JPY', 'KRW', 'ISK', 'IDR', 'HUF', 'VND']);

/** Formatiert Cent als Betrag, z. B. 123456 → „1.234,56 €“. */
export function formatCents(cents, currency = 'EUR') {
  if (!formatters.has(currency)) {
    const digits = ZERO_DECIMALS.has(currency) ? 0 : 2;
    formatters.set(currency, new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }));
  }
  return formatters.get(currency).format(cents / 100);
}
