import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const APP = fileURLToPath(new URL('../app/', import.meta.url));
const code = readFileSync(join(APP, 'sw.js'), 'utf8');

// sw.js im Sandkasten laden: Listen und Ereignisse auslesen, ohne Browser
function loadWorker() {
  const listeners = {};
  const sandbox = { self: { addEventListener: (type, fn) => (listeners[type] = fn) } };
  vm.createContext(sandbox);
  vm.runInContext(`${code}\n;self.__test = { VERSION, CACHE, PRECACHE };`, sandbox);
  const { VERSION, CACHE, PRECACHE } = sandbox.self.__test;
  // Arrays aus dem Sandkasten in normale Arrays kopieren, sonst schlägt deepEqual fehl
  return { VERSION, CACHE, PRECACHE: [...PRECACHE], listeners };
}

function appFiles(dir = APP) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? appFiles(join(dir, d.name)) : [relative(APP, join(dir, d.name)).split(sep).join('/')],
  );
}

test('Offline-Liste enthält jede Datei der App (außer sw.js selbst)', () => {
  const { PRECACHE } = loadWorker();
  const missing = appFiles().filter((f) => f !== 'sw.js' && !PRECACHE.includes(f));
  assert.deepEqual(missing, [], `Fehlt in PRECACHE in app/sw.js: ${missing.join(', ')}`);
});

test('Offline-Liste nennt keine Dateien, die es nicht gibt', () => {
  const { PRECACHE } = loadWorker();
  const files = new Set(appFiles());
  const extra = PRECACHE.filter((f) => f !== './' && !files.has(f));
  assert.deepEqual(extra, []);
  assert.equal(new Set(PRECACHE).size, PRECACHE.length, 'Doppelte Einträge');
});

test('Cache-Name hängt an der Version, die beim Veröffentlichen gesetzt wird', () => {
  const { VERSION, CACHE } = loadWorker();
  assert.equal(VERSION, '__VERSION__');
  assert.equal(CACHE, 'finanzen-__VERSION__');
  // Der Platzhalter muss genau einmal vorkommen, sonst ersetzt der Workflow zu viel oder nichts
  assert.equal(code.split('__VERSION__').length - 1, 1);
});

test('Worker reagiert auf Installieren, Aktivieren, Abrufen und die Update-Nachricht', () => {
  const { listeners } = loadWorker();
  for (const type of ['install', 'activate', 'fetch', 'message']) assert.equal(typeof listeners[type], 'function', type);
});

test('Workflow setzt die Version vor dem Hochladen', () => {
  const yml = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const replace = yml.indexOf('__VERSION__');
  assert.ok(replace > 0, 'Workflow ersetzt __VERSION__ nicht');
  assert.ok(replace < yml.indexOf('upload-pages-artifact'), 'Version muss vor dem Hochladen gesetzt werden');
});
