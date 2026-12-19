import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlyCents, changeKey, readFixed, fixedOverview, confirmChange } from '../app/js/lib/fixed.js';
import { evaluateBudgets } from '../app/js/lib/budget.js';

// Erfundene Testwerte
const BANK = {
  stand: '2026-01-15',
  fixkosten: [
    { id: 'miete', name: 'Testmiete', betragCent: 40000, rhythmus: 'monatlich' },
    { id: 'jahresabo', name: 'Testabo jährlich', betragCent: 12000, rhythmus: 'jahr' },
    { id: 'handy', name: 'Testhandy', betragCent: 1500, rhythmus: 'monatlich',
      aenderung: { vonCent: 1200, seit: '2026-01-01' } },
    { id: 'quartal', name: 'Testbeitrag', betragCent: 3000, rhythmus: 'quartal' },
  ],
};

test('Monatsanteil je Rhythmus', () => {
  assert.equal(monthlyCents(12000, 'jahr'), 1000);
  assert.equal(monthlyCents(3000, 'quartal'), 1000);
  assert.equal(monthlyCents(6000, 'halbjahr'), 1000);
  assert.equal(monthlyCents(999, 'monatlich'), 999);
  assert.equal(monthlyCents(1000, 'jahr'), 83);
  assert.equal(monthlyCents(500, 'unbekannt'), 500);
});

test('Liste und Summe aus dem bank.json-Format', () => {
  const o = fixedOverview(BANK);
  assert.equal(o.stand, '2026-01-15');
  assert.deepEqual(o.posten.map((p) => p.id), ['miete', 'handy', 'jahresabo', 'quartal']);
  assert.equal(o.summeCent, 40000 + 1500 + 1000 + 1000);
  assert.equal(o.jahrCent, o.summeCent * 12);
  assert.equal(o.offen, 1);
});

test('ohne bank.json ist die Liste leer', () => {
  for (const bank of [null, undefined, {}, { fixkosten: 'kaputt' }]) {
    const o = fixedOverview(bank);
    assert.equal(o.posten.length, 0);
    assert.equal(o.summeCent, 0);
    assert.equal(o.stand, null);
  }
});

test('kaputte oder beendete Posten werden übersprungen', () => {
  const list = readFixed({ fixkosten: [
    { id: 'a', name: 'Ok', betragCent: 100 },
    { id: 'b', name: '', betragCent: 100 },
    { id: 'c', name: 'Komma', betragCent: 1.5 },
    { id: 'd', name: 'Minus', betragCent: -5 },
    { name: 'ohne id', betragCent: 100 },
    { id: 'e', name: 'Gekündigt', betragCent: 100, aktiv: false },
    null,
  ] });
  assert.deepEqual(list.map((p) => p.id), ['a']);
});

test('Badge „geändert“ verschwindet nach Bestätigen', () => {
  const handy = fixedOverview(BANK).posten.find((p) => p.id === 'handy');
  assert.equal(handy.aenderung.vonCent, 1200);
  assert.equal(handy.aenderung.offen, true);

  const bestaetigt = confirmChange([], handy.aenderung.key, BANK);
  const danach = fixedOverview(BANK, bestaetigt);
  assert.equal(danach.offen, 0);
  assert.equal(danach.posten.find((p) => p.id === 'handy').aenderung.offen, false);
});

test('erneute Änderung zeigt das Badge wieder', () => {
  const bestaetigt = confirmChange([], changeKey(BANK.fixkosten[2]), BANK);
  const neu = structuredClone(BANK);
  neu.fixkosten[2].betragCent = 1800;
  neu.fixkosten[2].aenderung = { vonCent: 1500, seit: '2026-03-01' };
  assert.equal(fixedOverview(neu, bestaetigt).offen, 1);
});

test('gleicher alter und neuer Betrag ist keine Änderung', () => {
  const o = fixedOverview({ fixkosten: [
    { id: 'x', name: 'Gleich', betragCent: 500, aenderung: { vonCent: 500, seit: '2026-01-01' } },
  ] });
  assert.equal(o.posten[0].aenderung, null);
  assert.equal(o.offen, 0);
});

test('Bestätigungen für verschwundene Posten fallen weg', () => {
  const alt = ['weg|2025-01-01|100', changeKey(BANK.fixkosten[2])];
  assert.deepEqual(confirmChange(alt, 'gibtsnicht', BANK), [changeKey(BANK.fixkosten[2])]);
});

test('Fixkosten zählen nicht in Budgets oder Kategorien', () => {
  // Fixkosten sind keine Einträge: das Budget sieht nur die variablen Ausgaben
  const entries = [{ datum: '2026-01-10', kategorie: 'lebensmittel', betragEurCent: 2000 }];
  const r = evaluateBudgets(entries, '2026-01', '2026-01-10', { monat: { an: true, cent: 50000 } });
  assert.equal(r.summary.total, 2000);
  assert.ok(r.summary.byCategory.every((c) => c.kategorie === 'lebensmittel'));
});
