import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pressKey, bufferToCents, centsToBuffer, displayBuffer } from '../app/js/lib/keypad.js';

const type = (keys, start = '') => keys.reduce(pressKey, start);

test('Ziffern tippen', () => {
  assert.equal(type(['1', '2']), '12');
  assert.equal(type(['0', '5']), '5', 'führende Null fällt weg');
  assert.equal(type(['0', '0']), '0');
});

test('Komma', () => {
  assert.equal(type([',']), '0,');
  assert.equal(type(['1', ',', '5']), '1,5');
  assert.equal(type(['1', ',', ',', '5']), '1,5', 'nur ein Komma');
  assert.equal(type(['1', ',', '5', '0', '9']), '1,50', 'höchstens zwei Nachkommastellen');
});

test('Löschen', () => {
  assert.equal(type(['1', '2', 'back']), '1');
  assert.equal(type(['1', ',', 'back']), '1');
  assert.equal(type(['back']), '');
});

test('höchstens 7 Stellen vor dem Komma', () => {
  assert.equal(type('123456789'.split('')), '1234567');
});

test('bufferToCents', () => {
  assert.equal(bufferToCents(''), 0);
  assert.equal(bufferToCents('0,'), 0);
  assert.equal(bufferToCents('12,5'), 1250);
  assert.equal(bufferToCents('1234567,99'), 123456799);
});

test('centsToBuffer für das Bearbeiten', () => {
  assert.equal(centsToBuffer(1250), '12,50');
  assert.equal(centsToBuffer(1200), '12');
  assert.equal(centsToBuffer(5), '0,05');
});

test('displayBuffer mit Tausenderpunkt', () => {
  assert.equal(displayBuffer(''), '0');
  assert.equal(displayBuffer('1234,5'), '1.234,5');
  assert.equal(displayBuffer('1234567'), '1.234.567');
});
