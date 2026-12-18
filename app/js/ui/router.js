// Einfacher Hash-Router: #/uebersicht, #/buchungen, ...
// Jede Route hat einen Titel und eine render(container)-Funktion (darf async sein).

export function startRouter({ routes, fallback, viewEl, titleEl }) {
  function show({ keepScroll = false } = {}) {
    const name = location.hash.replace(/^#\/?/, '') || fallback;
    const route = routes[name] ? name : fallback;
    const { title, render } = routes[route];

    titleEl.textContent = title;
    document.title = `${title} · Finanzen`;

    // Neuer Container pro Anzeige: eine langsame alte Anzeige schreibt so ins Leere
    const container = document.createElement('div');
    viewEl.replaceChildren(container);
    Promise.resolve(render(container)).catch((err) => {
      console.error(err);
      container.textContent = 'Da ist etwas schiefgelaufen. Bitte neu laden.';
    });

    for (const link of document.querySelectorAll('[data-route]')) {
      if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (!keepScroll) window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', () => show());
  show();
  return { refresh: () => show({ keepScroll: true }) };
}
