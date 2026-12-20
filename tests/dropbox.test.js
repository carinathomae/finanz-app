import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../app/js/lib/store.js';
import { buildExport } from '../app/js/lib/aggregate.js';
import { createDropbox, createVerifier, challengeFor, AUTH_KEY } from '../app/js/lib/dropbox.js';

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const firstTokens = { access_token: 'zugang-1', refresh_token: 'dauer-1', expires_in: 14400 };

function setup(...answers) {
  const calls = [];
  const clock = { t: 1_000_000 };
  const store = createStore(memoryBackend());
  const make = () => createDropbox({
    store, appKey: 'testkey', now: () => clock.t,
    fetch: async (url, opts) => {
      calls.push({ url, opts, body: Object.fromEntries(opts.body ?? []) });
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return a;
    },
  });
  return { store, calls, clock, make, dbx: make() };
}
async function connected(...answers) {
  const s = setup(reply(firstTokens), ...answers);
  await s.dbx.begin();
  await s.dbx.finish('abc');
  return s;
}
const art = (a) => (err) => err.art === a;

test('PKCE: Beispielwert aus RFC 7636 und erlaubte Zeichen', async () => {
  assert.equal(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  assert.match(createVerifier(), /^[\w-]{43}$/);
  assert.notEqual(createVerifier(), createVerifier());
});

test('Anmeldung übersteht einen Neustart der App und tauscht den Code', async () => {
  const s = setup(reply(firstTokens));
  const url = new URL(await s.dbx.begin());
  assert.equal(url.searchParams.get('client_id'), 'testkey');
  assert.equal(url.searchParams.get('token_access_type'), 'offline');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  const again = s.make();
  assert.equal(await again.isPending(), true);
  assert.equal(await again.begin(), url.href);
  await again.finish(' ab c\n');
  const { body } = s.calls[0];
  assert.equal(body.code, 'abc');
  assert.equal(await challengeFor(body.code_verifier), url.searchParams.get('code_challenge'));
  assert.equal(await again.status(), 'verbunden');
  assert.equal(await again.isPending(), false);
  assert.equal(await again.accessToken(), 'zugang-1');
});

test('Falscher Code und offline: Anmeldung bleibt offen', async () => {
  const s = setup(reply({ error: 'invalid_grant' }, 400), new TypeError('offline'));
  await s.dbx.begin();
  await assert.rejects(s.dbx.finish('  '), art('code'));
  await assert.rejects(s.dbx.finish('x'), art('code'));
  await assert.rejects(s.dbx.finish('x'), art('offline'));
  assert.equal(await s.dbx.status(), 'getrennt');
  assert.equal(await s.dbx.isPending(), true);
});

test('Token wird nach 4 Stunden einmal erneuert, auch bei gleichzeitigen Anfragen', async () => {
  const s = await connected(reply({ access_token: 'zugang-2', expires_in: 14400 }));
  s.clock.t += 4 * 3600_000;
  assert.deepEqual(await Promise.all([s.dbx.accessToken(), s.dbx.accessToken()]), ['zugang-2', 'zugang-2']);
  assert.equal(s.calls.length, 2);
  assert.equal(s.calls[1].body.refresh_token, 'dauer-1');
  assert.equal(await s.make().accessToken(), 'zugang-2');
});

test('Widerrufener Zugang heißt „neu verbinden“', async () => {
  const s = await connected(reply({ error: 'invalid_grant' }, 400));
  await assert.rejects(s.dbx.accessToken({ force: true }), art('neu-verbinden'));
  assert.equal(await s.dbx.status(), 'abgelaufen');
  await assert.rejects(s.dbx.accessToken(), art('neu-verbinden'));
});

test('Offline oder Serverfehler beim Erneuern trennt die Verbindung nicht', async () => {
  const s = await connected(new TypeError('offline'), reply({}, 503));
  await assert.rejects(s.dbx.accessToken({ force: true }), art('offline'));
  await assert.rejects(s.dbx.accessToken({ force: true }), art('server'));
  assert.equal(await s.dbx.status(), 'verbunden');
});

test('Trennen widerruft und löscht, auch ohne Internet', async () => {
  const s = await connected(reply(null));
  assert.equal(await s.dbx.disconnect(), true);
  assert.equal(s.calls[1].opts.headers.Authorization, 'Bearer zugang-1');
  assert.equal(await s.store.getSetting(AUTH_KEY), undefined);
  const off = await connected(new TypeError('offline'));
  assert.equal(await off.dbx.disconnect(), false);
  assert.equal(await off.dbx.status(), 'getrennt');
});

test('Token stehen nie im Export', async () => {
  const s = await connected();
  assert.doesNotMatch(JSON.stringify(buildExport(await s.store.allEntries())), /zugang-1|dauer-1/);
});
