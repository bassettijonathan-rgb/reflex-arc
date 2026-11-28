// Colors for the canvases come from the page's CSS tokens, so the drawing
// follows the light and dark themes.

const NAMES = [
  'bg',
  'panel',
  'panel-2',
  'ink',
  'muted',
  'faint',
  'line',
  'accent',
  'exc',
  'inh',
  'mn',
  'sens',
  'tract',
  'white-matter',
  'grey-matter',
  'cord-edge',
  'skin',
  'skin-edge',
  'muscle',
  'muscle-hot',
  'tendon',
  'nerve',
  'nerve-edge',
  'floor',
  'flash',
  'scope-bg',
  'scope-grid',
  'scope-ink',
  'trace-a',
  'trace-b',
  'trace-emg',
  'trace-emg2',
  'trace-emg3',
  'trace-ang',
  'good',
  'bad',
];

export function readColors(el = document.documentElement) {
  const cs = getComputedStyle(el);
  const out = {};
  for (const n of NAMES) out[n] = cs.getPropertyValue(`--${n}`).trim() || '#888888';
  return out;
}

const cache = new Map();

export function parse(c) {
  let v = cache.get(c);
  if (v) return v;
  let s = c.trim();
  if (s.startsWith('#')) {
    s = s.slice(1);
    if (s.length === 3) s = s.replace(/./g, (x) => x + x);
    const n = parseInt(s.slice(0, 6), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } else {
    const m = s.match(/[\d.]+/g);
    v = m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [128, 128, 128];
  }
  cache.set(c, v);
  return v;
}

export function rgba(c, a) {
  const [r, g, b] = parse(c);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

export function mix(c1, c2, f) {
  const a = parse(c1);
  const b = parse(c2);
  const k = Math.max(0, Math.min(1, f));
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`;
}

// call fn whenever the theme changes
export function onThemeChange(fn) {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener?.('change', fn);
  const obs = new MutationObserver(fn);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
}
