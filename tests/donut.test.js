import { test } from 'node:test';
import assert from 'node:assert/strict';
import { donutSegments } from '../app/js/lib/donut.js';

const ORDER = ['mobilitaet', 'ausgehen', 'unterkuenfte', 'alltag', 'fun', 'lebensmittel'];

test('Stücke folgen der festen Reihenfolge, nicht der Größe', () => {
  const segs = donutSegments([
    { kategorie: 'lebensmittel', cent: 600 },
    { kategorie: 'ausgehen', cent: 300 },
    { kategorie: 'mobilitaet', cent: 100 },
  ], ORDER);
  assert.deepEqual(segs.map((s) => s.kategorie), ['mobilitaet', 'ausgehen', 'lebensmittel']);
});

test('Anfang und Länge ergeben zusammen den ganzen Kreis', () => {
  const segs = donutSegments([
    { kategorie: 'lebensmittel', cent: 600 },
    { kategorie: 'ausgehen', cent: 300 },
    { kategorie: 'mobilitaet', cent: 100 },
  ], ORDER);
  assert.equal(segs[0].start, 0);
  assert.ok(Math.abs(segs[0].length - 0.1) < 1e-9);
  assert.ok(Math.abs(segs[1].start - 0.1) < 1e-9);
  assert.ok(Math.abs(segs[2].start + segs[2].length - 1) < 1e-9);
});

test('Unbekannte Kategorien kommen ans Ende', () => {
  const segs = donutSegments([
    { kategorie: 'xyz', cent: 100 },
    { kategorie: 'ausgehen', cent: 100 },
  ], ORDER);
  assert.deepEqual(segs.map((s) => s.kategorie), ['ausgehen', 'xyz']);
});

test('Leer oder null ergibt keine Stücke', () => {
  assert.deepEqual(donutSegments([], ORDER), []);
  assert.deepEqual(donutSegments([{ kategorie: 'fun', cent: 0 }], ORDER), []);
});
