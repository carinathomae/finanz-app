import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../app/js/lib/store.js';
import { createDropbox, AUTH_KEY } from '../app/js/lib/dropbox.js';
import { checkStatement, inboxPath, uploadStatement, uploadReminder } from '../app/js/lib/inbox.js';

const file = (name, text = 'a;b') => Object.assign(new Blob([text]), { name });

async function setup(fetch) {
  const store = createStore(memoryBackend());
  await store.setSetting(AUTH_KEY, { refreshToken: 'x', accessToken: 'y', ablauf: 1e15 });
  return createDropbox({ store, fetch });
}

test('Nur CSV und PDF bis 10 MB', () => {
  assert.equal(checkStatement({ name: 'umsatz.CSV', size: 10 }), null);
  assert.equal(checkStatement({ name: 'a.pdf', size: 10 * 1024 * 1024 }), null);
  assert.match(checkStatement({ name: 'bild.jpg', size: 10 }), /CSV/);
  assert.match(checkStatement({ name: 'csv', size: 10 }), /CSV/);
  assert.match(checkStatement({ name: 'a.csv', size: 0 }), /leer/);
  assert.match(checkStatement({ name: 'a.pdf', size: 10 * 1024 * 1024 + 1 }), /10 MB/);
});

test('Dateiname im Eingang', () => {
  assert.equal(inboxPath('umsatz 11.csv', '2026-12-20'), '/Eingang/2026-12-20_umsatz 11.csv');
  assert.equal(inboxPath('a/b:c?.pdf', '2026-12-20'), '/Eingang/2026-12-20_a_b_c_.pdf');
  assert.equal(inboxPath('.csv', '2026-12-20'), '/Eingang/2026-12-20_Auszug.csv');
  assert.ok(inboxPath(`${'x'.repeat(300)}.csv`, '2026-12-20').endsWith('x.csv'));
});

test('Hochladen: Umlaute im Namen, Inhalt unverändert, nichts wird überschrieben', async () => {
  let call;
  const dropbox = await setup(async (url, opts) => {
    call = { url, ...opts };
    return new Response('{"name":"2026-12-20_Umsätze (1).csv"}');
  });
  const name = await uploadStatement(file('Umsätze.csv', 'Müller;1,00'), { dropbox, today: '2026-12-20' });
  assert.equal(name, '2026-12-20_Umsätze (1).csv');
  const header = call.headers['Dropbox-API-Arg'];
  assert.match(header, /^[\x20-\x7e]+$/, 'Kopfzeile darf nur ASCII enthalten');
  const arg = JSON.parse(header);
  assert.deepEqual([arg.path, arg.mode, arg.autorename], ['/Eingang/2026-12-20_Umsätze.csv', 'add', true]);
  assert.equal(new TextDecoder().decode(call.body), 'Müller;1,00');
});

test('Falsche Datei wird gar nicht erst gesendet, offline gibt eine klare Meldung', async () => {
  let calls = 0;
  const dropbox = await setup(async () => { calls++; throw new TypeError('offline'); });
  await assert.rejects(uploadStatement(file('x.jpg'), { dropbox }), (e) => e.art === 'datei');
  assert.equal(calls, 0);
  await assert.rejects(uploadStatement(file('x.csv'), { dropbox }), (e) => e.art === 'offline');
});

test('Erinnerung ab dem 5., weg nach Upload in diesem Monat oder wenn bank.json den Vormonat abdeckt', () => {
  assert.equal(uploadReminder('2027-01-04'), null);
  assert.equal(uploadReminder('2027-01-05'), '2026-12');
  assert.equal(uploadReminder('2027-01-20', '2026-12-20'), '2026-12');
  assert.equal(uploadReminder('2027-01-20', '2027-01-06'), null);
  assert.equal(uploadReminder('2027-01-20', '2027-01-02'), null);
  assert.equal(uploadReminder('2027-02-05', '2027-01-06'), '2027-01');
  assert.equal(uploadReminder('2027-01-20', null, '2026-12-31'), null);
  assert.equal(uploadReminder('2027-01-20', null, '2026-12-18'), '2026-12');
  assert.equal(uploadReminder('2027-03-05', null, '2027-02-28'), null);
});
