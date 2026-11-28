// The picture: a cross-section of the lumbar spinal cord between the two
// legs, the nerves that join them and the brain above. Every neuron is a dot
// that glows with its membrane potential; spikes are dots that run along the
// nerve fibers at the position the simulation gives them.
//
// Coordinates in the cord are normalized: x from -1 (left edge of the cord)
// to 1 (right edge), y from -1 (dorsal, top) to 1 (ventral, bottom). Pools
// are placed on the left side and mirrored for the right.

import { mix, rgba } from './colors.js';

const TAU = Math.PI * 2;

// cell clusters in the grey matter (left side)
const POOL_POS = {
  PN: [-0.4, -0.79],
  DH: [-0.27, -0.58],
  IbINQ: [-0.46, -0.3],
  IbINH: [-0.31, -0.35],
  FX: [-0.15, -0.13],
  InE: [-0.3, -0.03],
  IaINQ: [-0.48, 0.1],
  IaINH: [-0.35, 0.15],
  InF: [-0.21, 0.2],
  CIN: [-0.11, 0.4],
  RCH: [-0.41, 0.38],
  RCQ: [-0.3, 0.6],
  MNH: [-0.62, 0.27],
  MNQ: [-0.56, 0.6],
};

// where each kind of sensory fiber ends in the cord
const TERMINAL = {
  IaQ: [-0.42, -0.16],
  IaH: [-0.36, -0.2],
  IbQ: [-0.46, -0.42],
  IbH: [-0.4, -0.45],
  Ad: [-0.42, -0.72],
  C: [-0.33, -0.66],
};

// pool names, split between the halves of the cord so that the cells of
// the pathway being shown are named on the side where they work
const LABEL_SETS = {
  knee: [
    ['L', 'IaINQ', 'Ia IN'],
    ['L', 'MNQ', 'quadriceps MNs', 'quad. MNs'],
    ['L', 'MNH', 'hamstring MNs', 'hams. MNs'],
    ['L', 'RCQ', 'Renshaw'],
    ['L', 'IbINQ', 'Ib IN'],
    ['R', 'PN', 'tract cells'],
    ['R', 'DH', 'dorsal horn'],
    ['R', 'FX', 'flexor IN'],
    ['R', 'InE', 'inhibits extensors', 'stops ext.'],
    ['R', 'InF', 'inhibits flexors', 'stops flex.'],
    ['R', 'CIN', 'commissural', 'crossing IN'],
  ],
  tack: [
    ['L', 'PN', 'tract cells'],
    ['L', 'DH', 'dorsal horn'],
    ['L', 'FX', 'flexor IN'],
    ['L', 'InE', 'inhibits extensors', 'stops ext.'],
    ['L', 'MNH', 'hamstring MNs', 'hams. MNs'],
    ['L', 'CIN', 'commissural', 'crossing IN'],
    ['R', 'InF', 'inhibits flexors', 'stops flex.'],
    ['R', 'MNQ', 'quadriceps MNs', 'quad. MNs'],
    ['R', 'IaINQ', 'Ia IN'],
    ['R', 'RCQ', 'Renshaw'],
    ['R', 'IbINQ', 'Ib IN'],
  ],
};

// the butterfly of grey matter, left half, from the dorsal commissure round
// to the ventral commissure
const GREY_L = [
  [0, -0.14],
  [-0.09, -0.3],
  [-0.18, -0.6],
  [-0.28, -0.84],
  [-0.38, -0.91],
  [-0.49, -0.85],
  [-0.48, -0.62],
  [-0.4, -0.42],
  [-0.44, -0.17],
  [-0.58, -0.02],
  [-0.77, 0.14],
  [-0.84, 0.42],
  [-0.76, 0.7],
  [-0.54, 0.82],
  [-0.3, 0.76],
  [-0.15, 0.56],
  [-0.08, 0.28],
  [0, 0.17],
];

const SPACING = { motor: 0.034, in: 0.03, renshaw: 0.028, tract: 0.034 };

function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------- geometry
function catmull(points, closed = false, per = 8) {
  const out = [];
  const n = points.length;
  if (n < 3) return points.map((p) => [p[0], p[1]]);
  const get = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push([points[n - 1][0], points[n - 1][1]]);
  return out;
}

function polyLengths(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return cum;
}

// a drawn path: sections, each with a physical length (m) and points
function makePath(sections) {
  let total = 0;
  for (const s of sections) {
    s.cum = polyLengths(s.pts);
    s.px = s.cum[s.cum.length - 1];
    s.from = total;
    total += s.len;
  }
  return { sections, total };
}

// point and unit normal at fraction f (0 proximal, 1 distal) of a path
function pointAt(path, f) {
  const x = Math.max(0, Math.min(1, f)) * path.total;
  let s = path.sections[path.sections.length - 1];
  for (const sec of path.sections) {
    if (x <= sec.from + sec.len) {
      s = sec;
      break;
    }
  }
  const u = s.len > 0 ? (x - s.from) / s.len : 0;
  const d = u * s.px;
  const cum = s.cum;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const a = s.pts[i - 1];
  const b = s.pts[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const v = (d - cum[i - 1]) / seg;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy) || 1;
  return { x: a[0] + dx * v, y: a[1] + dy * v, nx: -dy / L, ny: dx / L, tx: dx / L, ty: dy / L, pxPerF: (s.px / (s.len || 1)) * path.total };
}

function strokePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

// ---------------------------------------------------------------- the stage
export function createStage(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  let colors = opts.colors;
  let statics = null;
  let scene = 'knee';
  let W = 0;
  let H = 0;
  let dpr = 1;
  let lay = null; // layout
  let cells = []; // {g, pool, i, x, y, r, cls}
  let poolInfo = {}; // id -> {offset, n, type, sign, kind, side}
  const base = new Float32Array(400); // running mean of each cell's voltage
  let baseReady = false;
  let lastT = null;
  let probes = [-1, -1];
  let hover = -1;
  let sprites = {};
  let paths = {}; // pool id -> path, rebuilt every frame (the legs move)
  let pose = {};
  let clusters = {}; // pool id -> {x, y, r} on screen
  let labelBoxes = [];

  function classOf(d) {
    if (d.type === 'afferent') return 'sens';
    if (d.type === 'motor') return 'mn';
    if (d.type === 'tract') return 'tract';
    return d.sign === 'inh' ? 'inh' : 'exc';
  }

  function makeSprites() {
    sprites = {};
    for (const cls of ['sens', 'exc', 'inh', 'mn', 'tract']) {
      const size = 64;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, rgba(colors.flash, 1));
      grad.addColorStop(0.18, rgba(colors[cls], 0.95));
      grad.addColorStop(0.45, rgba(colors[cls], 0.35));
      grad.addColorStop(1, rgba(colors[cls], 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      sprites[cls] = c;
    }
  }

  // ---------------------------------------------------------------- layout
  function layout() {
    const wide = W / H > 1.2;
    const L = { wide };
    if (wide) {
      const rw = Math.min(W * 0.19, H * 0.37);
      L.rw = rw;
      L.rh = rw * 0.78;
      L.cx = W / 2;
      L.cy = H * 0.44;
      L.brain = { x: W / 2, y: Math.max(24, L.cy - L.rh - H * 0.16), w: Math.min(170, rw * 1.05), h: 32 };
    } else {
      const rw = Math.min(W / 2.75, H * (scene === 'knee' ? 0.29 : 0.2));
      L.rw = rw;
      L.rh = rw * 0.78;
      L.cx = W / 2;
      L.brain = { x: W / 2, y: 22, w: Math.min(170, W * 0.46), h: 28 };
      L.cy = L.brain.y + L.brain.h / 2 + 26 + L.rh;
    }
    L.panels = {
      L: { x0: 0, x1: W / 2, y0: 0, y1: H },
      R: { x0: W / 2, x1: W, y0: 0, y1: H },
    };
    L.s = L.rw / 170; // drawing scale relative to a large screen
    L.nerveW = Math.max(4, 7 * L.s);
    lay = L;
    placeCells();
  }

  const cord = (x, y) => [lay.cx + x * lay.rw, lay.cy + y * lay.rh];
  const sideX = (side, x) => (side === 'L' ? x : -x);
  const cordS = (side, p) => cord(sideX(side, p[0]), p[1]);

  function placeCells() {
    cells = [];
    clusters = {};
    if (!statics) return;
    for (const d of statics.pools) {
      const cls = classOf(d);
      if (d.type === 'afferent') {
        for (let i = 0; i < d.n; i++) cells.push({ g: d.offset + i, pool: d.id, i, x: 0, y: 0, r: 2.2, cls, receptor: true });
        continue;
      }
      const pos = POOL_POS[d.kind];
      const [cx, cy] = cordS(d.side, pos);
      const sp = (SPACING[d.type] ?? SPACING.in) * lay.rw;
      for (let i = 0; i < d.n; i++) {
        // sunflower packing; motor neurons from small (inside) to large
        const k = i;
        const rr = sp * Math.sqrt(k + 0.5) * 0.86;
        const th = k * 2.39996 + (d.side === 'L' ? 0 : Math.PI);
        let r = 2.3;
        if (d.type === 'motor') r = 1.9 + 2.0 * (i / (d.n - 1)) ** 1.3;
        else if (d.type === 'renshaw') r = 1.9;
        else if (d.type === 'tract') r = 2.8;
        cells.push({ g: d.offset + i, pool: d.id, i, x: cx + rr * Math.cos(th), y: cy + rr * Math.sin(th) * 0.92, r: r * Math.max(0.75, lay.s), cls });
      }
      let R = 0;
      for (const c of cells) if (c.pool === d.id) R = Math.max(R, Math.hypot(c.x - cx, c.y - cy) + c.r);
      clusters[d.id] = { x: cx, y: cy, r: R + 1 };
    }
    placeLabels();
  }

  // ---------------------------------------------------------------- labels
  // each name goes beside its cluster, outward first; when that spot is
  // taken it moves further out and a thin leader line points back
  function labelSize() {
    return Math.round(Math.max(9, Math.min(12, 10.5 * lay.s + 1)));
  }

  function placeLabels() {
    labelBoxes = [];
    if (!statics || !lay) return;
    const fs = labelSize();
    ctx.font = `500 ${fs}px ${fontMono()}`;
    const short = lay.rw < 140;
    const circles = Object.values(clusters);
    for (const side of ['L', 'R']) {
      const g = cordS(side, [-1.13, -0.66]);
      circles.push({ x: g[0], y: g[1], r: 13 * lay.s + 6 });
    }
    const boxes = [];
    const b = lay.brain;
    boxes.push({ x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h, fixed: true });
    boxes.push({ x: lay.cx - 30, y: lay.cy - lay.rh - 17, w: 60, h: 16, fixed: true });
    boxes.push({ x: lay.cx - 32, y: lay.cy + lay.rh + 2, w: 64, h: 16, fixed: true });
    boxes.push({ x: 0, y: 0, w: 90, h: 28, fixed: true });
    boxes.push({ x: W - 90, y: 0, w: 90, h: 28, fixed: true });
    const pad = 2;
    const hit = (q) => {
      if (q.x < 3 || q.y < 3 || q.x + q.w > W - 3 || q.y + q.h > H - 3) return true;
      for (const c of circles) {
        const nx = Math.max(q.x, Math.min(c.x, q.x + q.w));
        const ny = Math.max(q.y, Math.min(c.y, q.y + q.h));
        if ((nx - c.x) ** 2 + (ny - c.y) ** 2 < (c.r + pad) ** 2) return true;
      }
      for (const o of boxes) if (q.x < o.x + o.w + pad && o.x < q.x + q.w + pad && q.y < o.y + o.h + pad && o.y < q.y + q.h + pad) return true;
      return false;
    };
    for (const [side, kind, long, brief] of LABEL_SETS[scene] ?? []) {
      const c = clusters[`${side}.${kind}`];
      if (!c) continue;
      const text = short && brief ? brief : long;
      const w = ctx.measureText(text).width + 6;
      const h = fs + 4;
      const out = side === 'L' ? -1 : 1;
      const dirs = [
        [out, 0],
        [out, -0.45],
        [out, 0.45],
        [out * 0.35, -1],
        [out * 0.35, 1],
        [-out * 0.35, -1],
        [-out * 0.35, 1],
        [-out, 0],
      ];
      let best = null;
      search: for (const extra of [0, 6, 14, 24, 36, 50]) {
        for (const [dx0, dy0] of dirs) {
          const L = Math.hypot(dx0, dy0);
          const dx = dx0 / L;
          const dy = dy0 / L;
          const d = c.r + 3 + extra;
          const px = c.x + dx * d;
          const py = c.y + dy * d;
          const q = Math.abs(dx) >= 0.5 ? { x: dx > 0 ? px : px - w, y: py - h / 2, w, h } : { x: px - w / 2, y: dy > 0 ? py : py - h, w, h };
          if (!hit(q)) {
            best = { ...q, text, leader: extra > 0, ex: c.x + dx * c.r, ey: c.y + dy * c.r };
            break search;
          }
        }
      }
      if (!best) {
        const d = c.r + 3;
        best = { x: out > 0 ? c.x + d : c.x - d - w, y: c.y - h / 2, w, h, text, leader: false };
      }
      boxes.push(best);
    }
    labelBoxes = boxes.filter((q) => !q.fixed);
  }

  // ---------------------------------------------------------------- legs
  // pose of one leg in its panel: thigh angle a and shank angle b from the
  // vertical (forward positive), hip position, scale U (pixels per thigh
  // length), forward direction fwd (-1: the left leg faces left)
  function legPose(side, frame) {
    const fwd = side === 'L' ? -1 : 1;
    const legs = frame?.legs ?? {};
    const st = legs[side] ?? {};
    let a;
    let b;
    let U;
    let hip;
    let grounded = false;
    let lifted = false;
    const out = side === 'L' ? -1 : 1;
    const { cx, cy, rw, rh, wide } = lay;
    if (scene === 'knee') {
      a = Math.PI / 2;
      b = st.phi ?? 0;
      if (wide) {
        hip = [cx + out * 1.45 * rw, cy + 0.6 * rh];
        U = Math.min((cx - 1.45 * rw - 6) / 1.58, (H - hip[1] - 18) / 1.42);
      } else {
        hip = [cx + out * 0.07 * W, cy + rh + 0.08 * H];
        U = Math.min((cx - 0.07 * W - 4) / 1.58, (H - hip[1] - 14) / 1.42);
      }
    } else {
      const flex = st.flex ?? 0;
      lifted = !!st.lifted;
      grounded = !lifted;
      if (grounded) {
        a = flex / 2;
        b = -flex / 2;
      } else {
        a = 0.35 * flex;
        b = a - flex;
      }
      const floorY = H - (wide ? 0.05 : 0.035) * H;
      const top = wide ? 0.13 * H : cy + rh + 0.06 * H;
      U = (floorY - top) / 2.12;
      const hx = wide ? cx + out * 1.5 * rw : cx + out * 0.23 * W;
      const hipY = (aa, bb) => floorY - U * (Math.cos(aa) + Math.cos(bb) + 0.1);
      hip = [hx, hipY(a, b)];
      pose.floorY = floorY;
      if (lifted) {
        // the lifted leg hangs from the pelvis, held up by the other leg
        const o = legs[side === 'L' ? 'R' : 'L'] ?? {};
        const f2 = o.flex ?? 0;
        hip[1] = hipY(f2 / 2, -f2 / 2);
      }
    }
    // local point (x forward, y down, units of U) to screen
    const S = (p) => [hip[0] + fwd * p[0] * U, hip[1] + p[1] * U];
    const t = [Math.sin(a), Math.cos(a)];
    const nt = [Math.cos(a), -Math.sin(a)];
    const s = [Math.sin(b), Math.cos(b)];
    const ns = [Math.cos(b), -Math.sin(b)];
    const K = [t[0], t[1]];
    const A = [K[0] + s[0], K[1] + s[1]];
    const fd = scene === 'tack' && grounded ? [1, 0] : ns;
    const dn = [-fd[1], fd[0]];
    const add = (...terms) => {
      let x = 0;
      let y = 0;
      for (let i = 0; i < terms.length; i += 2) {
        x += terms[i][0] * terms[i + 1];
        y += terms[i][1] * terms[i + 1];
      }
      return [x, y];
    };
    const O = [0, 0];
    const p = {};
    p.hip = O;
    p.knee = K;
    p.ankle = A;
    p.heel = add(A, 1, fd, -0.12, dn, 0.08);
    p.toe = add(A, 1, fd, 0.36, dn, 0.07);
    p.ball = add(A, 1, fd, 0.22, dn, 0.085);
    p.instep = add(A, 1, fd, 0.18, dn, -0.03);
    // quadriceps on the front of the thigh, hamstrings on the back
    p.q0 = add(t, 0.13, nt, 0.085);
    p.q1 = add(t, 0.8, nt, 0.08);
    p.patella = add(K, 1, nt, 0.075, t, -0.01);
    p.tt = add(K, 1, s, 0.17, ns, 0.06);
    p.h0 = add(t, 0.1, nt, -0.085);
    p.h1 = add(t, 0.78, nt, -0.08);
    p.hback = add(K, 1, nt, -0.065, t, 0.0);
    p.hi = add(K, 1, s, 0.13, ns, -0.05);
    const along = (u, v, f, o, n) => add(u, 1 - f, v, f, n, o);
    p.spQ = along(p.q0, p.q1, 0.5, 0, nt);
    p.gtoQ = along(p.q0, p.q1, 0.97, -0.005, nt);
    p.mpQ = along(p.q0, p.q1, 0.33, -0.01, nt);
    p.spH = along(p.h0, p.h1, 0.5, 0, nt);
    p.gtoH = along(p.h0, p.h1, 0.97, 0.005, nt);
    p.mpH = along(p.h0, p.h1, 0.33, 0.01, nt);
    // nerves: femoral in front, sciatic behind, tibial down the calf
    p.gFem = add(nt, 0.03, t, -0.06);
    p.gSci = add(nt, -0.045, t, -0.04);
    p.fem1 = add(t, 0.22, nt, 0.035);
    p.sci1 = add(t, 0.24, nt, -0.03);
    p.sci2 = add(t, 0.86, nt, -0.02);
    p.kback = add(K, 1, nt, -0.025, s, 0.04);
    p.calf = add(K, 1, s, 0.55, ns, -0.035);
    p.malleolus = add(A, 1, ns, -0.04, s, -0.05);
    p.sole = add(A, 1, fd, 0.12, dn, 0.06);
    const scr = {};
    for (const k of Object.keys(p)) scr[k] = S(p[k]);
    return { side, fwd, U, hip, a, b, t, nt, s, ns, fd, dn, grounded, lifted, local: p, scr, S };
  }

  // ---------------------------------------------------------------- paths
  function buildPaths() {
    paths = {};
    if (!statics) return;
    const lenOf = {};
    for (const f of statics.fibers) if (!(f.pool in lenOf)) lenOf[f.pool] = f.path.map((s) => s.length);
    for (const side of ['L', 'R']) {
      const lp = pose[side];
      const sc = lp.scr;
      const E = cordS(side, [-0.43, -0.9]);
      const DRG = cordS(side, [-1.13, -0.66]);
      const J = cordS(side, [-1.27, 0.05]);
      const Vx = cordS(side, [-0.6, 0.8]);
      const out = side === 'L' ? -1 : 1;
      // from the junction to the leg: a smooth spinal nerve
      const toLeg = (g) => {
        if (lay.wide) return catmull([J, [J[0] + out * lay.rw * 0.1, (J[1] + g[1]) / 2], g], false, 10);
        return catmull([J, [J[0] + out * lay.rw * 0.02, J[1] + lay.rh * 0.8], [(J[0] + g[0]) / 2, g[1] - lay.rh * 0.12], g], false, 10);
      };
      const dorsal = (term) => catmull([cordS(side, term), cordS(side, [-0.47, -0.78]), E, [E[0] + (DRG[0] - E[0]) * 0.45, E[1] - lay.rh * 0.08], DRG], false, 6);
      const ventral = (from) => catmull([from, cordS(side, [-0.66, 0.66]), Vx, [Vx[0] + out * lay.rw * 0.32, Vx[1] - lay.rh * 0.02], J], false, 6);
      const drgToJ = catmull([DRG, [DRG[0] + out * lay.rw * 0.1, (DRG[1] + J[1]) / 2], J], false, 6);
      const fem = (end) => catmull([sc.gFem, sc.fem1, end], false, 8);
      const sci = (end) => catmull([sc.gSci, sc.sci1, end], false, 8);
      const legFem = toLeg(sc.gFem);
      const legSci = toLeg(sc.gSci);
      const join = (a, b) => a.concat(b.slice(1));
      const def = {
        IaQ: [dorsal(TERMINAL.IaQ), join(drgToJ, legFem), fem(sc.spQ)],
        IbQ: [dorsal(TERMINAL.IbQ), join(drgToJ, legFem), fem(sc.gtoQ)],
        MNQ: [ventral(cordS(side, POOL_POS.MNQ)), legFem, fem(sc.mpQ)],
        IaH: [dorsal(TERMINAL.IaH), join(drgToJ, legSci), sci(sc.spH)],
        IbH: [dorsal(TERMINAL.IbH), join(drgToJ, legSci), sci(sc.gtoH)],
        MNH: [ventral(cordS(side, POOL_POS.MNH)), legSci, sci(sc.mpH)],
        Ad: [dorsal(TERMINAL.Ad), join(drgToJ, legSci), catmull([sc.gSci, sc.sci1, sc.sci2, sc.kback], false, 8), catmull([sc.kback, sc.calf, sc.malleolus, sc.sole, sc.ball], false, 8)],
        C: [dorsal(TERMINAL.C), join(drgToJ, legSci), catmull([sc.gSci, sc.sci1, sc.sci2, sc.kback], false, 8), catmull([sc.kback, sc.calf, sc.malleolus, sc.sole, sc.ball], false, 8)],
      };
      for (const [kind, secs] of Object.entries(def)) {
        const id = `${side}.${kind}`;
        const lens = lenOf[id];
        if (!lens) continue;
        paths[id] = makePath(secs.map((pts, k) => ({ pts, len: lens[k] ?? 0.01 })));
      }
      // the tract axon crosses in front of the central canal and climbs on
      // the other side to the brain
      const other = side === 'L' ? 'R' : 'L';
      const pn = cordS(side, POOL_POS.PN);
      const cross = catmull([pn, cordS(side, [-0.3, -0.45]), cordS(side, [-0.05, 0.08]), cord(0, 0.2), cordS(other, [-0.4, 0.42]), cordS(other, [-0.86, 0.38])], false, 6);
      const al = cross[cross.length - 1];
      const bx = lay.brain.x + (other === 'L' ? -1 : 1) * lay.brain.w * 0.22;
      const by = lay.brain.y + lay.brain.h / 2;
      const up = catmull([al, [al[0] + (other === 'L' ? -1 : 1) * lay.rw * 0.16, lay.cy - lay.rh * 0.2], [al[0] + (other === 'L' ? -1 : 1) * lay.rw * 0.05, lay.cy - lay.rh * 1.05], [bx, by]], false, 10);
      const total = lenOf[`${side}.PN`]?.[0] ?? 0.46;
      paths[`${side}.PN`] = makePath([
        { pts: cross, len: 0.012 },
        { pts: up, len: total - 0.012 },
      ]);
      lay.anchors = lay.anchors ?? {};
      lay.anchors[side] = { E, DRG, J, Vx };
    }
  }

  // receptor cell positions (sense organs move with the legs)
  function placeReceptors() {
    for (const c of cells) {
      if (!c.receptor) continue;
      const side = c.pool[0];
      const kind = c.pool.slice(2);
      const lp = pose[side];
      const d = poolInfo[c.pool];
      const n = d.n;
      const i = c.i;
      let p;
      if (kind === 'IaQ' || kind === 'IaH') {
        const sp = kind === 'IaQ' ? lp.local.spQ : lp.local.spH;
        const u = (i % 6) / 5 - 0.5;
        const row = i < 6 ? -1 : 1;
        p = [sp[0] + lp.t[0] * u * 0.2 + lp.nt[0] * row * 0.018, sp[1] + lp.t[1] * u * 0.2 + lp.nt[1] * row * 0.018];
      } else if (kind === 'IbQ' || kind === 'IbH') {
        const g = kind === 'IbQ' ? lp.local.gtoQ : lp.local.gtoH;
        const u = i / (n - 1) - 0.5;
        p = [g[0] + lp.nt[0] * u * 0.09, g[1] + lp.nt[1] * u * 0.09];
      } else {
        // pain endings spread along the sole around the ball of the foot
        const u = kind === 'Ad' ? i / (n - 1) : (i + 0.5) / n;
        const a = lp.local.heel;
        const b = lp.local.toe;
        const off = kind === 'Ad' ? -0.012 : -0.035;
        const f = 0.25 + 0.6 * u;
        p = [a[0] + (b[0] - a[0]) * f + lp.dn[0] * off, a[1] + (b[1] - a[1]) * f + lp.dn[1] * off];
      }
      const sp = lp.S(p);
      c.x = sp[0];
      c.y = sp[1];
      c.r = 2 * Math.max(0.8, lay.s);
    }
  }

  // ---------------------------------------------------------------- drawing helpers
  function smoothClosed(pts) {
    const c = catmull(pts, true, 6);
    ctx.beginPath();
    ctx.moveTo(c[0][0], c[0][1]);
    for (let i = 1; i < c.length; i++) ctx.lineTo(c[i][0], c[i][1]);
    ctx.closePath();
  }

  function drawCord() {
    const { cx, cy, rw, rh } = lay;
    // white matter
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, TAU);
    ctx.fillStyle = colors['white-matter'];
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = colors['cord-edge'];
    ctx.stroke();
    // grey matter butterfly
    const left = GREY_L.map(([x, y]) => cord(x, y));
    const right = GREY_L.slice()
      .reverse()
      .map(([x, y]) => cord(-x, y));
    smoothClosed(left.concat(right.slice(1, -1)));
    ctx.fillStyle = colors['grey-matter'];
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(colors.mn, 0.25);
    ctx.stroke();
    // median septum, fissure, central canal
    ctx.strokeStyle = colors['cord-edge'];
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - rh);
    ctx.lineTo(cx, cy - rh * 0.2);
    ctx.moveTo(cx, cy + rh);
    ctx.lineTo(cx, cy + rh * 0.78);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, 3.2 * lay.s), 0, TAU);
    ctx.fillStyle = colors.bg;
    ctx.fill();
    ctx.stroke();
  }

  function band(pts, w, color, edge) {
    strokePoly(ctx, pts);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (edge) {
      ctx.lineWidth = w + 2;
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function drawNerves() {
    const w = lay.nerveW;
    const col = rgba(colors.nerve, 0.38);
    const edge = rgba(colors['nerve-edge'], 0.3);
    for (const side of ['L', 'R']) {
      const pre = `${side}.`;
      // trunks: draw each distinct section once (wide) and the fine endings thin
      const ia = paths[`${pre}IaQ`];
      const mq = paths[`${pre}MNQ`];
      const mh = paths[`${pre}MNH`];
      const ad = paths[`${pre}Ad`];
      if (!ia) continue;
      // spinal nerve to the leg
      band(ia.sections[1].pts, w, col, edge);
      band(ad.sections[1].pts, w, col, edge);
      // ventral roots
      band(mq.sections[0].pts, w * 0.55, col, edge);
      band(mh.sections[0].pts, w * 0.55, col, edge);
      // dorsal root
      band(ia.sections[0].pts.slice(Math.floor(ia.sections[0].pts.length * 0.35)), w * 0.65, col, edge);
      // inside the leg
      band(mq.sections[2].pts, w * 0.6, col, edge);
      band(ia.sections[2].pts, w * 0.4, col, null);
      band(paths[`${pre}IbQ`].sections[2].pts, w * 0.35, col, null);
      band(mh.sections[2].pts, w * 0.6, col, edge);
      band(paths[`${pre}IaH`].sections[2].pts, w * 0.4, col, null);
      band(paths[`${pre}IbH`].sections[2].pts, w * 0.35, col, null);
      band(ad.sections[2].pts, w * 0.6, col, edge);
      band(ad.sections[3].pts, w * 0.45, col, edge);
      // dorsal root ganglion
      const a = lay.anchors[side];
      ctx.beginPath();
      ctx.ellipse(a.DRG[0], a.DRG[1], 13 * lay.s + 4, 8 * lay.s + 3, side === 'L' ? 0.5 : -0.5, 0, TAU);
      ctx.fillStyle = rgba(colors.sens, 0.18 + 0.5 * (drgGlow[side] ?? 0));
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(colors.sens, 0.6);
      ctx.stroke();
      // the tract to the brain
      const pn = paths[`${pre}PN`];
      strokePoly(ctx, pn.sections[1].pts);
      ctx.lineWidth = Math.max(2, 3 * lay.s);
      ctx.strokeStyle = rgba(colors.tract, 0.28);
      ctx.stroke();
      strokePoly(ctx, pn.sections[0].pts);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(colors.tract, 0.35);
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const drgGlow = { L: 0, R: 0 };

  function lens(p0, p1, half, fill, stroke) {
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L;
    const ny = dx / L;
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.quadraticCurveTo(mx + nx * half * 2, my + ny * half * 2, p1[0], p1[1]);
    ctx.quadraticCurveTo(mx - nx * half * 2, my - ny * half * 2, p0[0], p0[1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function drawLeg(lp, frame) {
    const sc = lp.scr;
    const U = lp.U;
    const side = lp.side;
    const m = frame?.muscles ?? {};
    // limb outline: thigh, shank and foot as thick rounded strokes
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const limb = (pts, w) => {
      strokePoly(ctx, pts);
      ctx.lineWidth = w + 2;
      ctx.strokeStyle = colors['skin-edge'];
      ctx.stroke();
      ctx.lineWidth = w;
      ctx.strokeStyle = colors.skin;
      ctx.stroke();
    };
    limb([sc.hip, sc.knee], 0.3 * U);
    limb([sc.knee, sc.ankle], 0.2 * U);
    limb([sc.heel, sc.ankle, sc.instep, sc.toe], 0.11 * U);
    ctx.beginPath();
    ctx.arc(sc.knee[0], sc.knee[1], 0.15 * U, 0, TAU);
    ctx.fillStyle = colors.skin;
    ctx.fill();
    // muscles
    const muscle = (key, a, b, half) => {
      const mm = m[key] ?? { active: 0, force: 0, emg: 0 };
      const act = Math.min(1, mm.active * 3 + Math.min(1, Math.abs(mm.emg) / 1.5) * 0.6);
      const bulge = 1 + 0.35 * Math.min(1, mm.force / 400);
      lens(a, b, half * U * bulge, mix(colors.muscle, colors['muscle-hot'], act), rgba(colors['muscle-hot'], 0.25 + 0.5 * act));
    };
    muscle(`${side}.Q`, sc.q0, sc.q1, 0.06);
    muscle(`${side}.H`, sc.h0, sc.h1, 0.055);
    // tendons
    ctx.strokeStyle = colors.tendon;
    ctx.lineWidth = Math.max(2, 0.035 * U);
    strokePoly(ctx, [sc.q1, sc.patella, sc.tt]);
    ctx.stroke();
    strokePoly(ctx, [sc.h1, sc.hback, sc.hi]);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sc.patella[0], sc.patella[1], 0.045 * U, 0, TAU);
    ctx.fillStyle = colors.tendon;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors['skin-edge'];
    ctx.stroke();
    // spindles and tendon organs
    for (const [sp, along] of [
      [lp.local.spQ, lp.t],
      [lp.local.spH, lp.t],
    ]) {
      const a = lp.S([sp[0] - along[0] * 0.13, sp[1] - along[1] * 0.13]);
      const b = lp.S([sp[0] + along[0] * 0.13, sp[1] + along[1] * 0.13]);
      lens(a, b, 0.028 * U, rgba(colors.sens, 0.14), rgba(colors.sens, 0.7));
    }
    for (const g of [sc.gtoQ, sc.gtoH]) {
      ctx.beginPath();
      ctx.arc(g[0], g[1], 0.05 * U, 0, TAU);
      ctx.strokeStyle = rgba(colors.sens, 0.55);
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // a Taylor reflex hammer held by the examiner's hand, swinging like a
  // pendulum so that the broad end of its rubber head meets the patellar
  // tendon; drawn in the leg's own coordinates (x forward, y down)
  function drawHammer(frame) {
    const lp = pose.L;
    const t = frame?.t ?? 0;
    const tap = frame?.tap;
    const since = tap ? t - tap.t0 : Infinity;
    const loc = lp.local;
    const C = [(loc.patella[0] + loc.tt[0]) / 2 + 0.04, (loc.patella[1] + loc.tt[1]) / 2 + 0.02];
    const hl = 0.085;
    const Lh = 0.42;
    const hand = [C[0] + hl, C[1] - Lh];
    const REST = 0.75;
    let cock = REST;
    if (since >= 0 && since < 8) cock = 0;
    else if (since >= 8 && since < 70) cock = REST * (1 - (1 - (since - 8) / 62) ** 2);
    const d = [Math.sin(cock), Math.cos(cock)];
    const e = [-Math.cos(cock), Math.sin(cock)];
    const hc = [hand[0] + d[0] * Lh, hand[1] + d[1] * Lh];
    const P = (x, y) => lp.S([x, y]);
    const u = lp.U;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // forearm and fist
    const elbow = [hand[0] + 0.3, hand[1] - 0.32];
    const fa = P(...elbow);
    const fh = P(...hand);
    ctx.beginPath();
    ctx.moveTo(fa[0], fa[1]);
    ctx.lineTo(fh[0], fh[1]);
    ctx.lineWidth = 0.1 * u + 2;
    ctx.strokeStyle = colors['skin-edge'];
    ctx.stroke();
    ctx.lineWidth = 0.1 * u;
    ctx.strokeStyle = colors.skin;
    ctx.stroke();
    // handle
    const g0 = P(hand[0] - d[0] * 0.08, hand[1] - d[1] * 0.08);
    const g1 = P(...hc);
    ctx.beginPath();
    ctx.moveTo(g0[0], g0[1]);
    ctx.lineTo(g1[0], g1[1]);
    ctx.lineWidth = Math.max(2, 0.03 * u);
    ctx.strokeStyle = colors.muted;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(fh[0], fh[1], 0.06 * u, 0, TAU);
    ctx.fillStyle = colors.skin;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors['skin-edge'];
    ctx.stroke();
    // the rubber head: broad end toward the knee, pointed end away
    const at = (a, b) => P(hc[0] + e[0] * a + d[0] * b, hc[1] + e[1] * a + d[1] * b);
    const v1 = at(hl, -0.055);
    const v2 = at(hl, 0.055);
    const v3 = at(-hl, 0);
    ctx.beginPath();
    ctx.moveTo(v1[0], v1[1]);
    ctx.lineTo(v2[0], v2[1]);
    ctx.lineTo(v3[0], v3[1]);
    ctx.closePath();
    ctx.fillStyle = mix(colors.exc, colors.ink, 0.3);
    ctx.strokeStyle = mix(colors.exc, colors.ink, 0.3);
    ctx.lineWidth = Math.max(2, 0.025 * u);
    ctx.fill();
    ctx.stroke();
    if (since >= 0 && since < 8) {
      const c = P(C[0] - 0.02, C[1]);
      ctx.beginPath();
      ctx.arc(c[0], c[1], 0.09 * u, 0, TAU);
      ctx.strokeStyle = rgba(colors.exc, 0.6);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawProps(frame, layer) {
    const t = frame?.t ?? 0;
    if (scene === 'knee' && layer === 'under') {
      // the table under both thighs
      for (const side of ['L', 'R']) {
        const lp = pose[side];
        const a = lp.S([-0.35, 0.16]);
        const b = lp.S([0.86, 0.16]);
        const x0 = Math.min(a[0], b[0]);
        const x1 = Math.max(a[0], b[0]);
        ctx.fillStyle = rgba(colors.floor, 0.35);
        ctx.fillRect(x0, a[1], x1 - x0, 0.07 * lp.U);
        ctx.fillStyle = rgba(colors.floor, 0.6);
        ctx.fillRect(x0, a[1], x1 - x0, 2);
      }
    } else if (scene === 'knee') {
      drawHammer(frame);
    } else if (layer === 'under') {
      // the floor
      const y = pose.floorY;
      ctx.fillStyle = rgba(colors.floor, 0.5);
      ctx.fillRect(0, y, W, 2);
      ctx.fillStyle = rgba(colors.floor, 0.14);
      ctx.fillRect(0, y + 2, W, Math.min(16, H - y));
    } else {
      const y = pose.floorY;
      if (frame?.tack) {
        const lp = pose.L;
        const ball = lp.S([lp.local.ball[0], 0]);
        const bx = ball[0];
        const s = Math.max(0.8, lay.s);
        ctx.fillStyle = colors.sens;
        ctx.beginPath();
        ctx.ellipse(bx, y - 1, 9 * s, 2.5 * s, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = colors.muted;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx, y - 2);
        ctx.lineTo(bx, y - 10 * s);
        ctx.stroke();
        if (frame.tack.press > 0.05) {
          ctx.beginPath();
          ctx.arc(bx, y - 10 * s, 5 * s * frame.tack.press + 2, 0, TAU);
          ctx.fillStyle = rgba(colors.exc, 0.45 * frame.tack.press);
          ctx.fill();
        }
      }
    }
  }

  function drawBrain(frame) {
    const b = lay.brain;
    const firsts = frame?.firsts ?? {};
    const t = frame?.t ?? 0;
    const x = b.x - b.w / 2;
    const y = b.y - b.h / 2;
    ctx.beginPath();
    ctx.roundRect(x, y, b.w, b.h, b.h / 2);
    const felt1 = firsts['felt.first'];
    const felt2 = firsts['felt.second'];
    const hot = brainGlow;
    ctx.fillStyle = rgba(colors.tract, 0.1 + 0.4 * hot);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(colors.tract, 0.6);
    ctx.stroke();
    ctx.fillStyle = colors.ink;
    ctx.font = `600 ${Math.round(Math.max(11, 12.5 * Math.min(1.1, lay.s + 0.15)))}px ${fontBody()}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let label = 'Brain';
    if (felt2 !== undefined && t >= felt2) label = 'Burning pain felt';
    else if (felt1 !== undefined && t >= felt1) label = 'Ouch! Sharp pain felt';
    else if (firsts['thalamus.first'] !== undefined) label = 'Thalamus → cortex…';
    ctx.fillText(label, b.x, b.y + 0.5);
  }
  let brainGlow = 0;

  function fontBody() {
    return getComputedStyle(document.body).fontFamily || 'sans-serif';
  }

  function drawProjections(frame) {
    if (!statics) return;
    const syn = frame?.syn;
    const projs = statics.projections;
    for (let k = 0; k < projs.length; k++) {
      const p = projs[k];
      const from = poolInfo[p.from];
      const to = poolInfo[p.to];
      const a = from.type === 'afferent' ? cordS(from.side, TERMINAL[from.kind]) : cordS(from.side, POOL_POS[from.kind]);
      const b = cordS(to.side, POOL_POS[to.kind]);
      const act = syn ? 1 - Math.exp(-syn[k] / 2.5) : 0;
      let cxp;
      let cyp;
      if (from.side !== to.side) {
        cxp = lay.cx;
        cyp = lay.cy + lay.rh * 0.3;
      } else {
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const bend = (hash01(k) - 0.5) * 0.5;
        cxp = mx - dy * bend;
        cyp = my + dx * bend;
      }
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.quadraticCurveTo(cxp, cyp, b[0], b[1]);
      const col = p.inhib ? colors.inh : from.type === 'afferent' ? colors.sens : from.type === 'motor' ? colors.mn : colors.exc;
      ctx.strokeStyle = rgba(col, 0.07 + 0.75 * act);
      ctx.lineWidth = (0.8 + 2.2 * act) * Math.max(0.8, lay.s);
      ctx.stroke();
    }
  }

  function drawCells(frame, flashWin) {
    const V = frame?.V;
    const since = frame?.since;
    if (!V) return;
    for (const c of cells) {
      const v = V[c.g];
      const dv = baseReady ? v - base[c.g] : 0;
      const col = colors[c.cls];
      const sn = since[c.g];
      const lit = Math.max(0, Math.min(1, dv / 10));
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, TAU);
      ctx.fillStyle = rgba(col, 0.42 + 0.5 * lit);
      ctx.fill();
      if (dv < -0.8 && !c.receptor) {
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = rgba(colors.inh, Math.min(0.95, (-dv - 0.8) / 4));
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r + 1.6, 0, TAU);
        ctx.stroke();
      }
      if (sn < flashWin) {
        const a = 1 - sn / flashWin;
        const R = c.r * 4.2 + 3;
        ctx.globalAlpha = a;
        ctx.drawImage(sprites[c.cls], c.x - R, c.y - R, 2 * R, 2 * R);
        ctx.globalAlpha = 1;
      }
    }
    // probes
    probes.forEach((g, k) => {
      if (g < 0) return;
      const c = cells.find((x) => x.g === g);
      if (!c) return;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r + 4, 0, TAU);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = k === 0 ? colors['trace-a'] : colors['trace-b'];
      ctx.stroke();
      ctx.font = `600 ${Math.round(10 + 2 * Math.min(1, lay.s))}px ${fontMono()}`;
      ctx.fillStyle = k === 0 ? colors['trace-a'] : colors['trace-b'];
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(k === 0 ? 'A' : 'B', c.x + c.r + 6, c.y - c.r - 4);
    });
    if (hover >= 0) {
      const c = cells.find((x) => x.g === hover);
      if (c) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r + 3, 0, TAU);
        ctx.lineWidth = 1;
        ctx.strokeStyle = colors.ink;
        ctx.stroke();
      }
    }
  }

  function fontMono() {
    return "'JetBrains Mono', ui-monospace, Menlo, monospace";
  }

  function drawLabels() {
    const fs = labelSize();
    ctx.font = `500 ${fs}px ${fontMono()}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const q of labelBoxes) {
      if (q.leader) {
        const nx = Math.max(q.x, Math.min(q.ex, q.x + q.w));
        const ny = Math.max(q.y, Math.min(q.ey, q.y + q.h));
        ctx.beginPath();
        ctx.moveTo(q.ex, q.ey);
        ctx.lineTo(nx, ny);
        ctx.strokeStyle = rgba(colors.muted, 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = rgba(colors.panel, 0.8);
      ctx.beginPath();
      ctx.roundRect(q.x, q.y, q.w, q.h, 3);
      ctx.fill();
      ctx.fillStyle = colors.muted;
      ctx.fillText(q.text, q.x + 3, q.y + q.h / 2 + 0.5);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.faint;
    ctx.fillText('dorsal', lay.cx, lay.cy - lay.rh - 9);
    ctx.fillText('ventral', lay.cx, lay.cy + lay.rh + 10);
    // the halves of the cord and the legs
    ctx.font = `600 ${Math.round(Math.max(11, 12.5 * Math.min(1.1, lay.s + 0.1)))}px ${fontBody()}`;
    ctx.fillStyle = colors.muted;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('Left leg', 10, 10);
    ctx.textAlign = 'right';
    ctx.fillText('Right leg', W - 10, 10);
  }

  function drawSpikes(frame, tail) {
    const sp = frame?.spikes;
    if (!sp || !statics) return;
    const fibers = statics.fibers;
    const r = Math.max(2.4, 3.2 * lay.s);
    drgGlow.L *= 0.9;
    drgGlow.R *= 0.9;
    for (let k = 0; k < sp.length; k += 3) {
      const fi = sp[k];
      const f = sp[k + 1];
      const dir = sp[k + 2];
      const fb = fibers[fi];
      const path = paths[fb.pool];
      if (!path) continue;
      const d = poolInfo[fb.pool];
      const cls = classOf(d);
      const p = pointAt(path, f);
      const lane = (hash01(fi * 3.7) - 0.5) * lay.nerveW * 0.8;
      const x = p.x + p.nx * lane;
      const y = p.y + p.ny * lane;
      const col = colors[cls];
      // a short tail behind the spike, along the fiber
      const back = pointAt(path, f - dir * (tail / Math.max(1, p.pxPerF)));
      ctx.beginPath();
      ctx.moveTo(back.x + back.nx * lane, back.y + back.ny * lane);
      ctx.lineTo(x, y);
      ctx.strokeStyle = rgba(col, 0.5);
      ctx.lineWidth = r * 1.1;
      ctx.lineCap = 'round';
      ctx.stroke();
      const G = r * 3.2;
      ctx.globalAlpha = 0.55;
      ctx.drawImage(sprites[cls], x - G, y - G, 2 * G, 2 * G);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      if (dir < 0 && d.type === 'motor') {
        // running backwards (antidromic): drawn as a ring
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = col;
        ctx.fillStyle = colors.panel;
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = col;
        ctx.fill();
      }
      if (d.type === 'afferent' && Math.abs(f - path.sections[1].from / path.total) < 0.01) drgGlow[d.side] = 1;
      if (d.type === 'tract' && f > 0.97) brainGlow = 1;
    }
    brainGlow *= 0.93;
  }

  // ---------------------------------------------------------------- public
  function updateBaseline(frame) {
    const V = frame?.V;
    if (!V) return;
    if (!baseReady || lastT === null || frame.t < lastT) {
      for (let g = 0; g < V.length; g++) base[g] = V[g];
      baseReady = true;
    } else {
      const dt = frame.t - lastT;
      const k = 1 - Math.exp(-dt / 25);
      for (let g = 0; g < V.length; g++) {
        // spikes and big swings move the mean only slowly
        const v = Math.max(base[g] - 15, Math.min(base[g] + 15, V[g]));
        base[g] += (v - base[g]) * k;
      }
    }
    lastT = frame.t;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(280, Math.round(rect.width));
    const wide = cssW >= 700;
    // on a phone the seated legs need less height than the standing ones
    const cssH = wide ? Math.round(Math.min(cssW * 0.58, 660)) : Math.round(cssW * (scene === 'knee' ? 1.26 : 1.62));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.height = `${cssH}px`;
    W = cssW;
    H = cssH;
    layout();
  }

  let lastFrame = null;

  function draw(frame, view = {}) {
    if (frame) lastFrame = frame;
    frame = lastFrame;
    if (!lay || !statics) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = colors.panel;
    ctx.fillRect(0, 0, W, H);
    pose.L = legPose('L', frame);
    pose.R = legPose('R', frame);
    buildPaths();
    placeReceptors();
    if (frame && view.fresh) updateBaseline(frame);
    drawProps(frame, 'under');
    drawLeg(pose.L, frame);
    drawLeg(pose.R, frame);
    drawProps(frame, 'over');
    drawCord();
    drawNerves();
    drawProjections(frame);
    drawBrain(frame);
    drawCells(frame, view.flashWin ?? 0.6);
    drawSpikes(frame, view.tail ?? 10);
    drawLabels();
  }

  function pick(x, y, radius = 14) {
    let best = -1;
    let bd = radius * radius;
    for (const c of cells) {
      const d = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = c.g;
      }
    }
    return best;
  }

  function cellAt(g) {
    return cells.find((c) => c.g === g) ?? null;
  }

  return {
    setColors(c) {
      colors = c;
      makeSprites();
      draw(null);
    },
    setStatics(s) {
      statics = s;
      poolInfo = {};
      for (const d of s.pools) poolInfo[d.id] = d;
      baseReady = false;
      lastT = null;
      if (lay) placeCells();
    },
    setScene(s) {
      scene = s;
      baseReady = false;
      lastT = null;
      if (lay && !lay.wide) resize();
      else if (lay) placeLabels();
    },
    setProbes(p) {
      probes = p.slice();
    },
    setHover(g) {
      hover = g;
    },
    resetBaseline() {
      baseReady = false;
      lastT = null;
    },
    resize,
    draw,
    pick,
    cellAt,
    get size() {
      return { W, H };
    },
  };
}
