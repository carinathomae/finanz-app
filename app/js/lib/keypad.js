// Logik des Ziffernfelds im Eintragen-Blatt. Der „Puffer“ ist der getippte Text, z. B. „12,5“.
import { parseAmount } from './money.js';

const MAX_WHOLE_DIGITS = 7;

export function pressKey(buffer, key) {
  if (key === 'back') return buffer.slice(0, -1);
  const [whole, frac] = buffer.split(',');

  if (key === ',') {
    if (buffer.includes(',')) return buffer;
    return `${buffer || '0'},`;
  }
  if (!/^\d$/.test(key)) return buffer;

  if (frac !== undefined) return frac.length >= 2 ? buffer : buffer + key;
  if (whole === '0') return key;
  if (whole.length >= MAX_WHOLE_DIGITS) return buffer;
  return buffer + key;
}

export function bufferToCents(buffer) {
  return parseAmount(buffer.replace(/,$/, '')) ?? 0;
}

export function centsToBuffer(cents) {
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  return frac === 0 ? String(whole) : `${whole},${String(frac).padStart(2, '0')}`;
}

/** Anzeige des Puffers mit Tausenderpunkten, z. B. „1234,5“ → „1.234,5“. */
export function displayBuffer(buffer) {
  if (buffer === '') return '0';
  const [whole, frac] = buffer.split(',');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return frac === undefined ? grouped : `${grouped},${frac}`;
}
