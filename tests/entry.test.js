import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEntry, updateEntry, validateEntry, localDate, SCHEMA_VERSION } from '../app/js/lib/entry.js';

// Erfundene Testwerte
const now = new Date(2026, 11, 18, 14, 30); // 18.12.2026 lokal
const opts = { now, id: 'test-1' };

test('localDate: lokales Datum als JJJJ-MM-TT', () => {
  assert.equal(localDate(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(localDate(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
});

test('createEntry: Standardwerte', () => {
  const e = createEntry({ betragCent: 1250, kategorie: 'lebensmittel' }, opts);
  assert.equal(e.id, 'test-1');
  assert.equal(e.schemaVersion, SCHEMA_VERSION);
  assert.equal(e.datum, '2026-12-18');
  assert.equal(e.waehrung, 'EUR');
  assert.equal(e.kurs, 1);
  assert.equal(e.betragEurCent, 1250);
  assert.equal(e.konto, 'sparkasse');
  assert.equal(e.status, 'vorlaeufig');
  assert.equal(e.notiz, '');
  assert.equal(e.erstellt, now.toISOString());
});

test('createEntry: Revolut ist wie Sparkasse erst vorläufig', () => {
  const e = createEntry({ betragCent: 500, kategorie: 'sonstiges', konto: 'revolut' }, opts);
  assert.equal(e.status, 'vorlaeufig');
  assert.equal(updateEntry(e, { konto: 'bar' }, opts).status, 'endgueltig');
});

test('createEntry: Bar und PayPal sind sofort endgültig', () => {
  for (const konto of ['bar', 'paypal']) {
    const e = createEntry({ betragCent: 500, kategorie: 'sonstiges', konto }, opts);
    assert.equal(e.status, 'endgueltig', konto);
  }
});

test('createEntry: Fremdwährung rechnet in Euro-Cent um', () => {
  const e = createEntry({ betragCent: 45000, waehrung: 'THB', kurs: 0.02622, kategorie: 'reise' }, opts);
  assert.equal(e.betragEurCent, 1180);
});

test('createEntry: Notiz wird getrimmt', () => {
  const e = createEntry({ betragCent: 100, kategorie: 'sonstiges', notiz: '  Bäcker  ' }, opts);
  assert.equal(e.notiz, 'Bäcker');
});

test('createEntry: ungültige Einträge werfen verständliche Fehler', () => {
  assert.throws(() => createEntry({ betragCent: 0, kategorie: 'x' }, opts), /Betrag/);
  assert.throws(() => createEntry({ betragCent: 12.5, kategorie: 'x' }, opts), /Betrag/);
  assert.throws(() => createEntry({ betragCent: 100 }, opts), /Kategorie/);
  assert.throws(() => createEntry({ betragCent: 100, kategorie: 'x', konto: 'bank' }, opts), /Konto/);
  assert.throws(() => createEntry({ betragCent: 100, kategorie: 'x', datum: '18.12.2026' }, opts), /Datum/);
  assert.throws(() => createEntry({ betragCent: 100, kategorie: 'x', waehrung: 'euro' }, opts), /Währung/);
  assert.throws(() => createEntry({ betragCent: 100, kategorie: 'x', waehrung: 'THB', kurs: 0 }, opts), /Kurs/);
});

test('validateEntry: gültiger Eintrag hat keine Fehler', () => {
  const e = createEntry({ betragCent: 100, kategorie: 'x' }, opts);
  assert.deepEqual(validateEntry(e), []);
});

test('updateEntry: ändert Felder, behält ID und erstellt, setzt geaendert', () => {
  const e = createEntry({ betragCent: 100, kategorie: 'x' }, opts);
  const later = new Date(2026, 11, 19, 9, 0);
  const u = updateEntry(e, { betragCent: 300, konto: 'bar' }, { now: later });
  assert.equal(u.id, e.id);
  assert.equal(u.erstellt, e.erstellt);
  assert.equal(u.geaendert, later.toISOString());
  assert.equal(u.betragCent, 300);
  assert.equal(u.betragEurCent, 300);
  assert.equal(u.status, 'endgueltig');
  assert.equal(e.betragCent, 100, 'Original bleibt unverändert');
});

test('updateEntry: ID lässt sich nicht überschreiben', () => {
  const e = createEntry({ betragCent: 100, kategorie: 'x' }, opts);
  const u = updateEntry(e, { id: 'anders' }, { now });
  assert.equal(u.id, 'test-1');
});

test('Fremdwährung: Kurstag und „vorläufig“ werden gespeichert, Euro hat beides nie', () => {
  const thb = createEntry({ betragCent: 45000, waehrung: 'THB', kurs: 0.025, kursDatum: '2026-12-18', kursVorlaeufig: true, kategorie: 'alltag', konto: 'bar' }, opts);
  assert.equal(thb.betragEurCent, 1125);
  assert.equal(thb.kursDatum, '2026-12-18');
  assert.equal(thb.kursVorlaeufig, true);
  const eur = updateEntry(thb, { waehrung: 'EUR', kurs: 0.025 }, { now });
  assert.deepEqual([eur.kurs, eur.kursDatum, eur.kursVorlaeufig, eur.betragEurCent], [1, null, false, 45000]);
});
