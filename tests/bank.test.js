import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../app/js/lib/store.js';
import { createEntry } from '../app/js/lib/entry.js';
import { summarizeMonth } from '../app/js/lib/aggregate.js';
import { parseBank, mergeBank, syncBank, BANK_KEY } from '../app/js/lib/bank.js';

// Alles erfunden
const entry = (id, datum, betragCent, extra = {}) =>
  createEntry({ betragCent, datum, kategorie: 'lebensmittel', ...extra }, { id, now: new Date(2026, 10, 1) });
const booking = (id, datum, betragCent, extra = {}) =>
  ({ id, datum, betragCent, gegenpartei: 'Testladen', zweck: '', art: 'ausgabe', kategorie: 'shopping', ...extra });
const bank = (extra = {}) => ({
  schemaVersion: 1, stand: '2026-11-30', auszuege: [{ von: '2026-11-01', bis: '2026-11-30', quelle: 'test' }],
  buchungen: [], paare: [], fixkosten: [], ...extra,
});
const total = (list, month = '2026-11') => summarizeMonth(list, month, '2026-12-20').total;

test('Ohne bank.json bleibt alles, wie es ist', () => {
  const e = [entry('b', '2026-11-05', 200), entry('a', '2026-11-04', 100)];
  assert.deepEqual(mergeBank(e, null), e);
  assert.deepEqual(mergeBank(e, { schemaVersion: 1 }), e);
});

test('Abgeglichen: genau einmal, Betrag und Datum der Bank, eigene Kategorie und Notiz', () => {
  const e = entry('e1', '2026-11-05', 1200, { notiz: 'Markt' });
  const list = mergeBank([e], bank({
    buchungen: [booking('b1', '2026-11-07', 1234)], paare: [{ bankId: 'b1', eintragId: 'e1' }],
  }));
  assert.equal(list.length, 1);
  const [m] = list;
  assert.deepEqual([m.status, m.datum, m.betragCent, m.betragEurCent, m.kategorie, m.notiz],
    ['abgeglichen', '2026-11-07', 1234, 1234, 'lebensmittel', 'Markt']);
  assert.equal(m.original, e);
  assert.equal(e.betragCent, 1200);
});

test('Fremdwährung: Originalbetrag bleibt, Euro kommt von der Bank', () => {
  const e = entry('e1', '2026-11-05', 45000, { waehrung: 'THB', kurs: 0.027, kursVorlaeufig: true });
  const [m] = mergeBank([e], bank({ buchungen: [booking('b1', '2026-11-06', 1250)], paare: [{ bankId: 'b1', eintragId: 'e1' }] }));
  assert.deepEqual([m.betragCent, m.waehrung, m.betragEurCent, m.kursVorlaeufig], [45000, 'THB', 1250, false]);
});

test('Nur Ausgaben zählen, auch wenn ein Eintrag zu Fixkosten gehört', () => {
  const list = mergeBank([entry('e1', '2026-11-03', 2900)], bank({
    buchungen: [
      booking('b1', '2026-11-03', 2900, { art: 'fixkosten' }),
      booking('b2', '2026-11-04', 5000, { art: 'umbuchung' }),
      booking('b3', '2026-11-04', 9000, { art: 'einnahme' }),
      booking('b4', '2026-11-04', 700),
    ],
    paare: [{ bankId: 'b1', eintragId: 'e1' }],
  }));
  assert.deepEqual(list.map((e) => [e.id, e.status, e.notiz, e.kategorie]), [['bank:b4', 'auszug', 'Testladen', 'shopping']]);
  assert.equal(total(list), 700);
});

test('Gleicher Betrag zweimal am selben Tag: ein Paar, eine offene Buchung', () => {
  const list = mergeBank([entry('e1', '2026-11-05', 500)], bank({
    buchungen: [booking('b1', '2026-11-05', 500), booking('b2', '2026-11-05', 500)],
    paare: [{ bankId: 'b1', eintragId: 'e1' }, { bankId: 'b1', eintragId: 'e1' }],
  }));
  assert.deepEqual(list.map((e) => e.status).sort(), ['abgeglichen', 'auszug']);
  assert.equal(total(list), 1000);
});

test('Eintrag gelöscht: die Buchung erscheint aus dem Auszug', () => {
  const list = mergeBank([], bank({ buchungen: [booking('b1', '2026-11-05', 500, { kategorie: undefined })], paare: [{ bankId: 'b1', eintragId: 'weg' }] }));
  assert.deepEqual(list.map((e) => [e.status, e.kategorie]), [['auszug', 'sonstiges']]);
});

test('Monatswechsel: die Bankbuchung entscheidet über den Monat', () => {
  const list = mergeBank([entry('e1', '2026-11-30', 500)], bank({ buchungen: [booking('b1', '2026-12-01', 500)], paare: [{ bankId: 'b1', eintragId: 'e1' }] }));
  assert.equal(total(list, '2026-11'), 0);
  assert.equal(total(list, '2026-12'), 500);
});

test('„Nicht im Auszug“ nur im Zeitraum, mit Puffer am Ende', () => {
  const entries = [
    entry('mitte', '2026-11-10', 100),
    entry('bar', '2026-11-10', 100, { konto: 'bar' }),
    entry('rand', '2026-11-28', 100),
    entry('spaeter', '2026-12-10', 100),
    { ...entry('behalten', '2026-11-10', 100), geprueft: true },
  ];
  const missing = (b) => mergeBank(entries, b).filter((e) => e.status === 'fehlt').map((e) => e.id).sort();
  assert.deepEqual(missing(bank()), ['mitte']);
  const two = bank({ auszuege: [{ von: '2026-11-01', bis: '2026-11-30' }, { von: '2026-12-01', bis: '2026-12-12' }] });
  assert.deepEqual(missing(two), ['mitte', 'rand']);
});

test('„Nicht im Auszug“ erst, wenn die Auszüge aller Banken für den Tag da sind', () => {
  const entries = [entry('nov', '2026-11-10', 100), entry('dez', '2026-12-03', 100), entry('alt', '2026-12-03', 100, { konto: 'sparkasse' })];
  const missing = (auszuege) => mergeBank(entries, bank({ auszuege })).filter((e) => e.status === 'fehlt').map((e) => e.id).sort();
  const a = { konto: 'sparkasse', von: '2026-11-01', bis: '2026-12-31' };
  assert.deepEqual(missing([a]), ['alt', 'dez', 'nov']);
  // Zweite Bank seit Dezember dabei: November bleibt entschieden, Dezember erst mit beiden Auszügen
  assert.deepEqual(missing([a, { konto: 'revolut', von: '2026-12-01', bis: '2026-12-05' }]), ['nov']);
  assert.deepEqual(missing([a, { konto: 'revolut', von: '2026-12-01', bis: '2026-12-31' }]), ['alt', 'dez', 'nov']);
  assert.deepEqual(missing([{ konto: 'revolut', von: '2026-12-01', bis: '2026-12-31' }]), ['alt', 'dez']);
});

test('Revolut: abgleichen und Buchungen aus dem Auszug mit richtigem Konto', () => {
  const list = mergeBank([entry('r', '2026-11-10', 100, { konto: 'revolut' })], bank({
    buchungen: [booking('b1', '2026-11-10', 110, { konto: 'revolut' }), booking('b2', '2026-11-09', 300, { konto: 'revolut' })],
    paare: [{ bankId: 'b1', eintragId: 'r' }],
  }));
  assert.deepEqual(list.map((e) => [e.status, e.konto, e.betragEurCent]),
    [['abgeglichen', 'revolut', 110], ['auszug', 'revolut', 300]]);
});

test('Kaputte Dateien werden abgelehnt', () => {
  const bad = ['', '[]', '{"schemaVersion":2}', JSON.stringify(bank({ buchungen: {} })),
    JSON.stringify(bank({ buchungen: [booking('b', '2026-11-05', 1.5)] })),
    JSON.stringify(bank({ buchungen: [booking('b', '2026-11-05', 100, { art: 'x' })] })),
    JSON.stringify(bank({ buchungen: [booking('b', '2026-11-05', 100, { konto: 'x' })] }))];
  for (const text of bad) assert.throws(() => parseBank(text), (e) => e.art === 'bank', text);
  assert.equal(parseBank(JSON.stringify(bank())).stand, '2026-11-30');
});

test('Sync: neue Datei wird übernommen, fehlende und kaputte lassen den alten Stand', async () => {
  const store = createStore(memoryBackend());
  let rev = null;
  let text = '';
  let reads = 0;
  const run = () => syncBank({ store, dropbox: { fileRev: async () => rev, readRev: async () => { reads++; return text; } } });
  assert.equal(await run(), false);
  rev = 'r1';
  text = JSON.stringify(bank());
  assert.equal(await run(), true);
  assert.equal(await run(), false);
  assert.equal(reads, 1);
  rev = 'r2';
  text = '{';
  await assert.rejects(run(), (e) => e.art === 'bank');
  rev = null;
  assert.equal(await run(), false);
  assert.equal((await store.getSetting(BANK_KEY)).stand, '2026-11-30');
});

test('Korrektur ändert nur die Kategorie der Bankbuchung, nicht Betrag oder Summe', () => {
  const b = bank({ buchungen: [booking('b1', '2026-11-07', 1234), booking('b2', '2026-11-08', 500)] });
  const list = mergeBank([], b, { b1: { kategorie: 'fun', geaendert: 'x' }, weg: { kategorie: 'alltag', geaendert: 'x' } });
  assert.deepEqual(list.map((e) => [e.bankId, e.kategorie, e.betragEurCent]), [['b2', 'shopping', 500], ['b1', 'fun', 1234]]);
  assert.equal(total(list), total(mergeBank([], b)));
});
