import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, CHART_ORDER, DEFAULT_VISIBLE, categoryById, migrateCategory,
} from '../app/js/lib/categories.js';

test('Zehn Kategorien, eindeutige IDs, Diagramm-Reihenfolge enthält alle', () => {
  const ids = CATEGORIES.map((c) => c.id);
  assert.equal(new Set(ids).size, 10);
  assert.deepEqual([...CHART_ORDER].sort(), [...ids].sort());
  for (const id of ['lebensmittel', 'alltag', 'ausgehen', 'fun', 'shopping', 'mobilitaet', 'unterkuenfte', 'business', 'gebuehren', 'sonstiges']) {
    assert.ok(ids.includes(id), id);
  }
});

test('Gestrichene Kategorien gibt es nicht mehr', () => {
  const ids = CATEGORIES.map((c) => c.id);
  for (const id of ['events', 'reise', 'geschenke', 'gesundheit']) assert.ok(!ids.includes(id), id);
});

test('Standard: alles sichtbar außer Sonstiges', () => {
  assert.equal(DEFAULT_VISIBLE.length, 9);
  assert.ok(!DEFAULT_VISIBLE.includes('sonstiges'));
});

test('Alte Kategorien ziehen um', () => {
  assert.equal(migrateCategory({ id: 'a', kategorie: 'events' }).kategorie, 'fun');
  assert.equal(migrateCategory({ id: 'a', kategorie: 'geschenke' }).kategorie, 'fun');
  assert.equal(migrateCategory({ id: 'a', kategorie: 'reise' }).kategorie, 'unterkuenfte');
  assert.equal(migrateCategory({ id: 'a', kategorie: 'gesundheit' }).kategorie, 'alltag');
  assert.equal(migrateCategory({ id: 'a', kategorie: 'lebensmittel' }), null);
  assert.equal(categoryById('events').id, 'fun');
  assert.equal(categoryById('unbekannt').id, 'sonstiges');
});
