import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeMonth, firstMonth, buildExport } from '../app/js/lib/aggregate.js';

// Erfundene Testwerte
const e = (datum, kategorie, betragEurCent) => ({ datum, kategorie, betragEurCent });

const ENTRIES = [
  e('2026-11-30', 'ausgehen', 900),
  e('2026-12-01', 'lebensmittel', 1250),
  e('2026-12-17', 'ausgehen', 480),
  e('2026-12-18', 'lebensmittel', 2000),
  e('2026-12-18', 'mobilitaet', 300),
  e('2026-12-31', 'shopping', 1000),
  e('2027-01-01', 'shopping', 700),
];

test('Laufender Monat: Monat, heute und Tagesschnitt bis heute', () => {
  const s = summarizeMonth(ENTRIES, '2026-12', '2026-12-18');
  assert.equal(s.total, 1250 + 480 + 2000 + 300 + 1000);
  assert.equal(s.today, 2300);
  assert.equal(s.isCurrent, true);
  assert.equal(s.days, 18);
  assert.equal(s.average, Math.round(s.total / 18));
  assert.equal(s.count, 5);
});

test('Monatsgrenze 31.12. → 1.1. wird sauber getrennt', () => {
  assert.equal(summarizeMonth(ENTRIES, '2026-12', '2027-01-01').total, 5030);
  const jan = summarizeMonth(ENTRIES, '2027-01', '2027-01-01');
  assert.equal(jan.total, 700);
  assert.equal(jan.today, 700);
});

test('Vergangener Monat: kein „heute“, Schnitt über alle Tage', () => {
  const s = summarizeMonth(ENTRIES, '2026-11', '2026-12-18');
  assert.equal(s.isCurrent, false);
  assert.equal(s.today, null);
  assert.equal(s.days, 30);
  assert.equal(s.average, 30);
});

test('Kategorien: größte zuerst, Anteile ergeben 100 %', () => {
  const s = summarizeMonth(ENTRIES, '2026-12', '2026-12-18');
  assert.deepEqual(s.byCategory.map((c) => c.kategorie), ['lebensmittel', 'shopping', 'ausgehen', 'mobilitaet']);
  assert.equal(s.byCategory[0].cent, 3250);
  const sum = s.byCategory.reduce((a, c) => a + c.anteil, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('Leerer Monat', () => {
  const s = summarizeMonth(ENTRIES, '2026-06', '2026-12-18');
  assert.equal(s.total, 0);
  assert.equal(s.average, 0);
  assert.deepEqual(s.byCategory, []);
});

test('Zukünftiger Monat hat keinen Schnitt', () => {
  const s = summarizeMonth([], '2027-02', '2026-12-18');
  assert.equal(s.days, 0);
  assert.equal(s.average, 0);
});

test('firstMonth: frühester Monat mit Einträgen, sonst der aktuelle', () => {
  assert.equal(firstMonth(ENTRIES, '2026-12'), '2026-11');
  assert.equal(firstMonth([], '2026-12'), '2026-12');
});

test('Export enthält alle Einträge und Metadaten', () => {
  const data = buildExport(ENTRIES, new Date('2026-12-18T10:00:00Z'));
  assert.equal(data.app, 'finanzen');
  assert.equal(data.exportiert, '2026-12-18T10:00:00.000Z');
  assert.equal(data.anzahl, ENTRIES.length);
  assert.deepEqual(data.eintraege, ENTRIES);
});
