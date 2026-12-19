// Kurse im Hintergrund aktuell halten: vorläufige Kurse nachziehen und den Kurs der
// Anzeigewährung auffrischen. Läuft beim Start und sobald das iPhone wieder online ist,
// höchstens ein Abruf pro Währung und Tag.
import { store } from '../app-store.js';
import { refreshPending, resolveRate } from '../lib/fx.js';
import { localDate } from '../lib/entry.js';

export const DISPLAY_KEY = 'anzeigeWaehrung';

let running = null;

/** Kurs der Anzeigewährung holen (z. B. nach dem Wechsel in den Einstellungen). */
export async function refreshDisplayRate() {
  const code = await store.getSetting(DISPLAY_KEY, 'EUR');
  if (code === 'EUR') return false;
  const today = localDate();
  const cache = await store.getSetting('kurse', {});
  if (cache[code]?.geholt === today) return false;
  try {
    const r = await resolveRate(code, today, { cache, today });
    if (r.vorlaeufig) {
      // Offline: nur den Notfall-Kurs merken, falls noch gar keiner da ist
      if (!cache[code]) await store.setSetting('kurse', { ...cache, [code]: { kurs: r.kurs, kursDatum: r.kursDatum } });
      return !cache[code];
    }
    await store.setSetting('kurse', { ...r.cache, [code]: { ...r.cache[code], geholt: today } });
    return true;
  } catch {
    return false;
  }
}

async function syncOnce() {
  let changed = false;
  if (navigator.onLine !== false) {
    const updated = await refreshPending(await store.allEntries());
    for (const e of updated) await store.saveEntry(e);
    changed = updated.length > 0;
  }
  changed = (await refreshDisplayRate()) || changed;
  if (changed) window.dispatchEvent(new CustomEvent('entries-changed'));
}

export function syncRates() {
  running ??= syncOnce().catch(() => {}).finally(() => { running = null; });
  return running;
}

export function setupFxSync() {
  syncRates();
  window.addEventListener('online', syncRates);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncRates(); });
}
