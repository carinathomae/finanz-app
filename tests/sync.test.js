import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../app/js/lib/store.js';
import { createEntry, updateEntry } from '../app/js/lib/entry.js';
import { createDropbox, AUTH_KEY } from '../app/js/lib/dropbox.js';
import { syncOnce, syncText, parseAppFile, SYNC_KEY } from '../app/js/lib/sync.js';

// Erfundene Werte. Die nachgestellte Dropbox kennt nur app.json, Revisionen und Konflikte.
function fakeDropbox() {
  const box = { text: null, rev: null, n: 0, log: [], offline: false, beforeUpload: null, old: new Map() };
  box.write = (text) => { box.text = text; box.rev = `r${++box.n}`; box.old.set(box.rev, text); };
  box.doc = () => JSON.parse(box.text);
  box.fetch = async (url, { headers, body }) => {
    if (box.offline) throw new TypeError('offline');
    const name = url.split('/').pop();
    box.log.push(name);
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (name === 'get_metadata') return box.rev ? json({ rev: box.rev }) : json({ error_summary: 'path/not_found/..' }, 409);
    const arg = JSON.parse(headers['Dropbox-API-Arg']);
    if (name === 'download') return new Response(box.old.get(arg.path.slice(4)));
    box.beforeUpload?.();
    box.beforeUpload = null;
    const ok = arg.mode === 'add' ? !box.rev : arg.mode.update === box.rev;
    if (!ok) return json({ error_summary: 'path/conflict/file/..' }, 409);
    box.write(body);
    return json({ rev: box.rev });
  };
  return box;
}

const at = (min) => new Date(Date.UTC(2026, 11, 20, 10, min));
async function device(box) {
  const clock = { min: 0 };
  const store = createStore(memoryBackend(), { now: () => at(clock.min) });
  await store.setSetting(AUTH_KEY, { refreshToken: 'x', accessToken: 'y', ablauf: 1e15 });
  const dropbox = createDropbox({ store, fetch: box.fetch });
  return { store, clock, dropbox, sync: () => syncOnce({ store, dropbox, now: () => at(clock.min) }) };
}
const entry = (id, min, betragCent = 100) =>
  createEntry({ betragCent, kategorie: 'sonstiges', datum: '2026-12-20' }, { id, now: at(min) });
const ids = async (d) => (await d.store.allEntries()).map((e) => e.id).sort();

test('Erster Sync legt app.json an, ohne Änderung wird nichts mehr hochgeladen', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  await a.store.saveEntry(entry('e1', 1));
  await a.store.setSetting('budgets', { tag: { an: true, cent: 1000 } });
  await a.store.setSetting('kurse', { THB: 1 });
  await a.sync();
  const doc = box.doc();
  assert.equal(doc.schemaVersion, 1);
  assert.equal(doc.eintraege.length, 1);
  assert.deepEqual(Object.keys(doc.einstellungen), ['budgets']);
  assert.doesNotMatch(box.text, /refreshToken|accessToken/);
  await a.sync();
  assert.equal(box.log.filter((n) => n === 'upload').length, 1);
});

test('Leeres iPhone holt alle Einträge und Einstellungen zurück', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  for (const i of [1, 2, 3]) await a.store.saveEntry(entry(`e${i}`, i));
  await a.store.setSetting('budgets', { monat: { an: true, cent: 5000 } });
  await a.sync();
  const b = await device(box);
  assert.deepEqual(await b.sync(), { geaendert: true });
  assert.deepEqual(await b.store.allEntries(), await a.store.allEntries());
  assert.deepEqual(await b.store.getSetting('budgets'), { monat: { an: true, cent: 5000 } });
  assert.equal(box.n, 1, 'Wiederherstellen schreibt nichts');
});

test('Zwei Geräte: Neueres gewinnt, Gelöschtes bleibt gelöscht, nichts geht verloren', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  const b = await device(box);
  const e1 = entry('e1', 1);
  await a.store.saveEntry(e1);
  await a.store.saveEntry(entry('e2', 1));
  await a.sync();
  await b.sync();

  await a.store.saveEntry(updateEntry(e1, { betragCent: 200 }, { now: at(5) }));
  await a.store.saveEntry(entry('neu-a', 5));
  await b.store.saveEntry(updateEntry(e1, { betragCent: 300 }, { now: at(6) }));
  await b.store.saveEntry(entry('neu-b', 6));
  b.clock.min = 7;
  await b.store.deleteEntry('e2');
  await a.sync();
  await b.sync();
  await a.sync();
  await b.sync();

  assert.deepEqual(await ids(a), ['e1', 'neu-a', 'neu-b']);
  assert.deepEqual(await ids(b), ['e1', 'neu-a', 'neu-b']);
  assert.equal((await a.store.getEntry('e1')).betragCent, 300);
  const marker = box.doc().eintraege.find((e) => e.id === 'e2');
  assert.deepEqual(marker, { id: 'e2', geloescht: true, geaendert: at(7).toISOString() });
});

test('Datei ändert sich genau beim Hochladen: erst zusammenführen, dann schreiben', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  await a.store.saveEntry(entry('e1', 1));
  await a.sync();
  await a.store.saveEntry(entry('e2', 2));
  box.beforeUpload = () => {
    const doc = box.doc();
    doc.eintraege.push(entry('fremd', 2));
    box.write(JSON.stringify(doc));
  };
  await a.sync();
  assert.deepEqual(box.doc().eintraege.map((e) => e.id), ['e1', 'e2', 'fremd']);
  assert.deepEqual(await ids(a), ['e1', 'e2', 'fremd']);
});

test('Flugmodus: Einträge sammeln sich und werden später hochgeladen', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  box.offline = true;
  await a.store.saveEntry(entry('e1', 1));
  await assert.rejects(a.sync(), (e) => e.art === 'offline');
  await a.store.saveEntry(entry('e2', 2));
  box.offline = false;
  await a.sync();
  assert.equal(box.doc().eintraege.length, 2);
});

test('Datei in der Dropbox gelöscht: wird neu angelegt, hier geht nichts verloren', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  await a.store.saveEntry(entry('e1', 1));
  await a.sync();
  box.rev = null;
  await a.sync();
  assert.equal(box.doc().eintraege.length, 1);
});

test('Unlesbare oder neuere Datei wird nie überschrieben', async () => {
  const bad = { ...entry('x', 1), betragCent: -1 };
  for (const [text, art] of [
    ['{kaputt', 'kaputt'], ['null', 'kaputt'], ['{"schemaVersion":2}', 'version'],
    [JSON.stringify({ schemaVersion: 1, eintraege: [bad] }), 'kaputt'],
  ]) {
    const box = fakeDropbox();
    box.write(text);
    const a = await device(box);
    await a.store.saveEntry(entry('e1', 1));
    await assert.rejects(a.sync(), (e) => e.art === art, text);
    assert.equal(box.text, text);
    assert.deepEqual(await ids(a), ['e1']);
  }
  assert.throws(() => parseAppFile(''), (e) => e.art === 'kaputt');
});

test('Einstellungen: die neuere gewinnt', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  const b = await device(box);
  a.clock.min = 1;
  await a.store.setSetting('anzeigeWaehrung', 'THB');
  b.clock.min = 2;
  await b.store.setSetting('anzeigeWaehrung', 'USD');
  await a.sync();
  await b.sync();
  await a.sync();
  assert.equal(await a.store.getSetting('anzeigeWaehrung'), 'USD');
});

test('Eigene Änderung meldet sich, Zusammenführen und interne Werte nicht', async () => {
  let n = 0;
  const store = createStore(memoryBackend(), { onChange: () => n++ });
  await store.saveEntry(entry('e1', 1));
  await store.setSetting('budgets', {});
  await store.deleteEntry('e1');
  assert.equal(n, 3);
  await store.setSetting(SYNC_KEY, {});
  await store.mergeEntry(entry('e2', 1));
  assert.equal(n, 3);
});

test('401 erneuert den Zugang einmal, fehlendes Recht wird benannt', async () => {
  const store = createStore(memoryBackend());
  await store.setSetting(AUTH_KEY, { refreshToken: 'x', accessToken: 'alt', ablauf: 1e15 });
  const dropbox = createDropbox({
    store,
    fetch: async (url, { headers }) => {
      if (url.includes('oauth2')) return new Response('{"access_token":"neu","expires_in":14400}');
      return headers.Authorization === 'Bearer neu'
        ? new Response('{"rev":"r1"}')
        : new Response('{"error_summary":"expired_access_token/"}', { status: 401 });
    },
  });
  assert.equal(await dropbox.fileRev('/app.json'), 'r1');
  const noScope = createDropbox({ store, fetch: async () => new Response('{"error_summary":"missing_scope/"}', { status: 401 }) });
  await assert.rejects(noScope.fileRev('/app.json'), (e) => e.art === 'rechte');
});

test('Statustext', () => {
  const now = new Date(2026, 11, 20, 15, 0);
  assert.equal(syncText({ phase: 'bereit' }, now), 'noch nie');
  assert.equal(syncText({ phase: 'offline' }, now), 'wartet auf Internet');
  assert.equal(syncText({ phase: 'bereit', zuletzt: new Date(2026, 11, 20, 14, 5).toISOString() }, now), 'heute, 14:05');
  assert.equal(syncText({ phase: 'bereit', zuletzt: new Date(2026, 11, 19, 9, 5).toISOString() }, now), '19.12.2026, 09:05');
});

test('Korrekturen: stehen in app.json, die neuere gewinnt, unbekannte Kategorien werden abgelehnt', async () => {
  const box = fakeDropbox();
  const a = await device(box);
  const b = await device(box);
  a.clock.min = 1;
  await a.store.setCorrection('b1', 'fun');
  await a.store.setCorrection('b2', 'alltag');
  await a.sync();
  assert.deepEqual(box.doc().korrekturen.b1, { kategorie: 'fun', geaendert: at(1).toISOString() });
  assert.equal((await b.sync()).geaendert, true);
  b.clock.min = 2;
  await b.store.setCorrection('b1', 'ausgehen');
  await b.sync();
  a.clock.min = 3;
  await a.sync();
  assert.equal((await a.store.corrections()).b1.kategorie, 'ausgehen');
  assert.equal((await a.store.corrections()).b2.kategorie, 'alltag');
  assert.equal((await a.sync()).geaendert, false);
  await assert.rejects(a.store.setCorrection('b1', 'quatsch'), /gibt es nicht/);
});

test('Alte app.json ohne Korrekturen geht weiter, kaputte Korrekturen brechen ab', () => {
  const doc = { schemaVersion: 1, eintraege: [], einstellungen: {} };
  assert.deepEqual(parseAppFile(JSON.stringify(doc)).korrekturen, {});
  assert.throws(() => parseAppFile(JSON.stringify({ ...doc, korrekturen: { b1: 'fun' } })), /nicht lesbar/);
});
