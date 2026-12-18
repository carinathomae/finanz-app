// Kreisdiagramm (Donut) als SVG: ein Kreis pro Kategorie, per stroke-dasharray zugeschnitten.
// Zwischen den Stücken bleibt eine schmale Lücke in der Kartenfarbe.
import { categoryById, catStyle, CHART_ORDER } from '../lib/categories.js';
import { donutSegments } from '../lib/donut.js';
import { formatCents } from '../lib/money.js';

const NS = 'http://www.w3.org/2000/svg';
const SIZE = 200;
const R = 78;
const STROKE = 28;
const C = 2 * Math.PI * R;
const GAP = 2.5; // Lücke zwischen Stücken in SVG-Einheiten

const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

/**
 * @param byCategory  [{ kategorie, cent }]
 * @param selected    gewählte Kategorie oder null
 * @param onSelect    (id) => void, Antippen eines Stücks
 */
export function donutChart(byCategory, { selected = null, onSelect } = {}) {
  const segs = donutSegments(byCategory, CHART_ORDER);
  const total = segs.reduce((s, x) => s + x.cent, 0);

  const svg = svgEl('svg', {
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    class: 'donut__svg',
    role: 'img',
    'aria-label': `Ausgaben nach Kategorie: ${segs.map((s) => `${categoryById(s.kategorie).short} ${Math.round(s.length * 100)} %`).join(', ')}`,
  });
  // Startpunkt oben, im Uhrzeigersinn
  const g = svgEl('g', { transform: `rotate(-90 ${SIZE / 2} ${SIZE / 2})` });
  svg.append(g);

  const single = segs.length === 1;
  for (const s of segs) {
    const cat = categoryById(s.kategorie);
    const len = single ? C : Math.max(1, s.length * C - GAP);
    const circle = svgEl('circle', {
      cx: SIZE / 2, cy: SIZE / 2, r: R,
      class: 'donut__seg cat-scope',
      style: catStyle(cat),
      'stroke-width': STROKE,
      'stroke-dasharray': `${len} ${C - len}`,
      'stroke-dashoffset': `${-(s.start * C + (single ? 0 : GAP / 2))}`,
      'data-id': s.kategorie,
      'aria-hidden': 'true',
    });
    if (selected && selected !== s.kategorie) circle.classList.add('is-dimmed');
    if (selected === s.kategorie) circle.classList.add('is-selected');
    const title = svgEl('title');
    title.textContent = `${cat.short}: ${formatCents(s.cent)} (${Math.round(s.length * 100)} %)`;
    circle.append(title);
    circle.addEventListener('click', () => onSelect?.(s.kategorie));
    g.append(circle);
  }

  // Mitte: Monatssumme, oder die gewählte Kategorie
  const sel = selected ? segs.find((s) => s.kategorie === selected) : null;
  const center = document.createElement('div');
  center.className = 'donut__center';
  center.setAttribute('aria-live', 'polite');
  const line = (cls, text) => {
    const p = document.createElement('p');
    p.className = cls;
    p.textContent = text;
    return p;
  };
  if (sel) {
    center.append(
      line('donut__label', categoryById(sel.kategorie).short),
      line('donut__value', formatCents(sel.cent)),
      line('donut__label', `${Math.round(sel.length * 100)} %`),
    );
  } else {
    center.append(line('donut__label', 'Variable Kosten'), line('donut__value', formatCents(total)));
  }

  const wrap = document.createElement('div');
  wrap.className = 'donut';
  wrap.append(svg, center);
  return wrap;
}
