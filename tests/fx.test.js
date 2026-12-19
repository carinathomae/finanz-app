import { test } from 'node:test';
import assert from 'node:assert/strict';
import { API, API_EXTRA, CURRENCIES, fetchRate, resolveRate, refreshPending, toEurCents, fromEurCents } from '../app/js/lib/fx.js';
import { createEntry } from '../app/js/lib/entry.js';
import { formatCents } from '../app/js/lib/money.js';

// Erfundene Kurse und Beträge, keine echten Daten
const TODAY = '2026-12-19';

/** Nachgestellte API: merkt sich die Aufrufe, antwortet mit festen Kursen. */
function fakeApi(rates = { THB: 0.025, USD: 0.9 }, { date } = {}) {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    const u = new URL(url);
    const base = u.searchParams.get('base');
    if (!(base in rates)) return { ok: false, status: 404, json: async () => ({ message: 'not found' }) };
    const day = u.pathname.split('/').pop();
    return { ok: true, json: async () => ({ amount: 1, base, date: date ?? (day === 'latest' ? TODAY : day), rates: { EUR: rates[base] } }) };
  };
  return { fetchFn, calls };
}
const offline = async () => { throw new TypeError('Failed to fetch'); };

test('Währungsliste: Euro zuerst, jede Währung einmal', () => {
  assert.equal(CURRENCIES[0].code, 'EUR');
  const codes = CURRENCIES.map((c) => c.code);
  assert.equal(new Set(codes).size, codes.length);
  assert.ok(codes.includes('THB'));
});

test('Umrechnung: 450 THB zu 0,025 sind 11,25 €', () => {
  assert.equal(toEurCents(45000, 0.025), 1125);
  assert.equal(fromEurCents(1125, 0.025), 45000);
});

test('fetchRate fragt Tageskurs mit Währung und Datum, sonst nichts', async () => {
  const api = fakeApi();
  const r = await fetchRate('THB', '2026-12-10', { fetchFn: api.fetchFn, today: TODAY });
  assert.deepEqual(r, { kurs: 0.025, kursDatum: '2026-12-10' });
  assert.deepEqual(api.calls, [`${API}/2026-12-10?base=THB&symbols=EUR`]);
});

test('fetchRate: Tag in der Zukunft nimmt den neuesten Kurs', async () => {
  const api = fakeApi();
  const r = await fetchRate('USD', '2026-12-24', { fetchFn: api.fetchFn, today: TODAY });
  assert.match(api.calls[0], /\/latest\?/);
  assert.equal(r.kursDatum, TODAY);
});

test('fetchRate: Wochenende übernimmt das Datum der API (letzter Werktag)', async () => {
  const api = fakeApi({ THB: 0.025 }, { date: '2026-12-18' });
  const r = await fetchRate('THB', '2026-12-19', { fetchFn: api.fetchFn, today: TODAY });
  assert.equal(r.kursDatum, '2026-12-18');
});

test('fetchRate: Fehler bei unbekannter Währung oder kaputter Antwort', async () => {
  await assert.rejects(fetchRate('XXX', '2026-12-10', { fetchFn: fakeApi().fetchFn, today: TODAY }));
  const broken = async () => ({ ok: true, json: async () => ({ rates: {} }) });
  await assert.rejects(fetchRate('THB', '2026-12-10', { fetchFn: broken, today: TODAY }), /Kurs fehlt/);
});

test('resolveRate: Euro braucht keinen Abruf', async () => {
  const api = fakeApi();
  const r = await resolveRate('EUR', '2026-12-10', { fetchFn: api.fetchFn, today: TODAY });
  assert.equal(r.kurs, 1);
  assert.equal(r.vorlaeufig, false);
  assert.equal(api.calls.length, 0);
});

test('resolveRate: online gibt es den Tageskurs und er wird gemerkt', async () => {
  const r = await resolveRate('THB', '2026-12-10', { fetchFn: fakeApi().fetchFn, today: TODAY });
  assert.equal(r.vorlaeufig, false);
  assert.deepEqual(r.cache.THB, { kurs: 0.025, kursDatum: '2026-12-10' });
});

test('resolveRate: ein älterer Kurs überschreibt den gemerkten neueren nicht', async () => {
  const cache = { THB: { kurs: 0.03, kursDatum: '2026-12-15' } };
  const r = await resolveRate('THB', '2026-12-01', { cache, fetchFn: fakeApi().fetchFn, today: TODAY });
  assert.equal(r.kurs, 0.025);
  assert.deepEqual(r.cache.THB, cache.THB);
});

test('resolveRate offline: letzter bekannter Kurs, als vorläufig markiert', async () => {
  const cache = { THB: { kurs: 0.03, kursDatum: '2026-12-15' } };
  const r = await resolveRate('THB', TODAY, { cache, fetchFn: offline, today: TODAY });
  assert.deepEqual([r.kurs, r.vorlaeufig, r.kursDatum], [0.03, true, '2026-12-15']);
});

test('resolveRate offline ohne gemerkten Kurs: eingebauter Notfall-Kurs, vorläufig', async () => {
  const r = await resolveRate('USD', TODAY, { fetchFn: offline, today: TODAY });
  assert.equal(r.vorlaeufig, true);
  assert.ok(r.kurs > 0.5 && r.kurs < 1.5);
});

test('refreshPending zieht nur vorläufige Kurse nach, andere bleiben unverändert', async () => {
  const now = new Date(2026, 11, 19, 9);
  const mk = (id, waehrung, kurs, kursVorlaeufig, datum = '2026-12-10') =>
    ({ ...createEntry({ betragCent: 45000, waehrung, kurs, datum, kategorie: 'alltag', konto: 'bar' }, { now, id }), kursVorlaeufig });
  const entries = [
    mk('a', 'THB', 0.03, true),
    mk('b', 'THB', 0.03, true),       // gleicher Tag: nur ein Abruf
    mk('c', 'THB', 0.028, false),     // fester Kurs: bleibt
    mk('d', 'EUR', 1, false),
  ];
  const api = fakeApi();
  const updated = await refreshPending(entries, { fetchFn: api.fetchFn, today: TODAY, now });
  assert.deepEqual(updated.map((e) => e.id), ['a', 'b']);
  assert.equal(api.calls.length, 1);
  for (const e of updated) {
    assert.equal(e.kurs, 0.025);
    assert.equal(e.kursVorlaeufig, false);
    assert.equal(e.betragEurCent, 1125);
  }
});

test('refreshPending offline ändert nichts', async () => {
  const e = { ...createEntry({ betragCent: 1000, waehrung: 'USD', kurs: 0.9, kategorie: 'fun', konto: 'bar' }, { id: 'x' }), kursVorlaeufig: true };
  assert.deepEqual(await refreshPending([e], { fetchFn: offline, today: TODAY }), []);
});

test('Anzeige: Yen und Rupiah ohne Nachkommastellen, Baht mit', () => {
  assert.equal(formatCents(500000, 'IDR').replace(/\s/g, ' '), '5.000 IDR');
  assert.match(formatCents(45050, 'THB'), /^450,50\s/);
  assert.equal(formatCents(1234, 'EUR').replace(/\s/g, ' '), '12,34 €');
});

/** Nachgestellte zweite Quelle (currency-api): ein Tag fehlt noch, „latest“ gibt es immer. */
function fakeExtra(rates = { lkr: 0.003, vnd: 0.00004 }, { missing = [] } = {}) {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    const [, day, code] = /@([^/]+)\/v1\/currencies\/([a-z]+)\.json$/.exec(url);
    if (missing.includes(day) || !(code in rates)) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, json: async () => ({ date: day === 'latest' ? '2026-12-18' : day, [code]: { eur: rates[code], usd: 1 } }) };
  };
  return { fetchFn, calls };
}

test('Sri Lanka, Vietnam, Indonesien, China und Japan sind wählbar', () => {
  const codes = CURRENCIES.map((c) => c.code);
  for (const c of ['LKR', 'VND', 'IDR', 'CNY', 'JPY']) assert.ok(codes.includes(c), c);
});

test('LKR kommt aus der zweiten Quelle, mit Tag und nur der Währung', async () => {
  const api = fakeExtra();
  const r = await fetchRate('LKR', '2026-12-10', { fetchFn: api.fetchFn, today: TODAY });
  assert.deepEqual(r, { kurs: 0.003, kursDatum: '2026-12-10' });
  assert.deepEqual(api.calls, [`${API_EXTRA}@2026-12-10/v1/currencies/lkr.json`]);
});

test('VND: fehlt der heutige Kurs noch, gilt der neueste', async () => {
  const api = fakeExtra(undefined, { missing: [TODAY] });
  const r = await fetchRate('VND', TODAY, { fetchFn: api.fetchFn, today: TODAY });
  assert.equal(r.kurs, 0.00004);
  assert.equal(r.kursDatum, '2026-12-18');
  assert.match(api.calls[1], /@latest\//);
});

test('VND: ein alter fehlender Tag nimmt nicht still den heutigen Kurs', async () => {
  const api = fakeExtra(undefined, { missing: ['2026-11-01'] });
  await assert.rejects(fetchRate('VND', '2026-11-01', { fetchFn: api.fetchFn, today: TODAY }));
});

test('Dong ohne Nachkommastellen, Notfall-Kurs offline vorhanden', async () => {
  assert.equal(formatCents(15000000, 'VND').replace(/\s/g, ' '), '150.000 ₫');
  const r = await resolveRate('LKR', TODAY, { fetchFn: offline, today: TODAY });
  assert.equal(r.vorlaeufig, true);
  assert.ok(r.kurs > 0.001 && r.kurs < 0.01);
});
