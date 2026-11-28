// Standard runs of the model, used by the Validation checks, the Lab's
// sweeps and the tests. Each returns plain numbers, timed from the moment of
// the tap, tack or shock.

import { createSim, DT } from './engine.js';

// long enough for the spindle endings, which all start firing together when
// the model is built, to fall out of step
const SETTLE = 60;

// the seed used when a run's settings name none (tools/seeds.mjs repeats the
// Validation checks with other seeds)
let defaultSeed = null;
export function useSeed(seed) {
  defaultSeed = seed;
}

// a fresh trial: same cells as the seed gives, settled at rest. quiet lists
// sensory pools whose nerve is cut close to their sense organs, as an
// experimenter does for a clean recording: the endings' own spikes never
// reach the cord, but a shock to the nerve still sends a volley.
function start(settings, quiet = []) {
  const sim = createSim(defaultSeed !== null && settings.seed === undefined ? { ...settings, seed: defaultSeed } : settings);
  if (quiet.length) {
    const fired = sim.cellFired.bind(sim);
    sim.cellFired = (P, i, t) => {
      if (!quiet.includes(P.id)) fired(P, i, t);
    };
  }
  sim.run(SETTLE);
  return sim;
}

// Spikes of the cord's cells and arrivals of sensory fibers, recorded by
// wrapping the engine's own handlers.
function record(sim) {
  const rec = { spikes: {}, arrivals: {} };
  const fired = sim.cellFired.bind(sim);
  sim.cellFired = (P, i, t) => {
    (rec.spikes[P.id] ??= []).push([t, i]);
    fired(P, i, t);
  };
  const arrives = sim.afferentArrives.bind(sim);
  sim.afferentArrives = (P, i, t) => {
    (rec.arrivals[P.id] ??= []).push([t, i]);
    arrives(P, i, t);
  };
  return rec;
}

function relFirsts(sim, t0) {
  const out = {};
  for (const [k, v] of Object.entries(sim.firsts)) out[k] = v - t0;
  return out;
}

// mean membrane potential of the first `upto` cells of a pool (for motor
// pools these are the smallest)
function meanV(P, pool, upto = P.n) {
  const v = P.meta.type === 'motor' ? pool.vs : pool.v;
  const n = Math.min(P.n, upto);
  let s = 0;
  for (let i = 0; i < n; i++) s += v[i];
  return s / n;
}

function peakToPeak(arr, i0, i1) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = Math.max(0, i0); i < Math.min(arr.length, i1); i++) {
    if (arr[i] < lo) lo = arr[i];
    if (arr[i] > hi) hi = arr[i];
  }
  return Number.isFinite(lo) ? hi - lo : 0;
}

// count the distinct cells of a pool that fired after t0, and all spikes
function countSpikes(rec, id, t0, t1 = Infinity) {
  const list = (rec.spikes[id] ?? []).filter(([t]) => t >= t0 && t < t1);
  const cells = new Set(list.map(([, i]) => i));
  return { cells: [...cells].sort((a, b) => a - b), spikes: list.length, times: list };
}

// ---------------------------------------------------------------- knee jerk
// Synaptic delay: from a sensory spike reaching the cord to its transmitter
// acting on a motor neuron (conduction in the terminal branch plus release),
// averaged over the contacts of the first spikes after the tap.
function watchRelease(sim, key) {
  const delays = [];
  const release = sim.release.bind(sim);
  const push = sim.queue.push.bind(sim.queue);
  let now = null;
  sim.queue.push = (time, ev) => {
    if (now !== null && ev.type === 'syn' && ev.c.key === key) delays.push(time - now);
    push(time, ev);
  };
  sim.release = (P, i, t) => {
    now = t;
    release(P, i, t);
    now = null;
  };
  return delays;
}

export function kneeJerk(settings = {}, { strength = 3, ms = 450, trace = 40 } = {}) {
  const sim = start({ ...settings, scene: 'knee' });
  const rec = record(sim);
  const P = sim.pools;
  // the mean membrane potential of the left quadriceps motor neurons (for
  // the EPSP) and of the five smallest hamstring motor neurons (for the
  // IPSP), from 5 ms before the tap
  const pre = 5;
  const n = Math.round((pre + trace) / DT);
  const mq = new Float32Array(n);
  const mh = new Float32Array(n);
  // and each of those five on its own, so a trace with a spike can be left out
  const hs = Array.from({ length: 5 }, () => new Float32Array(n));
  const sample = (j) => {
    mq[j] = meanV(P['L.MNQ'], P['L.MNQ'].pool);
    mh[j] = meanV(P['L.MNH'], P['L.MNH'].pool, 5);
    const vs = P['L.MNH'].pool.vs;
    for (let c = 0; c < 5; c++) hs[c][j] = vs[c];
  };
  const emg = new Float32Array(Math.round(ms / DT));
  for (let k = 0; k < Math.round(pre / DT); k++) {
    sim.step();
    sample(k);
  }
  sim.hitTendon(strength);
  const t0 = sim.t;
  const delays = watchRelease(sim, 'L.IaQ>L.MNQ');
  let peak = 0;
  let peakAt = 0;
  const steps = Math.round(ms / DT);
  for (let k = 0; k < steps; k++) {
    sim.step();
    const j = k + Math.round(pre / DT);
    if (j < n) sample(j);
    emg[k] = sim.muscles['L.Q'].emg;
    const ang = (sim.legs.L.phi * 180) / Math.PI;
    if (ang > peak) {
      peak = ang;
      peakAt = sim.t - t0;
    }
  }
  const arrivals = (rec.arrivals['L.IaQ'] ?? []).filter(([t]) => t >= t0).map(([t]) => t - t0);
  const firstArrival = arrivals.length ? Math.min(...arrivals) : null;
  const mnq = countSpikes(rec, 'L.MNQ', t0, t0 + 30);
  const mnh = countSpikes(rec, 'L.MNH', t0, t0 + 30);
  const first = delays.slice(0, 60);
  return {
    firsts: relFirsts(sim, t0),
    firstArrival,
    synapticDelay: first.length ? first.reduce((a, b) => a + b, 0) / first.length : null,
    emgLatency: sim.firsts['emg.L.Q'] !== undefined ? sim.firsts['emg.L.Q'] - t0 : null,
    emgPP: peakToPeak(emg, 0, emg.length),
    kick: peak,
    kickAt: peakAt,
    mnqCells: mnq.cells,
    mnqSpikes: mnq.spikes,
    mnhCells: mnh.cells,
    mnhSpikes: mnh.spikes,
    rc: countSpikes(rec, 'L.RCQ', t0, t0 + 40).spikes,
    iain: countSpikes(rec, 'L.IaINQ', t0, t0 + 30).spikes,
    traces: { pre, dt: DT, mq, mh, hs },
    // spikes of the hamstring spindles reaching the cord, ms from the tap
    // (the resting discharge: each one gives the hamstring motor neurons an
    // EPSP that has nothing to do with the tap)
    iaH: (rec.arrivals['L.IaH'] ?? []).map(([t]) => t - t0),
  };
}

// One trial of the inhibition measurement, done as in the cat experiments:
// the spindle nerves of both muscles are cut, and a shock to the quadriceps
// nerve just strong enough to fire all its Ia fibers but no motor axon sends
// one volley that reaches the cord all at once. With only 12 fibers per
// muscle, each resting spindle spike would give an EPSP of a few mV and blur
// an IPSP of one or two. Returns the mean potential of the quadriceps motor
// neurons and each of the five smallest hamstring motor neurons, from 5 ms
// before the shock.
function volleyTrial(settings, ms = 20) {
  const sim = start({ ...settings, scene: 'knee' }, ['L.IaQ', 'L.IaH']);
  const rec = record(sim);
  const P = sim.pools;
  const pre = 5;
  const n = Math.round((pre + ms) / DT);
  const mq = new Float32Array(n);
  const hs = Array.from({ length: 5 }, () => new Float32Array(n));
  const th = sim.shockThresholds();
  const mA = Math.min(1.02 * Math.max(...th.IaQ), 0.98 * Math.min(...th.MNQ));
  let t0 = null;
  for (let j = 0; j < n; j++) {
    if (j === Math.round(pre / DT)) {
      sim.shockNerve(mA);
      t0 = sim.t;
    }
    sim.step();
    mq[j] = meanV(P['L.MNQ'], P['L.MNQ'].pool);
    const vs = P['L.MNH'].pool.vs;
    for (let c = 0; c < 5; c++) hs[c][j] = vs[c];
  }
  const arrivals = (rec.arrivals['L.IaQ'] ?? []).filter(([t]) => t >= t0).map(([t]) => t - t0);
  return { pre, mq, hs, arrival: arrivals.length ? Math.min(...arrivals) : null };
}

// Reciprocal inhibition: the EPSP of the quadriceps motor neurons and, a
// synapse later, the IPSP of the hamstring motor neurons.
export async function reciprocal(settings = {}, { trials = 12 } = {}) {
  // The EPSP is read from the mean of all quadriceps motor neurons, averaged
  // over trials. The IPSP is read from the five smallest hamstring motor
  // neurons: their mean in each trial (leaving out a cell that fired), then
  // the median over trials.
  let mq = null;
  const per = [];
  let pre = 5;
  let arrival = 0;
  for (let k = 0; k < trials; k++) {
    const r = volleyTrial({ ...settings, trial: 101 + k });
    pre = r.pre;
    arrival += (r.arrival ?? 3.5) / trials;
    if (!mq) mq = new Float64Array(r.mq.length);
    for (let i = 0; i < mq.length; i++) mq[i] += r.mq[i] / trials;
    const sum = new Float64Array(mq.length);
    let cells = 0;
    for (const h of r.hs) {
      let top = -Infinity;
      for (let i = 0; i < h.length; i++) if (h[i] > top) top = h[i];
      if (top > -50) continue;
      for (let i = 0; i < sum.length; i++) sum[i] += h[i];
      cells += 1;
    }
    if (cells) per.push(sum.map((x) => x / cells));
    await new Promise((res) => setTimeout(res, 0));
  }
  if (!per.length) return { epspOnset: null, ipspOnset: null, ipspDelay: null, ipspDepth: 0, trials: 0 };
  const mh = new Float64Array(mq.length);
  const col = new Float64Array(per.length);
  for (let i = 0; i < mh.length; i++) {
    for (let k = 0; k < per.length; k++) col[k] = per[k][i];
    col.sort();
    const m = col.length >> 1;
    mh[i] = col.length % 2 ? col[m] : (col[m - 1] + col[m]) / 2;
  }
  const mean = (a, from, to) => {
    let s = 0;
    for (let i = from; i < to; i++) s += a[i];
    return s / Math.max(1, to - from);
  };
  // baselines: the 3 ms before the Ia volley reaches the cord
  const i1 = Math.round((pre + arrival - 0.5) / DT);
  const i0 = Math.max(0, i1 - Math.round(3 / DT));
  const bq = mean(mq, i0, i1);
  const bh = mean(mh, i0, i1);
  const spread = (a, b) => {
    let s = 0;
    for (let i = i0; i < i1; i++) s += (a[i] - b) ** 2;
    return Math.sqrt(s / Math.max(1, i1 - i0));
  };
  // onset thresholds: three times the baseline noise, at least 0.1 mV
  const thq = Math.max(0.1, 3 * spread(mq, bq));
  const th = Math.max(0.1, 3 * spread(mh, bh));
  // EPSP onset: the 0.3 ms running mean rises above its baseline by the
  // threshold. IPSP onset: at least 0.2 ms later, the hamstring mean falls
  // below its baseline by the threshold and stays down for half a millisecond.
  const w = Math.round(0.3 / DT);
  let epsp = null;
  for (let i = i1 + w; i < mq.length; i++) {
    if (mean(mq, i - w, i) - bq > thq) {
      epsp = (i - w / 2) * DT - pre;
      break;
    }
  }
  let ipsp = null;
  if (epsp !== null) {
    const hold = Math.round(0.5 / DT);
    for (let i = Math.round((pre + epsp + 0.2) / DT) + w; i + hold < mh.length; i++) {
      if (mean(mh, i - w, i) - bh >= -th) continue;
      let stays = true;
      for (let j = i; j < i + hold; j++) {
        if (mh[j] - bh > -th / 2) {
          stays = false;
          break;
        }
      }
      if (stays) {
        ipsp = (i - w / 2) * DT - pre;
        break;
      }
    }
  }
  // depth: the mean hamstring potential 1 to 5 ms after the EPSP began,
  // below its baseline
  let depth = 0;
  if (epsp !== null) depth = bh - mean(mh, Math.round((pre + epsp + 1) / DT), Math.round((pre + epsp + 5) / DT));
  return { epspOnset: epsp, ipspOnset: ipsp, ipspDelay: epsp !== null && ipsp !== null ? ipsp - epsp : null, ipspDepth: depth, trials: per.length };
}

// ---------------------------------------------------------------- tack
export function tack(settings = {}, { ms = 1800 } = {}) {
  const sim = start({ ...settings, scene: 'tack' });
  const rec = record(sim);
  sim.stepOnTack();
  const t0 = sim.t;
  let maxFlexL = 0;
  let maxFlexR = 0;
  let minFlexR = 0;
  const steps = Math.round(ms / DT);
  for (let k = 0; k < steps; k++) {
    sim.step();
    maxFlexL = Math.max(maxFlexL, sim.legs.L.flex);
    maxFlexR = Math.max(maxFlexR, sim.legs.R.flex);
    minFlexR = Math.min(minFlexR, sim.legs.R.flex);
  }
  const f = relFirsts(sim, t0);
  return {
    firsts: f,
    maxFlexL: (maxFlexL * 180) / Math.PI,
    maxFlexR: (maxFlexR * 180) / Math.PI,
    lifted: !!sim.legs.L.lifted,
    mnhSpikes: countSpikes(rec, 'L.MNH', t0).spikes,
    rmnqSpikes: countSpikes(rec, 'R.MNQ', t0).spikes,
    lmnqSpikes: countSpikes(rec, 'L.MNQ', t0, t0 + 400).spikes,
  };
}

// ---------------------------------------------------------------- nerve shock
// One shock to the femoral nerve. The EMG of the quadriceps shows the direct
// M-wave (motor axons fired by the shock) and, later, the H-reflex (Ia fibers
// fired by the shock exciting the motor neurons in the cord).
export const M_WINDOW = [2, 13.5];
export const H_WINDOW = [14, 30];

export function shock(settings = {}, { mA = 2, ms = 40 } = {}) {
  const sim = start({ ...settings, scene: 'knee' });
  const rec = record(sim);
  const count = sim.shockNerve(mA);
  const t0 = sim.t;
  const steps = Math.round(ms / DT);
  const emg = new Float32Array(steps);
  for (let k = 0; k < steps; k++) {
    sim.step();
    emg[k] = sim.muscles['L.Q'].emg;
  }
  const iw = (w) => [Math.round(w[0] / DT), Math.round(w[1] / DT)];
  const [m0, m1] = iw(M_WINDOW);
  const [h0, h1] = iw(H_WINDOW);
  // latency: first deflection above 0.05 mV in each window
  const onset = (i0, i1) => {
    for (let i = i0; i < i1; i++) if (Math.abs(emg[i]) > 0.05) return i * DT;
    return null;
  };
  // Renshaw cells' fastest firing after the shock
  const rc = (rec.spikes['L.RCQ'] ?? []).filter(([t]) => t >= t0);
  let fastest = 0;
  const byCell = {};
  for (const [t, i] of rc) (byCell[i] ??= []).push(t);
  for (const ts of Object.values(byCell)) for (let k = 1; k < ts.length; k++) fastest = Math.max(fastest, 1000 / (ts[k] - ts[k - 1]));
  return {
    mA,
    count,
    M: peakToPeak(emg, m0, m1),
    H: peakToPeak(emg, h0, h1),
    mLatency: onset(m0, m1),
    hLatency: onset(h0, h1),
    reflexMN: countSpikes(rec, 'L.MNQ', t0 + 3, t0 + 20).cells,
    rcSpikes: rc.length,
    rcFastest: fastest,
    emg: Array.from(emg.filter((_, i) => i % 10 === 0)),
  };
}

// the recruitment curve: H and M against shock strength
export async function hmCurve(settings = {}, levels = [1.4, 1.6, 1.8, 2.0, 2.2, 2.5, 2.8, 3.2, 3.8, 4.6, 5.6], onProgress, cancelled) {
  const out = [];
  for (let k = 0; k < levels.length; k++) {
    if (cancelled?.()) break;
    const r = shock(settings, { mA: levels[k] });
    out.push({ mA: r.mA, M: r.M, H: r.H, mLatency: r.mLatency, hLatency: r.hLatency, nMotor: r.count.MNQ, nIa: r.count.IaQ });
    onProgress?.({ done: k + 1, total: levels.length, last: out[out.length - 1] });
    await new Promise((res) => setTimeout(res, 0));
  }
  return out;
}

// conduction speed (m/s) of each fiber kind in the thigh, from the cable
// model at the run's settings
export function speeds(settings = {}) {
  const sim = createSim(defaultSeed !== null && settings.seed === undefined ? { ...settings, seed: defaultSeed } : settings);
  const mean = (id, seg) => {
    const P = sim.pools[id];
    let s = 0;
    for (const f of P.fiber) s += f.segments[seg].cv;
    return s / P.n;
  };
  return {
    Ia: mean('L.IaQ', 2),
    Ib: mean('L.IbQ', 2),
    motor: mean('L.MNQ', 2),
    Ad: mean('L.Ad', 2),
    C: mean('L.C', 2),
    tract: mean('L.PN', 0),
  };
}
