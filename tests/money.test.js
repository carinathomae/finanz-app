import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, formatCents } from '../app/js/lib/money.js';

const NBSP = ' ';

test('parseAmount: deutsche Eingaben', () => {
  assert.equal(parseAmount('12'), 1200);
  assert.equal(parseAmount('12,5'), 1250);
  assert.equal(parseAmount('12,50'), 1250);
  assert.equal(parseAmount('0,99'), 99);
  assert.equal(parseAmount(',5'), 50);
  assert.equal(parseAmount('1.234,56'), 123456);
  assert.equal(parseAmount('1.234.567,8'), 123456780);
});

test('parseAmount: Punkt als Komma und Tausenderpunkt', () => {
  assert.equal(parseAmount('12.5'), 1250);
  assert.equal(parseAmount('12.50'), 1250);
  assert.equal(parseAmount('1.234'), 123400);
  assert.equal(parseAmount('1.234.567'), 123456700);
});

test('parseAmount: Leerzeichen und Eurozeichen werden ignoriert', () => {
  assert.equal(parseAmount(' 12,50 € '), 1250);
  assert.equal(parseAmount('€12'), 1200);
  assert.equal(parseAmount(12.5), 1250);
});

test('parseAmount: ungültige Eingaben ergeben null', () => {
  for (const bad of ['', '   ', 'abc', '-5', '12,555', '1,2,3', '12..5', null, undefined, NaN, -3]) {
    assert.equal(parseAmount(bad), null, `erwartet null für ${JSON.stringify(bad)}`);
  }
});

test('parseAmount: keine Rundungsfehler', () => {
  assert.equal(parseAmount('0,1') + parseAmount('0,2'), 30);
  assert.equal(parseAmount('19,99'), 1999);
  assert.equal(parseAmount(0.29), 29);
});

test('formatCents: Euro auf Deutsch', () => {
  assert.equal(formatCents(123456), `1.234,56${NBSP}€`);
  assert.equal(formatCents(0), `0,00${NBSP}€`);
  assert.equal(formatCents(5), `0,05${NBSP}€`);
  assert.equal(formatCents(-1250), `-12,50${NBSP}€`);
});

test('formatCents: andere Währungen', () => {
  // Je nach Gerät „THB“ oder „฿“
  assert.match(formatCents(45000, 'THB'), /^450,00\s(THB|฿)$/);
  assert.match(formatCents(1999, 'USD'), /^19,99\s\$$/);
});
