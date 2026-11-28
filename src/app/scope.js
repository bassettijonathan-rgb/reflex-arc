// The oscilloscope: a single sweep triggered by each tap, tack or shock, as
// on a storage scope in a physiology lab. It records every 0.01 ms step of
// two chosen cells' membrane potential, the muscles' EMG and the knee angles.

import { rgba } from './colors.js';

const DT = 0.01;
const MAX_MS = 2000;
const N = Math.round(MAX_MS / DT) + 1;
const WINDOWS = [10, 20, 50, 100, 200, 500, 1000, 2000];

const CH = ['a', 'b', 'LQ', 'LH', 'RQ', 'RH', 'angL', 'angR'];

// rows of the display for each scene
const ROWS = {
  knee: [
    { key: 'a', kind: 'v', chans: ['a'], h: 64 },
    { key: 'b', kind: 'v', chans: ['b'], h: 64 },
    { key: 'LQ', kind: 'emg', chans: ['LQ'], h: 46, label: 'EMG left quadriceps' },
    { key: 'LH', kind: 'emg', chans: ['LH'], h: 46, label: 'EMG left hamstrings' },
    { key: 'ang', kind: 'ang', chans: ['angL'], h: 46, label: 'Left knee: extension' },
  ],
  tack: [
    { key: 'a', kind: 'v', chans: ['a'], h: 64 },
    { key: 'b', kind: 'v', chans: ['b'], h: 64 },
    { key: 'LH', kind: 'emg', chans: ['LH'], h: 42, label: 'EMG left hamstrings (flexor)' },
    { key: 'LQ', kind: 'emg', chans: ['LQ'], h: 42, label: 'EMG left quadriceps' },
    { key: 'RQ', kind: 'emg', chans: ['RQ'], h: 42, label: 'EMG right quadriceps (extensor)' },
    { key: 'ang', kind: 'ang', chans: ['angL', 'angR'], h: 46, label: 'Knee bend: left, right' },
  ],
};

// milestones marked on the time axis
const MARKS = {
  tap: [
    ['arrive.L.IaQ', 'Ia in cord'],
    ['fire.L.MNQ', 'MN fires'],
    ['emg.L.Q', 'EMG'],
    ['move.L', 'moves'],
  ],
  shock: [['fire.L.MNQ', 'MN fires']],
  tack: [
    ['arrive.L.Ad', 'Aδ in cord'],
    ['emg.L.H', 'EMG'],
    ['bend.L', 'bends'],
    ['felt.first', 'felt'],
    ['arrive.L.C', 'C in cord'],
    ['felt.second', 'felt'],
  ],
};

function niceStep(span, target) {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

export function createScope(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  let colors = opts.colors;
  const buf = {};
  for (const c of CH) buf[c] = new Float32Array(N).fill(NaN);
  let sweep = { t0: 0, n: 0, kind: 'rest' };
  let scene = 'knee';
  let tb = 'auto';
  let zoom = false;
  let labels = ['A', 'B'];
  let W = 0;
  let H = 0;
  let dpr = 1;
  let firsts = {};
  let cursor = null; // x in CSS px
  // min/max per device-pixel column, per channel
  let cache = null;

  const left = () => 8;
  const right = () => 46;

  function rows() {
    return ROWS[scene] ?? ROWS.knee;
  }

  function windowMs() {
    if (tb !== 'auto') return Number(tb);
    const el = sweep.n * DT;
    for (const w of WINDOWS) if (w >= el * 1.04) return w;
    return MAX_MS;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.round(rect.width));
    const k = cssW < 520 ? 0.82 : 1;
    const cssH = Math.round(rows().reduce((s, r) => s + r.h * k, 0) + 22);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.height = `${cssH}px`;
    W = cssW;
    H = cssH;
    cache = null;
  }

  function buildCache() {
    const win = windowMs();
    const cols = Math.max(10, Math.round((W - left() - right()) * dpr));
    const per = win / DT / cols; // samples per column
    const c = { win, cols, per, upto: 0, mn: {}, mx: {} };
    for (const ch of CH) {
      c.mn[ch] = new Float32Array(cols).fill(NaN);
      c.mx[ch] = new Float32Array(cols).fill(NaN);
    }
    cache = c;
    extendCache();
  }

  function extendCache() {
    const c = cache;
    const end = Math.min(sweep.n, Math.round(c.win / DT));
    for (const ch of CH) {
      const b = buf[ch];
      const mn = c.mn[ch];
      const mx = c.mx[ch];
      for (let i = c.upto; i < end; i++) {
        const v = b[i];
        if (Number.isNaN(v)) continue;
        const col = Math.min(c.cols - 1, Math.floor(i / c.per));
        if (Number.isNaN(mn[col]) || v < mn[col]) mn[col] = v;
        if (Number.isNaN(mx[col]) || v > mx[col]) mx[col] = v;
      }
    }
    c.upto = Math.max(c.upto, end);
  }

  function trigger(t0, kind) {
    sweep = { t0, n: 0, kind };
    for (const c of CH) buf[c].fill(NaN);
    firsts = {};
    cache = null;
  }

  function push(tr) {
    if (!tr) return;
    const start = Math.round((tr.t0 - sweep.t0) / DT);
    for (let k = 0; k < tr.n; k++) {
      const i = start + k;
      if (i < 0 || i >= N) continue;
      for (const c of CH) buf[c][i] = tr.ch[c][k];
      if (i + 1 > sweep.n) sweep.n = i + 1;
    }
  }

  // a new cell on probe slot k: its trace starts now
  function clearChannel(k) {
    const c = k === 0 ? 'a' : 'b';
    buf[c].fill(NaN);
    cache = null;
  }

  function valueAt(ch, t) {
    const i = Math.round(t / DT);
    if (i < 0 || i >= sweep.n) return NaN;
    return buf[ch][i];
  }

  function draw() {
    if (!W) return;
    if (!cache || cache.win !== windowMs() || cache.cols !== Math.max(10, Math.round((W - left() - right()) * dpr))) buildCache();
    else extendCache();
    const k = W < 520 ? 0.82 : 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = colors['scope-bg'];
    ctx.fillRect(0, 0, W, H);
    const x0 = left();
    const x1 = W - right();
    const win = cache.win;
    const xOf = (t) => x0 + ((x1 - x0) * t) / win;
    // time grid
    const step = niceStep(win, W < 520 ? 4 : 8);
    ctx.font = `10.5px 'JetBrains Mono', ui-monospace, monospace`;
    ctx.textBaseline = 'alphabetic';
    let y = 2;
    const plotTop = y;
    const plotBottom = H - 20;
    ctx.strokeStyle = colors['scope-grid'];
    ctx.lineWidth = 1;
    ctx.fillStyle = colors['scope-ink'];
    ctx.textAlign = 'center';
    for (let t = 0; t <= win + 1e-9; t += step) {
      const x = Math.round(xOf(t)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, plotTop);
      ctx.lineTo(x, plotBottom);
      ctx.stroke();
      const lab = win >= 1000 ? `${(t / 1000).toFixed(step < 1000 ? 1 : 0)} s` : `${Number(t.toFixed(3))}`;
      ctx.fillText(lab, Math.min(W - 24, Math.max(14, x)), H - 6);
    }
    ctx.textAlign = 'right';
    const unit = win >= 1000 ? '' : 'ms';
    if (unit) ctx.fillText(unit, W - 4, H - 6);
    // milestones
    const marks = MARKS[sweep.kind] ?? [];
    ctx.setLineDash([2, 3]);
    for (const [key, text] of marks) {
      const t = firsts[key];
      if (t === undefined) continue;
      const rel = t - sweep.t0;
      if (rel < 0 || rel > win) continue;
      const x = Math.round(xOf(rel)) + 0.5;
      ctx.strokeStyle = rgba(colors['scope-ink'], 0.7);
      ctx.beginPath();
      ctx.moveTo(x, plotTop);
      ctx.lineTo(x, plotBottom);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // rows
    const tEnd = sweep.n * DT;
    for (const row of rows()) {
      const h = row.h * k;
      const top = y;
      const bot = y + h;
      ctx.strokeStyle = colors['scope-grid'];
      ctx.beginPath();
      ctx.moveTo(x0, bot + 0.5);
      ctx.lineTo(x1, bot + 0.5);
      ctx.stroke();
      // value range
      let lo;
      let hi;
      let scaleText;
      if (row.kind === 'v') {
        if (zoom) {
          const ch = row.chans[0];
          let c = NaN;
          for (let i = 0; i < Math.min(sweep.n, 200); i++) if (!Number.isNaN(buf[ch][i])) c = Number.isNaN(c) ? buf[ch][i] : c;
          if (Number.isNaN(c)) c = -70;
          lo = c - 9;
          hi = c + 9;
          scaleText = '5 mV';
        } else {
          lo = -92;
          hi = 48;
          scaleText = '50 mV';
        }
      } else if (row.kind === 'emg') {
        let m = 0.25;
        for (const ch of row.chans) {
          const mn = cache.mn[ch];
          const mx = cache.mx[ch];
          for (let i = 0; i < cache.cols; i++) {
            if (!Number.isNaN(mx[i])) m = Math.max(m, mx[i], -mn[i]);
          }
        }
        const s = niceStep(m * 1.15, 1);
        hi = Math.max(s, m * 1.15);
        lo = -hi;
        scaleText = `${Number(s.toPrecision(2))} mV`;
      } else {
        let a = Infinity;
        let b = -Infinity;
        for (const ch of row.chans) {
          const mn = cache.mn[ch];
          const mx = cache.mx[ch];
          for (let i = 0; i < cache.cols; i++) {
            if (!Number.isNaN(mx[i])) {
              a = Math.min(a, mn[i]);
              b = Math.max(b, mx[i]);
            }
          }
        }
        if (!Number.isFinite(a)) {
          a = 0;
          b = 0;
        }
        a *= 180 / Math.PI;
        b *= 180 / Math.PI;
        const mid = (a + b) / 2;
        const span = Math.max(4, (b - a) * 1.25);
        lo = mid - span / 2;
        hi = mid + span / 2;
        scaleText = `${niceStep(span, 2)}°`;
      }
      const yOf = (v) => {
        const vv = row.kind === 'ang' ? (v * 180) / Math.PI : v;
        return bot - 3 - ((h - 8) * (vv - lo)) / (hi - lo);
      };
      if (row.kind === 'emg') {
        ctx.strokeStyle = rgba(colors['scope-grid'], 0.9);
        ctx.beginPath();
        ctx.moveTo(x0, Math.round(yOf(0)) + 0.5);
        ctx.lineTo(x1, Math.round(yOf(0)) + 0.5);
        ctx.stroke();
      }
      // traces
      row.chans.forEach((ch, ci) => {
        const mn = cache.mn[ch];
        const mx = cache.mx[ch];
        let color;
        if (row.key === 'a') color = colors['trace-a'];
        else if (row.key === 'b') color = colors['trace-b'];
        else if (row.kind === 'ang') color = ci === 0 ? colors['trace-ang'] : colors['trace-b'];
        else color = ch === 'LQ' ? colors['trace-emg'] : ch === 'LH' ? colors['trace-emg2'] : colors['trace-emg3'];
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, top, x1 - x0, h);
        ctx.clip();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        let started = false;
        const cw = (x1 - x0) / cache.cols;
        for (let i = 0; i < cache.cols; i++) {
          if (Number.isNaN(mx[i])) {
            started = false;
            continue;
          }
          const x = x0 + (i + 0.5) * cw;
          const ya = yOf(mx[i]);
          const yb = yOf(mn[i]);
          if (!started) {
            ctx.moveTo(x, ya);
            started = true;
          } else ctx.lineTo(x, ya);
          if (yb - ya > 0.5) ctx.lineTo(x, yb);
        }
        ctx.stroke();
        ctx.restore();
      });
      // label and scale
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `11px 'JetBrains Mono', ui-monospace, monospace`;
      const label = row.key === 'a' ? `A  ${labels[0]}` : row.key === 'b' ? `B  ${labels[1]}` : row.label;
      ctx.fillStyle = rgba(colors['scope-bg'], 0.7);
      const tw = ctx.measureText(label).width;
      ctx.fillRect(x0 + 2, top + 2, tw + 8, 15);
      ctx.fillStyle = row.key === 'a' ? colors['trace-a'] : row.key === 'b' ? colors['trace-b'] : colors['scope-ink'];
      ctx.fillText(label, x0 + 6, top + 4);
      ctx.textAlign = 'right';
      ctx.fillStyle = colors['scope-ink'];
      ctx.fillText(scaleText, W - 4, top + 4);
      // value at the cursor, or the latest
      const tAt = cursor !== null ? Math.max(0, Math.min(win, ((cursor - x0) / (x1 - x0)) * win)) : Math.max(0, tEnd - DT);
      const parts = row.chans.map((ch) => valueAt(ch, tAt)).filter((v) => !Number.isNaN(v));
      if (parts.length) {
        const txt = parts.map((v) => (row.kind === 'ang' ? `${((v * 180) / Math.PI).toFixed(1)}°` : row.kind === 'v' ? `${v.toFixed(1)}` : `${v.toFixed(2)}`)).join(' ');
        ctx.fillText(txt, W - 4, top + 18);
      }
      y = bot;
    }
    // milestone labels on top
    ctx.font = `10px 'JetBrains Mono', ui-monospace, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let lastX = -1e9;
    let lane = 0;
    for (const [key, text] of marks) {
      const t = firsts[key];
      if (t === undefined) continue;
      const rel = t - sweep.t0;
      if (rel < 0 || rel > win) continue;
      const x = xOf(rel);
      lane = x - lastX < 70 ? (lane + 1) % 3 : 0;
      lastX = x;
      const label = `${text} ${rel < 100 ? rel.toFixed(1) : Math.round(rel)}`;
      const tw = ctx.measureText(label).width;
      const lx = Math.min(x + 3, x1 - tw - 2);
      ctx.fillStyle = rgba(colors['scope-bg'], 0.8);
      ctx.fillRect(lx - 1, plotBottom - 14 - lane * 13, tw + 2, 12);
      ctx.fillStyle = colors['scope-ink'];
      ctx.fillText(label, lx, plotBottom - 13 - lane * 13);
    }
    // cursor
    if (cursor !== null && cursor >= x0 && cursor <= x1) {
      ctx.strokeStyle = rgba(colors['trace-ang'], 0.5);
      ctx.beginPath();
      ctx.moveTo(cursor + 0.5, plotTop);
      ctx.lineTo(cursor + 0.5, plotBottom);
      ctx.stroke();
      const t = ((cursor - x0) / (x1 - x0)) * win;
      ctx.textAlign = 'left';
      ctx.fillStyle = colors['trace-ang'];
      ctx.fillText(`${t < 100 ? t.toFixed(2) : t.toFixed(0)} ms`, Math.min(cursor + 4, x1 - 60), plotTop + 2);
    }
  }

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    cursor = e.clientX - r.left;
  });
  canvas.addEventListener('pointerleave', () => {
    cursor = null;
  });

  return {
    setColors(c) {
      colors = c;
    },
    setScene(s) {
      if (s === scene) return;
      scene = s;
      resize();
    },
    setTimebase(v) {
      tb = v;
      cache = null;
    },
    setZoom(z) {
      zoom = z;
    },
    setLabels(l) {
      labels = l;
    },
    setFirsts(f) {
      firsts = f ?? {};
    },
    trigger,
    push,
    clearChannel,
    resize,
    draw,
    get sweep() {
      return sweep;
    },
    // the recorded sweep, for measurements on the page
    data(ch) {
      return buf[ch].subarray(0, sweep.n);
    },
  };
}
