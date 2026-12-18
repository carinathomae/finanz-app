import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayLabel, monthOf, shiftMonth, monthLabel, daysInMonth } from '../app/js/lib/dates.js';

test('shiftMonth über Jahresgrenzen', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(shiftMonth('2026-05', -5), '2025-12');
  assert.equal(shiftMonth('2026-05', 0), '2026-05');
});

test('monthLabel und daysInMonth', () => {
  assert.equal(monthLabel('2026-12'), 'Dezember 2026');
  assert.equal(monthLabel('2027-03'), 'März 2027');
  assert.equal(daysInMonth('2026-02'), 28);
  assert.equal(daysInMonth('2028-02'), 29);
  assert.equal(daysInMonth('2026-12'), 31);
});

test('addDays über Monats- und Jahresgrenze', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('dayLabel: Heute, Gestern, sonst Wochentag und Datum', () => {
  assert.equal(dayLabel('2026-12-18', '2026-12-18'), 'Heute');
  assert.equal(dayLabel('2026-12-17', '2026-12-18'), 'Gestern');
  assert.match(dayLabel('2026-12-15', '2026-12-18'), /^Di\.?, 15\. Dezember$/);
});

test('monthOf', () => {
  assert.equal(monthOf('2026-12-18'), '2026-12');
});
