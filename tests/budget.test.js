import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBudgets,
  level,
  dayBudget,
  monthBudget,
  categoryLimits,
  dayStrip,
  evaluateBudgets,
} from '../app/js/lib/budget.js';

// Erfundene Testwerte
const e = (datum, kategorie, betragEurCent) => ({ datum, kategorie, betragEurCent });

const ENTRIES = [
  e('2026-11-30', 'ausgehen', 9000),
  e('2026-12-01', 'lebensmittel', 3000),
  e('2026-12-01', 'ausgehen', 2500),
  e('2026-12-02', 'lebensmittel', 1000),
  e('2026-12-04', 'ausgehen', 4000),
  e('2026-12-04', 'fun', 500),
  e('2026-12-05', 'lebensmittel', 2000),
  e('2027-01-01', 'shopping', 1200),
];

const ALLE = {
  tag: { an: true, cent: 4000 },
  monat: { an: true, cent: 20000 },
  grenzen: { ausgehen: { an: true, cent: 8000 }, fun: { an: false, cent: 100 } },
};

test('normalizeBudgets: nichts eingestellt heißt alles aus', () => {
  assert.deepEqual(normalizeBudgets(undefined), { tag: null, monat: null, grenzen: {} });
  assert.deepEqual(normalizeBudgets({}), { tag: null, monat: null, grenzen: {} });
});

test('normalizeBudgets: ausgeschaltet oder 0 € zählt als aus, Wert bleibt aber gespeichert', () => {
  const b = normalizeBudgets({
    tag: { an: false, cent: 4000 },
    monat: { an: true, cent: 0 },
    grenzen: { ausgehen: { an: true, cent: 8000 }, fun: { an: false, cent: 100 }, alltag: { an: true, cent: -5 } },
  });
  assert.deepEqual(b, { tag: null, monat: null, grenzen: { ausgehen: 8000 } });
});

test('level: 80 % und 100 % Stufen ohne Rundungsfehler', () => {
  assert.equal(level(0, 10000), 0);
  assert.equal(level(7999, 10000), 0);
  assert.equal(level(8000, 10000), 80);
  assert.equal(level(9999, 10000), 80);
  assert.equal(level(10000, 10000), 100);
  assert.equal(level(15000, 10000), 100);
});

test('dayBudget: ohne Budget kein Restwert', () => {
  assert.equal(dayBudget(2340, null), null);
});

test('dayBudget: zählt runter, rot erst über dem Budget', () => {
  assert.deepEqual(dayBudget(2340, 4000), { budget: 4000, spent: 2340, rest: 1660, over: 0, status: 'gruen' });
  assert.equal(dayBudget(4000, 4000).status, 'gruen');
  assert.deepEqual(dayBudget(4820, 4000), { budget: 4000, spent: 4820, rest: 0, over: 820, status: 'rot' });
});

test('monthBudget: Rest, Anteil und Tempo im laufenden Monat', () => {
  const m = monthBudget(38720, 100000, '2026-12', '2026-12-12');
  assert.equal(m.rest, 61280);
  assert.equal(m.over, 0);
  assert.equal(m.tag, 12);
  assert.equal(m.tage, 31);
  assert.ok(Math.abs(m.anteil - 0.3872) < 1e-9);
  assert.equal(m.stufe, 0);
});

test('monthBudget: Warnstufen 80 % und 100 %', () => {
  assert.equal(monthBudget(80000, 100000, '2026-12', '2026-12-20').stufe, 80);
  const drueber = monthBudget(103000, 100000, '2026-12', '2026-12-28');
  assert.equal(drueber.stufe, 100);
  assert.equal(drueber.rest, 0);
  assert.equal(drueber.over, 3000);
});

test('monthBudget: Februar und vergangene Monate rechnen mit allen Tagen', () => {
  const feb = monthBudget(0, 50000, '2027-02', '2027-02-10');
  assert.equal(feb.tage, 28);
  assert.equal(feb.tag, 10);
  const nov = monthBudget(9000, 50000, '2026-11', '2026-12-18');
  assert.equal(nov.tag, 30);
  assert.equal(nov.tage, 30);
});

test('categoryLimits: nur Kategorien mit Grenze, höchster Anteil zuerst', () => {
  const byCategory = [
    { kategorie: 'lebensmittel', cent: 6000 },
    { kategorie: 'ausgehen', cent: 12400 },
  ];
  const limits = categoryLimits(byCategory, { ausgehen: 15000, fun: 5000 });
  assert.deepEqual(
    limits.map((l) => [l.kategorie, l.cent, l.grenze, l.stufe]),
    [
      ['ausgehen', 12400, 15000, 80],
      ['fun', 0, 5000, 0],
    ],
  );
  assert.deepEqual(categoryLimits(byCategory, {}), []);
});

test('dayStrip: ohne Tagesbudget keine Monatsleiste', () => {
  assert.equal(dayStrip(ENTRIES, '2026-12', '2026-12-05', null), null);
});

test('dayStrip: ein Punkt pro Tag, Tage drüber rot, kein Übertrag', () => {
  const strip = dayStrip(ENTRIES, '2026-12', '2026-12-05', 4000);
  assert.equal(strip.length, 31);
  assert.deepEqual(
    strip.slice(0, 6).map((d) => [d.tag, d.cent, d.status]),
    [
      [1, 5500, 'rot'],
      // 1.12. war 15 € drüber, der 2.12. startet trotzdem wieder bei vollen 40 €
      [2, 1000, 'gruen'],
      [3, 0, 'gruen'],
      [4, 4500, 'rot'],
      [5, 2000, 'heute'],
      [6, 0, 'zukunft'],
    ],
  );
  assert.equal(strip[4].isToday, true);
  assert.equal(strip.filter((d) => d.status === 'rot').length, 2);
});

test('dayStrip: heute schon drüber ist rot, vergangener Monat hat kein „heute“', () => {
  const heute = dayStrip(ENTRIES, '2026-12', '2026-12-04', 4000);
  assert.equal(heute[3].status, 'rot');
  assert.equal(heute[3].isToday, true);
  const nov = dayStrip(ENTRIES, '2026-11', '2026-12-05', 4000);
  assert.equal(nov.length, 30);
  assert.equal(nov[29].status, 'rot');
  assert.ok(nov.every((d) => d.status !== 'zukunft' && d.status !== 'heute'));
});

test('evaluateBudgets: ohne Budget nur Summen, keine Hinweise', () => {
  const r = evaluateBudgets(ENTRIES, '2026-12', '2026-12-05', {});
  assert.equal(r.summary.total, 13000);
  assert.equal(r.tag, null);
  assert.equal(r.monat, null);
  assert.equal(r.tage, null);
  assert.deepEqual(r.grenzen, []);
  assert.deepEqual(r.hinweise, []);
});

test('evaluateBudgets: Hinweise für Tag, Monat und Kategorie', () => {
  const r = evaluateBudgets(ENTRIES, '2026-12', '2026-12-04', ALLE);
  // heute (4.12.) 45 € bei 40 € Tagesbudget
  assert.equal(r.tag.status, 'rot');
  assert.equal(r.tag.over, 500);
  // Monat (alle Einträge im Dezember, wie die Monatssumme): 130 € von 200 € = 65 %, keine Warnung
  assert.equal(r.monat.spent, 13000);
  assert.equal(r.monat.stufe, 0);
  // Ausgehen 65 € von 80 € = 81 %
  assert.deepEqual(r.hinweise, [
    { art: 'tag', stufe: 100, over: 500 },
    { art: 'kategorie', kategorie: 'ausgehen', stufe: 80, cent: 6500, grenze: 8000 },
  ]);
});

test('evaluateBudgets: Monat am 1. wieder voll, kein Übertrag', () => {
  const r = evaluateBudgets(ENTRIES, '2027-01', '2027-01-01', ALLE);
  assert.equal(r.monat.spent, 1200);
  assert.equal(r.monat.rest, 18800);
  assert.equal(r.tag.rest, 2800);
});

test('evaluateBudgets: vergangener Monat hat kein Tagesbudget für heute, aber eine Leiste', () => {
  const r = evaluateBudgets(ENTRIES, '2026-11', '2026-12-05', ALLE);
  assert.equal(r.tag, null);
  assert.equal(r.tage.length, 30);
  assert.equal(r.monat.tag, 30);
  // Hinweis „Tag drüber“ nur für heute, nicht rückwirkend
  assert.ok(r.hinweise.every((h) => h.art !== 'tag'));
});
