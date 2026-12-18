import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../app/js/lib/store.js';
import { createEntry } from '../app/js/lib/entry.js';

// Erfundene Testwerte
let n = 0;
const make = (datum, betragCent = 100, extra = {}) =>
  createEntry({ betragCent, kategorie: 'sonstiges', datum, ...extra },
    { id: `e${++n}`, now: new Date(2026, 11, 18, 10, n) });

test('Eintrag speichern, laden, löschen', async () => {
  const store = createStore(memoryBackend());
  const e = make('2026-12-18');
  await store.saveEntry(e);
  assert.deepEqual(await store.getEntry(e.id), e);
  await store.deleteEntry(e.id);
  assert.equal(await store.getEntry(e.id), undefined);
});

test('Gespeicherte Kopie ist unabhängig vom Objekt', async () => {
  const store = createStore(memoryBackend());
  const e = make('2026-12-18');
  await store.saveEntry(e);
  e.betragCent = 999;
  assert.equal((await store.getEntry(e.id)).betragCent, 100);
});

test('Ungültiger Eintrag wird nicht gespeichert', async () => {
  const store = createStore(memoryBackend());
  const e = { ...make('2026-12-18'), betragCent: -5 };
  await assert.rejects(store.saveEntry(e), /Betrag/);
  assert.deepEqual(await store.allEntries(), []);
});

test('Einträge nach Monat, neueste oben, Monatswechsel sauber getrennt', async () => {
  const store = createStore(memoryBackend());
  const a = make('2026-12-01');
  const b = make('2026-12-31');
  const c = make('2027-01-01');
  const d = make('2026-12-31'); // gleicher Tag wie b, später erstellt
  for (const e of [a, b, c, d]) await store.saveEntry(e);

  const dez = await store.entriesForMonth('2026-12');
  assert.deepEqual(dez.map((e) => e.id), [d.id, b.id, a.id]);
  const jan = await store.entriesForMonth('2027-01');
  assert.deepEqual(jan.map((e) => e.id), [c.id]);
  assert.deepEqual(await store.entriesForMonth('2026-11'), []);
});

test('entriesForMonth prüft das Format', async () => {
  const store = createStore(memoryBackend());
  await assert.rejects(store.entriesForMonth('12/2026'), /Monat/);
});

test('Einstellungen mit Standardwert', async () => {
  const store = createStore(memoryBackend());
  assert.equal(await store.getSetting('tagesbudget', null), null);
  await store.setSetting('tagesbudget', 4000);
  assert.equal(await store.getSetting('tagesbudget', null), 4000);
  await store.setSetting('aus', false);
  assert.equal(await store.getSetting('aus', true), false);
});

test('Dateien speichern und löschen', async () => {
  const store = createStore(memoryBackend());
  const blob = new Blob(['bild'], { type: 'image/jpeg' });
  await store.setFile('hintergrund', blob);
  const got = await store.getFile('hintergrund');
  assert.equal(await got.text(), 'bild');
  await store.deleteFile('hintergrund');
  assert.equal(await store.getFile('hintergrund'), undefined);
});
