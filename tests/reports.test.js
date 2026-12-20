import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardError, monthCards, putCards } from '../app/js/lib/reports.js';

// Alles erfunden
const card = (monat, extra = {}) => ({
  monat, einnahmenCent: 100000, fixCent: 30000, variabelCent: 20000, ueberschussCent: 50000, bleibtCent: 25000,
  top: [{ kategorie: 'Lebensmittel', cent: 9000 }], ausreisser: [{ text: 'Testfahrrad', cent: 8000 }], text: 'Testmonat.', ...extra,
});

test('Ohne Karten leer', () => {
  assert.deepEqual(monthCards(null), []);
  assert.deepEqual(monthCards({ schemaVersion: 1 }), []);
});

test('Neueste oben, Rücklage ergibt sich aus Überschuss und „bleibt dir“, höchstens drei Kategorien', () => {
  const top = ['A', 'B', 'C', 'D'].map((kategorie) => ({ kategorie, cent: 1 }));
  const list = monthCards({ monatskarten: [card('2025-12'), card('2026-02', { top }), card('2026-01')] });
  assert.deepEqual(list.map((k) => k.monat), ['2026-02', '2026-01', '2025-12']);
  assert.equal(list[0].ruecklageCent, 25000);
  assert.equal(list[0].top.length, 3);
});

test('Optionale Teile dürfen fehlen, auch ein Minusmonat ist gültig', () => {
  const { top, ausreisser, text, ...k } = card('2026-01', { einnahmenCent: 0, ueberschussCent: -50000, bleibtCent: -50000 });
  const [c] = monthCards({ monatskarten: [k] });
  assert.deepEqual([c.top, c.ausreisser, c.text, c.ruecklageCent], [[], [], '', 0]);
});

test('Falsche Summen oder kaputte Werte fallen auf, die übrigen Karten bleiben', () => {
  for (const bad of [{ ueberschussCent: 1 }, { fixCent: 300.5 }, { monat: '2026-13' }, { bleibtCent: 60000 },
    { top: [{ kategorie: 'A' }] }, { ausreisser: 'x' }, { text: 5 }]) {
    assert.ok(cardError(card('2026-01', bad)), JSON.stringify(bad));
  }
  assert.ok(cardError(null));
  assert.equal(monthCards({ monatskarten: [null, card('2026-01'), card('2026-02', { fixCent: 1 })] }).length, 1);
});

test('Karten einsetzen: ersetzt denselben Monat, behält andere, wirft bei Fehlern', () => {
  const next = putCards([card('2026-01'), card('2026-02')], [card('2026-01', { text: 'neu' })]);
  assert.deepEqual(next.map((k) => [k.monat, k.text]), [['2026-01', 'neu'], ['2026-02', 'Testmonat.']]);
  assert.deepEqual(putCards(undefined, []), []);
  assert.throws(() => putCards([], [card('2026-01', { fixCent: 1 })]), /2026-01/);
});
