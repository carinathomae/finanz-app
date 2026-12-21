import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../app/js/lib/store.js';
import { createEntry } from '../app/js/lib/entry.js';
import { belegName, queueBeleg, pendingBeleg, uploadBelege, BELEG_DIR } from '../app/js/lib/beleg.js';

test('Dateiname nach Schema Datum_Anbieter_Was_Betrag', () => {
  assert.equal(belegName({ datum: '2026-12-21', notiz: 'Musikladen Mikrofon groß', betragEurCent: 11900 }),
    '2026-12-21_Musikladen_Mikrofon-gross_119,00.jpg');
  assert.equal(belegName({ datum: '2026-12-21', notiz: 'Café', betragEurCent: 405 }), '2026-12-21_Cafe_4,05.jpg');
  assert.equal(belegName({ datum: '2026-12-21', notiz: '', betragEurCent: 7 }, 'png'), '2026-12-21_Beleg_0,07.png');
  assert.equal(belegName({ datum: '2026-12-21', notiz: 'A/B: "x"?', betragEurCent: 100 }), '2026-12-21_A-B_x_1,00.jpg');
});

test('Ausgabe kennt den Namen ihres Belegs', () => {
  const e = createEntry({ betragCent: 500, kategorie: 'business', datum: '2026-12-21' });
  assert.throws(() => createEntry({ betragCent: 500, kategorie: 'business', beleg: 3 }), /Beleg/);
  assert.equal(e.beleg, undefined);
});

function fakeDropbox(names = {}) {
  const calls = [];
  return {
    calls,
    async uploadNew(path, bytes) {
      calls.push({ path, bytes });
      return names[path] ?? path.split('/').pop();
    },
  };
}

async function withQueued() {
  const store = createStore(memoryBackend());
  const entry = { ...createEntry({ betragCent: 1190, kategorie: 'business', datum: '2026-12-21', notiz: 'Laden Kabel' }) };
  entry.beleg = belegName(entry);
  await store.saveEntry(entry);
  await queueBeleg(store, entry, new Uint8Array([1, 2, 3]));
  return { store, entry };
}

test('Wartendes Foto wird hochgeladen und danach vergessen', async () => {
  const { store, entry } = await withQueued();
  assert.ok(await pendingBeleg(store, entry.id));
  const dropbox = fakeDropbox();
  assert.equal(await uploadBelege({ store, dropbox }), 1);
  assert.equal(dropbox.calls[0].path, `${BELEG_DIR}/2026-12-21_Laden_Kabel_11,90.jpg`);
  assert.deepEqual([...dropbox.calls[0].bytes], [1, 2, 3]);
  assert.equal(await pendingBeleg(store, entry.id), undefined);
  assert.equal(await uploadBelege({ store, dropbox }), 0);
});

test('Anderer Name von Dropbox landet in der Ausgabe', async () => {
  const { store, entry } = await withQueued();
  const dropbox = fakeDropbox({ [`${BELEG_DIR}/${entry.beleg}`]: '2026-12-21_Laden_Kabel_11,90 (1).jpg' });
  await uploadBelege({ store, dropbox });
  assert.equal((await store.getEntry(entry.id)).beleg, '2026-12-21_Laden_Kabel_11,90 (1).jpg');
});

test('Gelöschte Ausgabe: Foto wird nicht hochgeladen', async () => {
  const { store, entry } = await withQueued();
  await store.deleteEntry(entry.id);
  const dropbox = fakeDropbox();
  assert.equal(await uploadBelege({ store, dropbox }), 0);
  assert.equal(dropbox.calls.length, 0);
  assert.equal(await pendingBeleg(store, entry.id), undefined);
});

test('Ohne Internet bleibt das Foto in der Warteschlange', async () => {
  const { store, entry } = await withQueued();
  const dropbox = { uploadNew: async () => { throw Object.assign(new Error('offline'), { art: 'offline' }); } };
  await assert.rejects(uploadBelege({ store, dropbox }), /offline/);
  assert.ok(await pendingBeleg(store, entry.id));
});
