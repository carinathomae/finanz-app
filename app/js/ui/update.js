// Offline-Betrieb und Update-Hinweis.
// Am lokalen PC (localhost) bleibt der Service Worker aus, damit Änderungen sofort sichtbar sind.
// Zum Testen dort ?sw=1 an die Adresse hängen.

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

export function setupUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const params = new URLSearchParams(location.search);
  if (LOCAL.includes(location.hostname) && !params.has('sw')) return;

  let accepted = false;
  // Neu laden nur, wenn Carina das Update angetippt hat (nicht beim allerersten Einrichten)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (accepted) location.reload();
  });

  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (worker) =>
      showBanner(() => {
        accepted = true;
        worker.postMessage('skip-waiting');
      });

    // Schon eine fertige neue Version da (z. B. beim letzten Öffnen geladen)?
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);

    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });

    // Vom Home-Bildschirm wird die App selten neu geladen: beim Zurückkehren nach Updates schauen
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {
    // Ohne Worker läuft die App online ganz normal weiter
  });
}

function showBanner(onAccept) {
  if (document.getElementById('update-banner')) return;
  const button = document.createElement('button');
  button.id = 'update-banner';
  button.type = 'button';
  button.className = 'update-banner';
  button.innerHTML =
    '<span class="update-banner__dot" aria-hidden="true"></span>' +
    '<span class="update-banner__text"><strong>Neue Version da</strong><span>Tippen zum Laden</span></span>';
  button.addEventListener('click', () => {
    button.disabled = true;
    button.querySelector('span:last-child span').textContent = 'Wird geladen …';
    onAccept();
  });
  document.querySelector('.app').append(button);
  requestAnimationFrame(() => button.classList.add('is-visible'));
}
