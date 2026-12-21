import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueDate, quarterOf, previousQuarter, quarterLabel, ustvaReminder } from '../app/js/lib/ustva.js';

test('Quartale bestimmen', () => {
  assert.equal(quarterOf('2027-03-31'), '2027-Q1');
  assert.equal(quarterOf('2027-04-01'), '2027-Q2');
  assert.equal(quarterOf('2027-12-10'), '2027-Q4');
  assert.equal(previousQuarter('2028-Q1'), '2027-Q4');
  assert.equal(previousQuarter('2027-Q3'), '2027-Q2');
  assert.equal(quarterLabel('2027-Q1'), '1. Quartal 2027');
});

test('Frist am 10., Wochenende auf Montag', () => {
  assert.equal(dueDate('2027-Q1'), '2027-04-12'); // 10.4.2027 ist ein Samstag
  assert.equal(dueDate('2027-Q2'), '2027-07-12'); // Samstag
  assert.equal(dueDate('2027-Q3'), '2027-10-11'); // Sonntag
  assert.equal(dueDate('2027-Q4'), '2028-01-10'); // Montag
});

test('vor 2027 kein Hinweis', () => {
  assert.equal(ustvaReminder('2026-12-21'), null);
  assert.equal(ustvaReminder('2027-03-31'), null);
});

test('Hinweis ab dem 1. nach Quartalsende bis erledigt', () => {
  assert.deepEqual(ustvaReminder('2027-04-01'),
    { quartal: '2027-Q1', faellig: '2027-04-12', tage: 11, ueberfaellig: false });
  assert.equal(ustvaReminder('2027-04-13').ueberfaellig, true);
  assert.equal(ustvaReminder('2027-05-20', ['2027-Q1']), null);
  assert.equal(ustvaReminder('2027-06-30', ['2027-Q1']), null);
});

test('ältestes offenes Quartal zuerst', () => {
  assert.equal(ustvaReminder('2027-10-02').quartal, '2027-Q1');
  assert.equal(ustvaReminder('2027-10-02', ['2027-Q1', '2027-Q2']).quartal, '2027-Q3');
  assert.equal(ustvaReminder('2028-01-05', ['2027-Q1', '2027-Q2', '2027-Q3']).quartal, '2027-Q4');
});
