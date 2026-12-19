// Hell, Dunkel oder Automatisch (wie das iPhone).
// Die Wahl liegt im localStorage, damit index.html sie schon vor dem ersten Bild setzen kann.
const KEY = 'finanzen-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const BAR = { light: '#FBF7EE', dark: '#15121F' };

export const THEMES = [
  { id: 'auto', label: 'Auto', name: 'Automatisch wie das iPhone' },
  { id: 'light', label: 'Hell', name: 'Hell' },
  { id: 'dark', label: 'Dunkel', name: 'Dunkel' },
];

export function getTheme() {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : 'auto';
  } catch {
    return 'auto';
  }
}

function applyTheme() {
  const t = getTheme();
  const mode = t === 'dark' || (t === 'auto' && media.matches) ? 'dark' : 'light';
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[mode]);
}

export function setTheme(t) {
  try {
    if (t === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch { /* privater Modus: gilt dann nur bis zum Schließen */ }
  applyTheme();
}

/** Einmal beim Start: setzt die Farben und folgt im Auto-Modus dem iPhone. */
export function setupTheme() {
  applyTheme();
  media.addEventListener('change', applyTheme);
}
