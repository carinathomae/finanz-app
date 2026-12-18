// Eigenes Hintergrundbild: wird verkleinert und nur auf dem Gerät gespeichert (IndexedDB).
// Ohne eigenes Bild zeigt die App das Palmen-Foto aus app/img/.
import { store } from '../app-store.js';

const FILE_KEY = 'hintergrund';
const OLD_LOCALSTORAGE_KEY = 'finanzen.hintergrund';
const MAX_SIDE = 1600;

let custom = false;
let objectUrl = null;

/** Ist gerade ein eigenes Bild gesetzt? (Stand nach applyBackground) */
export function hasCustomBackground() {
  return custom;
}

function show(blob) {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = blob ? URL.createObjectURL(blob) : null;
  custom = Boolean(blob);
  document.getElementById('backdrop').style.backgroundImage = objectUrl ? `url("${objectUrl}")` : '';
}

// Einmaliger Umzug aus dem alten localStorage-Speicher
async function migrateFromLocalStorage() {
  const dataUrl = localStorage.getItem(OLD_LOCALSTORAGE_KEY);
  if (!dataUrl) return;
  const blob = await (await fetch(dataUrl)).blob();
  await store.setFile(FILE_KEY, blob);
  localStorage.removeItem(OLD_LOCALSTORAGE_KEY);
}

export async function applyBackground() {
  try {
    await migrateFromLocalStorage();
    show(await store.getFile(FILE_KEY));
  } catch {
    show(null);
  }
}

function toJpeg(canvas) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht verarbeitet werden.'))), 'image/jpeg', 0.82));
}

export async function setBackgroundFromFile(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Bitte ein Foto auswählen.');

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const blob = await toJpeg(canvas);
  await store.setFile(FILE_KEY, blob);
  show(blob);
}

export async function resetBackground() {
  await store.deleteFile(FILE_KEY);
  show(null);
}
