import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, buildMemory, suggestCategory } from '../app/js/lib/suggest.js';

// Erfundene Testwerte
const entry = (notiz, kategorie, geaendert) => ({ notiz, kategorie, geaendert });

test('normalize: klein, Umlaute, Satzzeichen', () => {
  assert.equal(normalize('  Bäckerei Müller!! '), 'baeckerei mueller');
  assert.equal(normalize('dm-Markt'), 'dm markt');
  assert.equal(normalize('Späti'), 'spaeti');
  assert.equal(normalize('Straße'), 'strasse');
});

test('Stichworte: typische Händler', () => {
  assert.equal(suggestCategory('Rewe', new Map())?.kategorie, 'lebensmittel');
  assert.equal(suggestCategory('REWE City', new Map())?.kategorie, 'lebensmittel');
  assert.equal(suggestCategory('dm', new Map())?.kategorie, 'alltag');
  assert.equal(suggestCategory('Besen', new Map())?.kategorie, 'alltag');
  assert.equal(suggestCategory('Flixbus Berlin', new Map())?.kategorie, 'mobilitaet');
  assert.equal(suggestCategory('Lime', new Map())?.kategorie, 'mobilitaet');
  assert.equal(suggestCategory('Ryanair', new Map())?.kategorie, 'mobilitaet');
  assert.equal(suggestCategory('Kaffee', new Map())?.kategorie, 'ausgehen');
  assert.equal(suggestCategory('Cocktails', new Map())?.kategorie, 'ausgehen');
  assert.equal(suggestCategory('Restaurant Lisboa', new Map())?.kategorie, 'ausgehen');
  assert.equal(suggestCategory('Uber Eats', new Map())?.kategorie, 'ausgehen');
  assert.equal(suggestCategory('Apotheke', new Map())?.kategorie, 'alltag');
  assert.equal(suggestCategory('Airbnb Lissabon', new Map())?.kategorie, 'unterkuenfte');
  assert.equal(suggestCategory('Eventim', new Map())?.kategorie, 'fun');
  assert.equal(suggestCategory('Kino', new Map())?.kategorie, 'fun');
  assert.equal(suggestCategory('Geburtstagsgeschenk', new Map())?.kategorie, 'fun');
  assert.equal(suggestCategory('Zalando', new Map())?.kategorie, 'shopping');
  assert.equal(suggestCategory('Mediamarkt', new Map())?.kategorie, 'business');
  assert.equal(suggestCategory('Mikrofon', new Map())?.kategorie, 'business');
});

test('Gelerntes mit alter Kategorie zählt unter der neuen', () => {
  const memory = buildMemory([entry('Konzerthaus', 'events', '2026-12-01T10:00:00Z')]);
  assert.equal(suggestCategory('Konzerthaus', memory)?.kategorie, 'fun');
});

test('Stichworte: Wortanfang zählt, Wortmitte nicht', () => {
  assert.equal(suggestCategory('Bäckerei', new Map())?.kategorie, 'lebensmittel');
  assert.equal(suggestCategory('Admin', new Map()), null, '„dm“ steckt in „Admin“, darf aber nicht greifen');
  assert.equal(suggestCategory('Buchung Ferienwohnung', new Map())?.kategorie, 'unterkuenfte');
  assert.notEqual(suggestCategory('Messer', new Map())?.kategorie, 'fun');
});

test('Unbekannt oder leer ergibt keinen Vorschlag', () => {
  assert.equal(suggestCategory('', new Map()), null);
  assert.equal(suggestCategory('xyz', new Map()), null);
  assert.equal(suggestCategory(undefined, new Map()), null);
});

test('Gelerntes schlägt Stichworte', () => {
  const memory = buildMemory([entry('Rewe', 'ausgehen', '2026-12-01T10:00:00Z')]);
  const s = suggestCategory('rewe', memory);
  assert.equal(s.kategorie, 'ausgehen');
  assert.equal(s.quelle, 'gelernt');
});

test('Die jüngste Korrektur gewinnt', () => {
  const memory = buildMemory([
    entry('Späti', 'lebensmittel', '2026-12-01T10:00:00Z'),
    entry('Späti', 'ausgehen', '2026-12-10T10:00:00Z'),
    entry('Späti', 'lebensmittel', '2026-12-05T10:00:00Z'),
  ]);
  assert.equal(suggestCategory('Späti', memory).kategorie, 'ausgehen');
});

test('Gelerntes greift auch beim ersten Wort', () => {
  const memory = buildMemory([entry('Späti Ecke', 'ausgehen', '2026-12-10T10:00:00Z')]);
  assert.equal(suggestCategory('Späti', memory)?.kategorie, 'ausgehen');
  assert.equal(suggestCategory('Späti am Kanal', memory)?.kategorie, 'ausgehen');
});

test('Einträge ohne Notiz werden ignoriert', () => {
  const memory = buildMemory([entry('', 'shopping', '2026-12-10T10:00:00Z')]);
  assert.equal(memory.size, 0);
});

test('Stichwort-Treffer meldet die Quelle', () => {
  assert.equal(suggestCategory('Rewe', new Map()).quelle, 'stichwort');
});
