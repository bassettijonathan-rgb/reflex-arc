// The simulation behind a message interface, so the page can run it in a
// Web Worker or, if the browser refuses one, on the page itself. The page
// asks it to advance by some milliseconds of simulated time; it answers with
// a frame: every cell's membrane potential, the spikes on every nerve fiber,
// the muscles and legs, what happened, and fine-grained traces for the
// oscilloscope.

import { createSim, DT } from './engine.js';

// ms of rest before anything happens: the spindle endings, which all start
// firing together when the model is built, fall out of step
export const SETTLE = 60;

// what the page needs to draw the cord, nerves and body once
export function describe(sim) {
  let offset = 0;
  const pools = sim.poolList.map((P) => {
    const d = {
      id: P.id,
      side: P.side,
      kind: P.kind,
      n: P.n,
      offset,
      type: P.meta.type,
      sign: P.meta.sign,
      label: P.meta.label,
      short: P.meta.short,
      tx: P.meta.tx,
      D: P.D ? Array.from(P.D, (x) => Math.round(x * 100) / 100) : null,
    };
    offset += P.n;
    return d;
  });
  const fibers = sim.fibers.map((f) => ({
    pool: f.pool.id,
    i: f.index,
    length: f.length,
    path: f.path.map((s) => ({ name: s.name, length: s.length, temp: s.temp })),
    cv: f.segments.map((s) => Math.round(s.cv * 10) / 10),
  }));
  const projections = Object.entries(sim.projStats).map(([key, p]) => ({ key, from: p.from, to: p.to, inhib: p.inhib }));
  return { pools, fibers, projections, nCells: offset, settings: { ...sim.settings } };
}

// the probes the oscilloscope can show: membrane potential of two chosen
// cells plus the four muscles' EMG and the knee angles
export function createSimServer(post) {
  let sim = null;
  let statics = null;
  let lastSeq = 0;
  let probes = [0, 0];
  let synIndex = [];
  let actions = []; // [{at, action}] for replays

  const cellRef = (g) => {
    for (const P of sim.poolList) {
      const o = statics.pools.find((d) => d.id === P.id).offset;
      if (g >= o && g < o + P.n) return [P, g - o];
    }
    return [sim.poolList[0], 0];
  };

  const legAngle = (side) => {
    const leg = sim.legs[side];
    if (!leg) return 0;
    return sim.settings.scene === 'tack' ? leg.flex : leg.phi;
  };

  function build(settings) {
    sim = createSim(settings);
    statics = describe(sim);
    lastSeq = sim.logSeq ?? 0;
    synIndex = statics.projections.map((p) => sim.projStats[p.key]);
    actions = [];
    // default probes: the smallest quadriceps and hamstring motor neurons of
    // the left side
    const mq = statics.pools.find((d) => d.id === 'L.MNQ');
    const mh = statics.pools.find((d) => d.id === 'L.MNH');
    probes = [mq.offset, mh.offset];
  }

  function apply(action) {
    if (action.kind === 'tap') sim.hitTendon(action.strength ?? 3);
    else if (action.kind === 'tack') sim.stepOnTack();
    else if (action.kind === 'shock') sim.shockNerve(action.mA);
  }

  function frame(traces) {
    const n = statics.nCells;
    const V = new Float32Array(n);
    const since = new Float32Array(n);
    let g = 0;
    for (const P of sim.poolList) {
      const pool = P.pool;
      const v = P.meta.type === 'motor' ? pool.vs : pool.v;
      for (let i = 0; i < P.n; i++, g++) {
        V[g] = v[i];
        since[g] = sim.t - pool.lastSpike[i];
      }
    }
    const sp = [];
    sim.fibers.forEach((f, k) => {
      if (!f.spikes.length) return;
      for (const p of f.positions()) sp.push(k, p.f, p.dir);
    });
    const syn = new Float32Array(synIndex.length);
    synIndex.forEach((st, k) => {
      syn[k] = st.recent;
      st.recent *= 0.5;
    });
    const m = (id) => {
      const x = sim.muscles[id];
      return { force: x.force, active: x.active, emg: x.emg, stretch: x.fiber - x.fiberRest };
    };
    const legs = {};
    for (const side of ['L', 'R']) {
      const leg = sim.legs[side];
      legs[side] = sim.settings.scene === 'tack' ? { flex: leg.flex, load: leg.load, lifted: leg.lifted } : { phi: leg.phi };
    }
    const events = sim.log.filter((e) => e.seq > lastSeq);
    lastSeq = sim.logSeq ?? lastSeq;
    const tap = sim.tap ? { t0: sim.tap.t0, extra: sim.muscles['L.Q'].mtuExtra, amp: sim.tap.amp } : null;
    const tack = sim.tack ? { t0: sim.tack.t0, press: sim.tackPressure(sim.t), lifted: sim.tack.lifted } : null;
    const msg = {
      type: 'frame',
      t: sim.t,
      trial: sim.trial ?? null,
      V,
      since,
      spikes: Float32Array.from(sp),
      syn,
      muscles: { 'L.Q': m('L.Q'), 'L.H': m('L.H'), 'R.Q': m('R.Q'), 'R.H': m('R.H') },
      legs,
      tap,
      tack,
      shock: sim.shock ?? null,
      events,
      firsts: { ...sim.firsts },
      probes: [...probes],
      traces,
    };
    const transfer = [V.buffer, since.buffer, msg.spikes.buffer, syn.buffer];
    if (traces) for (const k of Object.keys(traces.ch)) transfer.push(traces.ch[k].buffer);
    post(msg, transfer);
  }

  // run ms of simulated time, sampling the probes every step
  function advance(ms) {
    const steps = Math.max(1, Math.round(ms / DT));
    const ch = {
      a: new Float32Array(steps),
      b: new Float32Array(steps),
      LQ: new Float32Array(steps),
      LH: new Float32Array(steps),
      RQ: new Float32Array(steps),
      RH: new Float32Array(steps),
      angL: new Float32Array(steps),
      angR: new Float32Array(steps),
    };
    const [PA, ia] = cellRef(probes[0]);
    const [PB, ib] = cellRef(probes[1]);
    const t0 = sim.t;
    for (let k = 0; k < steps; k++) {
      sim.step();
      ch.a[k] = sim.cellV(PA, ia);
      ch.b[k] = sim.cellV(PB, ib);
      ch.LQ[k] = sim.muscles['L.Q'].emg;
      ch.LH[k] = sim.muscles['L.H'].emg;
      ch.RQ[k] = sim.muscles['R.Q'].emg;
      ch.RH[k] = sim.muscles['R.H'].emg;
      ch.angL[k] = legAngle('L');
      ch.angR[k] = legAngle('R');
    }
    return { t0: t0 + DT, dt: DT, n: steps, ch };
  }

  // a fresh run from rest: the same cells (same seed), the random release of
  // trial number `trial`, settled for `settle` ms
  function fresh(settings, settle) {
    const keep = sim ? probes.slice() : null;
    build(settings);
    if (keep) probes = keep;
    sim.run(settle ?? SETTLE);
    lastSeq = sim.logSeq ?? 0;
  }

  return function handle(msg) {
    try {
      switch (msg.type) {
        case 'init':
        case 'reset': {
          fresh(msg.settings ?? {}, msg.settle);
          post({ type: 'ready', statics, t: sim.t });
          frame(null);
          break;
        }
        case 'settings': {
          // a new scene needs new legs: start again from rest; anything else
          // changes the nerves and synapses of the running cord
          const next = { ...sim.settings, ...msg.settings };
          if (next.scene !== sim.settings.scene) {
            fresh({ ...next, trial: 0 }, msg.settle);
            post({ type: 'ready', statics, t: sim.t });
          } else {
            sim.setSettings(msg.settings);
            statics.settings = { ...sim.settings };
            post({ type: 'settings', settings: statics.settings, fibers: describe(sim).fibers });
          }
          frame(null);
          break;
        }
        case 'action': {
          // every action is a trial of its own, started from rest. The same
          // trial number and action give the same run again (a replay).
          const a = msg.action;
          const scene = a.kind === 'tack' ? 'tack' : 'knee';
          fresh({ ...sim.settings, ...(msg.settings ?? {}), scene, trial: msg.trial ?? 0 }, msg.settle);
          actions = [{ at: sim.t, action: a }];
          apply(a);
          post({ type: 'trial', statics, t: sim.t, number: msg.trial ?? 0, action: a });
          frame(null);
          break;
        }
        case 'advance': {
          const tr = advance(Math.min(50, Math.max(DT, msg.ms)));
          frame(tr);
          break;
        }
        case 'probe': {
          probes = msg.probes.map((x) => Math.max(0, Math.min(statics.nCells - 1, x | 0)));
          frame(null);
          break;
        }
        default:
          break;
      }
    } catch (e) {
      post({ type: 'error', message: e?.message ?? String(e) });
    }
  };
}
