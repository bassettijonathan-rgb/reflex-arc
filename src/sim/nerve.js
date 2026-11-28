// Spikes travelling along the full length of nerve fibers.
//
// Each fiber is a chain of stretches (in the limb, in the spinal root,
// inside the cord) with the conduction speed the cable model gives for its
// diameter at that stretch's temperature. A spike is a point moving along
// the fiber in "conduction time" coordinates, so its position at any moment
// is exact. Two spikes running into each other from opposite ends cancel,
// because each finds the membrane ahead of it still refractory from the
// other: the collision that the H-reflex test relies on. A new spike cannot
// start where another passed less than a refractory period ago.

import { conductionVelocity } from './mrg.js';
import { conductionVelocityC } from './cfiber.js';

// ---------------------------------------------------------------- speed tables
const GRID = [1.5, 2, 3, 4, 5, 5.7, 7.3, 8.7, 10, 11.5, 12.8, 14, 15, 16, 17.5];
const cache = new Map();

function key(...xs) {
  return xs.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x)).join('|');
}

// conduction speed (m/s) of a myelinated fiber; 0 when it cannot conduct
export function myelinatedCV(D, celsius, myelin = 1) {
  const k = key('m', celsius, myelin);
  let tab = cache.get(k);
  if (!tab) {
    tab = GRID.map((d) => {
      const r = conductionVelocity({ fiberD: d, celsius, myelin, tEnd: 8, dt: 0.005 });
      return r.cv ?? 0;
    });
    cache.set(k, tab);
  }
  if (D <= GRID[0]) return tab[0] * (D / GRID[0]);
  for (let i = 0; i < GRID.length - 1; i++) {
    if (D <= GRID[i + 1]) {
      const a = tab[i];
      const b = tab[i + 1];
      if (a === 0 || b === 0) return D - GRID[i] < GRID[i + 1] - D ? a : b;
      return a + ((b - a) * (D - GRID[i])) / (GRID[i + 1] - GRID[i]);
    }
  }
  const n = GRID.length;
  return tab[n - 1] + ((tab[n - 1] - tab[n - 2]) * (D - GRID[n - 1])) / (GRID[n - 1] - GRID[n - 2]);
}

export function unmyelinatedCV(d, celsius) {
  const k = key('c', d, celsius);
  let v = cache.get(k);
  if (v === undefined) {
    v = conductionVelocityC({ d, celsius, length: 3000, seg: 15 }).cv ?? 0;
    cache.set(k, v);
  }
  return v;
}

// absolute refractory period of transmission (ms) for a myelinated fiber:
// the shortest interval at which a second spike still gets through
export function refractoryPeriod(D, celsius, myelin = 1) {
  const k = key('rp', D, celsius, myelin);
  const hit = cache.get(k);
  if (hit !== undefined) return hit;
  let lo = 0.2;
  let hi = 5;
  for (let it = 0; it < 9; it++) {
    const mid = (lo + hi) / 2;
    if (pairPasses(D, celsius, myelin, mid)) hi = mid;
    else lo = mid;
  }
  cache.set(k, hi);
  return hi;
}

import { MyelinatedFiber } from './mrg.js';

function pairPasses(D, celsius, myelin, interval) {
  const f = new MyelinatedFiber({ fiberD: D, nodes: 15, celsius, myelin, dt: 0.005 });
  const stim = f.nodeIdx[1];
  const far = 12;
  let count = 0;
  let last = -1;
  const tEnd = interval + 3;
  while (f.t < tEnd) {
    const t = f.t;
    f.iinj[stim] = t < 0.1 || (t >= interval && t < interval + 0.1) ? 8 : 0;
    f.step();
    if (f.cross[far] > 0 && f.cross[far] !== last) {
      last = f.cross[far];
      count++;
    }
  }
  return count >= 2;
}

// Electrical stimulation through the skin: threshold (mA) of a 1 ms
// cathodic pulse from a point electrode at the reference depth STIM_DEPTH
// (mm) above a fiber of diameter D, in tissue of resistivity 3 Ω m. The
// same cable model decides when the fiber fires. Thicker fibers have longer
// internodes, feel a bigger voltage difference along them and fire first.
export const STIM_DEPTH = 8;
const STIM_GRID = [8, 9, 10, 11, 12, 13, 14, 15, 16];
const RHO = 3000; // Ω mm

function shockFires(D, celsius, myelin, mA, nap = 1) {
  const f = new MyelinatedFiber({ fiberD: D, nodes: 31, celsius, myelin, gNapScale: nap, dt: 0.01 });
  const x0 = f.x[f.nodeIdx[15]];
  const shape = new Float64Array(f.n);
  for (let i = 0; i < f.n; i++) {
    const dx = (f.x[i] - x0) / 1000;
    shape[i] = -((RHO * 1e-3) / (4 * Math.PI * Math.sqrt(STIM_DEPTH * STIM_DEPTH + dx * dx))) * 1000; // mV per mA
  }
  while (f.t < 4) {
    const on = f.t < 1;
    for (let i = 0; i < f.n; i++) f.eext[i] = on ? shape[i] * mA : 0;
    f.step();
    if (f.cross[4] > 0 || f.cross[26] > 0) return true;
  }
  return false;
}

export function stimThresholdAt(D, celsius, myelin = 1, nap = 1) {
  const k = key('st', D, celsius, myelin, nap);
  const hit = cache.get(k);
  if (hit !== undefined) return hit;
  let lo = 0;
  let hi = 2;
  while (!shockFires(D, celsius, myelin, hi, nap)) {
    lo = hi;
    hi *= 2;
    if (hi > 1000) {
      cache.set(k, Infinity);
      return Infinity;
    }
  }
  for (let it = 0; it < 9; it++) {
    const mid = (lo + hi) / 2;
    if (shockFires(D, celsius, myelin, mid, nap)) hi = mid;
    else lo = mid;
  }
  cache.set(k, hi);
  return hi;
}

// threshold (mA) for a fiber of diameter D at depth h (mm): interpolated on
// a grid of diameters; deeper fibers need more current (about h^2.1 at
// these distances, from the same model). nap scales the nodes' persistent
// sodium: sensory axons carry more of it than motor axons (Bostock &
// Rothwell 1997), which lowers their threshold for long pulses.
export function stimThreshold(D, h, celsius, myelin = 1, nap = 1) {
  const g = STIM_GRID;
  const Dc = Math.min(g[g.length - 1], Math.max(g[0], D));
  let i = 0;
  while (i < g.length - 2 && Dc > g[i + 1]) i++;
  const a = stimThresholdAt(g[i], celsius, myelin, nap);
  const b = stimThresholdAt(g[i + 1], celsius, myelin, nap);
  const f = (Dc - g[i]) / (g[i + 1] - g[i]);
  const th = Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * f);
  return th * (h / STIM_DEPTH) ** 2.1;
}

export function clearSpeedCache() {
  cache.clear();
}

// ---------------------------------------------------------------- one fiber
// segments: [{ length (m), cv (m/s) }] from the proximal end (cell body or
// spinal cord) to the distal end (muscle or skin)
export class Fiber {
  constructor({ id, segments, refractory = 0.8, onProximal, onDistal }) {
    this.id = id;
    this.spikes = []; // { tau, dir, born }  dir +1 runs distally
    this.onProximal = onProximal; // (t) => void, a spike arrives at the proximal end
    this.onDistal = onDistal;
    this.refractory = refractory;
    this.setSegments(segments);
    this.passes = []; // recent passages through stimulation points
  }

  setSegments(segments) {
    this.segments = segments;
    // conduction time of each stretch, ms; a blocked stretch (cv 0) stops
    // every spike that reaches it
    this.cum = [0];
    this.blockedAt = -1;
    let total = 0;
    let length = 0;
    this.cumLength = [0];
    segments.forEach((s, i) => {
      const time = s.cv > 0 ? (s.length / s.cv) * 1000 : Infinity;
      if (s.cv <= 0 && this.blockedAt < 0) this.blockedAt = i;
      total += time;
      length += s.length;
      this.cum.push(total);
      this.cumLength.push(length);
    });
    this.total = total;
    this.length = length;
  }

  // conduction time from the proximal end to a point at distance x (m)
  tauAt(x) {
    let acc = 0;
    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      if (x <= this.cumLength[i + 1] + 1e-12) {
        return acc + (s.cv > 0 ? ((x - this.cumLength[i]) / s.cv) * 1000 : Infinity);
      }
      acc = this.cum[i + 1];
    }
    return acc;
  }

  // distance from the proximal end (m) of a point at conduction time tau
  xAt(tau) {
    for (let i = 0; i < this.segments.length; i++) {
      if (tau <= this.cum[i + 1]) {
        const s = this.segments[i];
        return this.cumLength[i] + ((tau - this.cum[i]) * s.cv) / 1000;
      }
    }
    return this.length;
  }

  // start a spike at distance x (m) going dir (+1 distal, -1 proximal).
  // Returns false when the membrane there is still refractory.
  start(t, x, dir) {
    const tau = this.tauAt(x);
    if (!Number.isFinite(tau)) return false;
    for (const s of this.spikes) {
      if (Math.abs(s.tau - tau) < this.refractory) return false;
    }
    const last = this.lastPassAt(tau, t);
    if (last !== null && t - last < this.refractory) return false;
    this.spikes.push({ tau, dir, born: t });
    return true;
  }

  // a spike that passed tau earlier, if we know of it
  lastPassAt(tau, t) {
    let best = null;
    for (const p of this.passes) {
      if (Math.abs(p.tau - tau) < 1e-9 && (best === null || p.t > best)) best = p.t;
    }
    return best;
  }

  // both directions from a stimulation point: returns how many started
  stimulate(t, x) {
    const tau = this.tauAt(x);
    if (!Number.isFinite(tau)) return 0;
    for (const s of this.spikes) if (Math.abs(s.tau - tau) < this.refractory) return 0;
    this.passes.push({ tau, t });
    if (this.passes.length > 8) this.passes.shift();
    this.spikes.push({ tau, dir: 1, born: t });
    this.spikes.push({ tau, dir: -1, born: t });
    return 2;
  }

  step(t, dt) {
    const sp = this.spikes;
    if (sp.length === 0) return;
    for (const s of sp) s.tau += s.dir * dt;
    // collisions: a distal-running spike meets a proximal-running one
    if (sp.length > 1) {
      for (let i = 0; i < sp.length; i++) {
        const a = sp[i];
        if (a.dead || a.dir !== 1) continue;
        for (let j = 0; j < sp.length; j++) {
          const b = sp[j];
          if (b.dead || b.dir !== -1) continue;
          // they were approaching before this step and have now met (two
          // spikes born at one point run apart and do not meet)
          if (a.tau >= b.tau && a.tau - dt < b.tau + dt - 1e-9) {
            a.dead = true;
            b.dead = true;
            this.collisions = (this.collisions ?? 0) + 1;
            break;
          }
        }
      }
    }
    for (const s of sp) {
      if (s.dead) continue;
      // conduction block
      if (this.blockedAt >= 0) {
        const lo = this.cum[this.blockedAt];
        if ((s.dir === 1 && s.tau >= lo) || (s.dir === -1 && !Number.isFinite(s.tau))) s.dead = true;
      }
      if (s.dead) continue;
      if (s.dir === -1 && s.tau <= 0) {
        s.dead = true;
        this.onProximal?.(t + s.tau);
      } else if (s.dir === 1 && s.tau >= this.total) {
        s.dead = true;
        this.onDistal?.(t - (s.tau - this.total));
      }
    }
    if (sp.some((s) => s.dead)) this.spikes = sp.filter((s) => !s.dead);
  }

  // fractions along the fiber (0 proximal, 1 distal) of the spikes now
  positions() {
    return this.spikes.map((s) => ({ f: this.xAt(Math.max(0, Math.min(this.total, s.tau))) / this.length, dir: s.dir }));
  }
}
