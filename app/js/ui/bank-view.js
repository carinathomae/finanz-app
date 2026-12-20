// Einträge für Anzeige und Summen: eigene Einträge plus Bankbuchungen aus bank.json.
import { store } from '../app-store.js';
import { mergeBank, BANK_KEY } from '../lib/bank.js';

export async function viewEntries() {
  const [entries, bank, korrekturen] = await Promise.all([
    store.allEntries(), store.getSetting(BANK_KEY, null), store.corrections(),
  ]);
  return mergeBank(entries, bank, korrekturen);
}
