// The whole simulation: cells, nerves, synapses, muscles and legs, advanced
// together in steps of 0.01 ms. Same seed and same actions give the same run.

import { Rng } from './rng.js';
import { MotorPool, SimplePool, rheobaseDensity } from './cells.js';
import { Fiber, myelinatedCV, unmyelinatedCV, refractoryPeriod, stimThreshold } from './nerve.js';
import { Muscle, SeatedLeg, StandingLeg, Spindle, gtoDrive } from './body.js';
import { KINDS, SIDES, PATHS, DIAMETERS, LOCAL, PROJECTIONS, BACKGROUND, DESCENDING_FRA_INHIBITION, CELL_TYPES } from './circuit.js';

export const DT = 0.01; // ms

export const DEFAULTS = {
  seed: 'knee',
  scene: 'knee', // 'knee' (reflex hammer, seated) or 'tack' (standing)
  limbTemp: 35, // °C in the thigh; the calf is 2 °C cooler
  myelin: 1, // share of myelin left in the leg nerves (Guillain-Barré < 1)
  strychnine: 0, // 0..1, blocks glycine receptors
  tetanus: 0, // 0..1, blocks release from inhibitory interneurons
  sci: 0, // 1: chronic spinal cord injury above the lumbar cord
  jendrassik: 0, // 1: pulling the hooked fingers apart
  rootCut: 0, // 1: the dorsal roots of the tapped leg are cut
  spindleGain: 1, // fusimotor drive, scales spindle sensitivity
  trial: 0, // which trial: the cells stay the same, the random release differs
};

const MAX_EVENTS = 200000;

// distance (m) of the stimulating electrode from the cord along the femoral
// nerve: just below the groin
export const SHOCK_SITE = 0.26;

// persistent sodium of sensory axons relative to motor axons
export const SENSORY_NAP = 2.5;

// Sense organs, as drive to their encoders in multiples of rheobase.
//  ia: spindle primary endings (bias range, per (mm/s)^0.6, per mm, burst
//      per mm/ms of sudden speed-up)
//  ib: tendon organs (per N of tendon force, per N/ms of its rise, baseline)
//  ad, c: pain endings at full pressure of the tack
//  noise: random fluctuation, held for 0.1 ms
//  max: the strongest drive an ending can give (a real ending saturates)
export const SENSE = {
  ia: { bias: [0.5, 1.5], dyn: 0.12, stat: 0.15, burst: 30 },
  ib: { k: 0.5, kd: 0.5, base: 0.6 },
  ad: { peak: 4, base: 0.3 },
  c: { peak: 3, base: 0.3 },
  noise: 0.16,
  max: 30,
};

// binary heap of timed events
class Queue {
  constructor() {
    this.t = [];
    this.e = [];
  }

  push(time, ev) {
    const t = this.t;
    const e = this.e;
    let i = t.length;
    t.push(time);
    e.push(ev);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (t[p] <= time) break;
      t[i] = t[p];
      e[i] = e[p];
      i = p;
    }
    t[i] = time;
    e[i] = ev;
  }

  peek() {
    return this.t.length ? this.t[0] : Infinity;
  }

  pop() {
    const t = this.t;
    const e = this.e;
    const top = e[0];
    const lastT = t.pop();
    const lastE = e.pop();
    if (t.length) {
      let i = 0;
      const n = t.length;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && t[r] < t[l] ? r : l;
        if (t[c] >= lastT) break;
        t[i] = t[c];
        e[i] = e[c];
        i = c;
      }
      t[i] = lastT;
      e[i] = lastE;
    }
    return top;
  }

  get size() {
    return this.t.length;
  }

  clear() {
    this.t.length = 0;
    this.e.length = 0;
  }
}

function lerp(a, b, f) {
  return a + (b - a) * f;
}

export class Sim {
  constructor(settings = {}) {
    this.settings = { ...DEFAULTS, ...settings };
    this.dt = DT;
    this.t = 0;
    this.stepCount = 0;
    // the cells and their wiring come from the seed alone; the random
    // release and noise of each trial from the seed and the trial number
    this.baseRng = new Rng(this.settings.seed);
    this.rng = this.settings.trial ? this.baseRng.fork(`trial${this.settings.trial}`) : this.baseRng;
    this.queue = new Queue();
    this.log = []; // narrator events: { t, kind, ... }
    this.firsts = {}; // first time something happened, by key
    this.build();
    this.applySettings();
  }

  // ---------------------------------------------------------------- building
  build() {
    const rng = this.baseRng.fork('build');
    this.pools = {};
    this.poolList = [];
    for (const side of SIDES) {
      for (const [kind, k] of Object.entries(KINDS)) {
        const id = `${side}.${kind}`;
        const n = k.n;
        let pool;
        if (k.type === 'motor') {
          const cells = [];
          for (let i = 0; i < n; i++) {
            const f = i / (n - 1); // small to large
            const sz = f ** 1.3;
            cells.push({
              somaD: lerp(38, 62, sz) * (1 + 0.03 * rng.normal()),
              dendRatio: lerp(28, 46, sz),
              coupling: lerp(0.9, 3.2, sz),
              tauAhp: lerp(50, 20, sz),
              pic: 1,
            });
          }
          pool = new MotorPool(cells, DT);
        } else {
          let type;
          if (k.type === 'afferent') type = kind === 'C' ? 'encoderC' : 'encoder';
          else if (k.type === 'renshaw') type = 'renshaw';
          else if (k.type === 'tract') type = 'tract';
          else if (/^I[ab]IN/.test(kind)) type = 'inFast';
          else type = 'in';
          const base = CELL_TYPES[type];
          const density = rheobaseDensity(base);
          const cells = [];
          for (let i = 0; i < n; i++) cells.push({ ...base, area: base.area * (1 + 0.08 * rng.normal()) });
          pool = new SimplePool(cells, DT);
          // rheobase of each cell (nA): sense organs drive their encoders in
          // multiples of it
          pool.rheo = Float64Array.from(cells, (c) => density * c.area);
          pool.cellType = type;
        }
        const P = { id, side, kind, meta: k, pool, n, out: Array.from({ length: n }, () => []) };
        this.pools[id] = P;
        this.poolList.push(P);
      }
    }
    // per-cell properties of afferents and motor axons
    this.afferents = []; // { pool, i, fiber, sense }
    this.fibers = [];
    for (const side of SIDES) {
      for (const kind of ['IaQ', 'IaH', 'IbQ', 'IbH', 'Ad', 'C']) {
        const P = this.pools[`${side}.${kind}`];
        P.fiber = [];
        P.D = [];
        P.sense = [];
        for (let i = 0; i < P.n; i++) {
          const base = kind.startsWith('Ia') ? 'Ia' : kind.startsWith('Ib') ? 'Ib' : kind;
          const [m, sd] = DIAMETERS[base];
          const D = Math.max(base === 'C' ? 0.4 : 1.5, m + sd * rng.normal());
          P.D.push(D);
          const spread = () => 0.7 + 0.6 * rng.float();
          if (kind.startsWith('Ia')) {
            // spindles differ a lot in how strongly they respond to speed
            const sens = 0.5 + rng.float();
            P.sense.push(
              new Spindle({
                bias: SENSE.ia.bias[0] + (SENSE.ia.bias[1] - SENSE.ia.bias[0]) * rng.float(),
                dyn: SENSE.ia.dyn * sens,
                stat: SENSE.ia.stat * spread(),
                burstGain: SENSE.ia.burst * sens,
              }),
            );
          } else if (kind.startsWith('Ib')) {
            P.sense.push({ k: SENSE.ib.k * spread(), kd: SENSE.ib.kd * spread() });
          } else {
            P.sense.push({ gain: spread() });
          }
        }
      }
    }
    // The encoders of the stretch and tendon sensors start at random points
    // of their firing cycle (their slow potassium current part way through
    // its decay), as if they had been firing for a long time. Started from
    // rest together, the fast ones would fire in step for the first few
    // hundred milliseconds and shake the motor neurons in unison. The points
    // differ from trial to trial, as the resting discharge would.
    const phases = this.rng.fork('phases');
    for (const side of SIDES) {
      for (const kind of ['IaQ', 'IaH', 'IbQ', 'IbH']) {
        const pool = this.pools[`${side}.${kind}`].pool;
        for (let i = 0; i < pool.n; i++) pool.w[i] = 0.06 + 0.07 * phases.float();
      }
    }
    // motor axon diameters follow cell size
    for (const side of SIDES) {
      for (const kind of ['MNQ', 'MNH']) {
        const P = this.pools[`${side}.${kind}`];
        P.D = [];
        for (let i = 0; i < P.n; i++) {
          const f = (i / (P.n - 1)) ** 1.3;
          P.D.push(lerp(DIAMETERS.MNsmall, DIAMETERS.MNlarge, f) * (1 + 0.02 * rng.normal()));
        }
      }
      const P = this.pools[`${side}.PN`];
      P.D = Array.from({ length: P.n }, () => DIAMETERS.tract * (1 + 0.1 * rng.normal()));
    }
    // depth (mm) under the skin electrode of each fiber in the left femoral
    // nerve, for the H-reflex experiment
    for (const kind of ['IaQ', 'IbQ', 'MNQ']) {
      const P = this.pools[`L.${kind}`];
      P.depth = Array.from({ length: P.n }, () => 7.7 + 0.6 * rng.float());
    }
    // muscles
    this.muscles = {};
    for (const side of SIDES) {
      for (const [kind, name] of [
        ['MNQ', 'quadriceps'],
        ['MNH', 'hamstrings'],
      ]) {
        const P = this.pools[`${side}.${kind}`];
        const quad = kind === 'MNQ';
        const units = [];
        for (let i = 0; i < P.n; i++) {
          const f = i / (P.n - 1);
          const sz = f ** 1.3;
          units.push({
            twitch: (quad ? 8 : 6) * Math.exp(Math.log(20) * sz), // N
            ct: lerp(85, 45, sz),
            muap: (quad ? 0.12 : 0.1) * Math.exp(Math.log(10) * sz) * (1 + 0.15 * rng.normal()),
            muapWidth: lerp(1.9, 1.4, sz),
          });
        }
        const m = new Muscle({
          name,
          units,
          l0: quad ? 90 : 100,
          fiberRest: quad ? 96 : 92,
          tendonK: quad ? 300 : 200,
          moment: quad ? 45 : 30,
        });
        this.muscles[`${side}.${quad ? 'Q' : 'H'}`] = m;
      }
    }
    this.legs = {};
    // connections
    this.buildConnections(rng);
    this.buildFibers();
  }

  buildConnections(rng) {
    this.connCount = 0;
    this.projStats = {}; // releases per projection, for drawing
    for (const side of SIDES) {
      const other = side === 'L' ? 'R' : 'L';
      for (const pr of PROJECTIONS) {
        const A = this.pools[`${side}.${pr.from}`];
        const B = this.pools[`${pr.crossed ? other : side}.${pr.to}`];
        const key = `${A.id}>${B.id}`;
        this.projStats[key] = { from: A.id, to: B.id, recent: 0, total: 0, inhib: !!pr.inhib };
        const [len, D] = LOCAL[pr.local];
        const delay = (len / myelinatedCV(D, 37)) * 1000;
        for (let i = 0; i < A.n; i++) {
          for (let j = 0; j < B.n; j++) {
            if (rng.float() >= pr.prob) continue;
            const c = {
              to: B,
              j,
              comp: pr.comp === 'd' ? B.n + j : j,
              rec: pr.rec,
              sites: pr.sites,
              p: pr.p,
              delay: delay * (0.9 + 0.2 * rng.float()),
              ia: !!pr.ia,
              inhib: !!pr.inhib,
              key,
            };
            if (B.meta.type !== 'motor') c.comp = j;
            A.out[i].push(c);
            this.connCount++;
          }
        }
      }
    }
  }

  // nerve fibers: afferents (receptor to cord), motor axons (cord to
  // muscle), tract axons (cord to thalamus)
  buildFibers() {
    this.fibers = [];
    const patchRng = this.baseRng.fork('patches');
    for (const side of SIDES) {
      for (const kind of ['IaQ', 'IaH', 'IbQ', 'IbH', 'Ad', 'C', 'MNQ', 'MNH', 'PN']) {
        const P = this.pools[`${side}.${kind}`];
        const path = kind === 'PN' ? PATHS.tract : kind === 'Ad' || kind === 'C' ? PATHS.sole : kind.endsWith('Q') ? PATHS.quad : PATHS.ham;
        P.fiber = [];
        for (let i = 0; i < P.n; i++) {
          const fiber = new Fiber({ id: `${P.id}.${i}`, segments: path.map((s) => ({ length: s.length, cv: 1 })), refractory: 0.8 });
          fiber.pool = P;
          fiber.index = i;
          fiber.path = path;
          // how hard this fiber is hit when the disease strips myelin
          fiber.patch = 0.4 + 1.2 * patchRng.float();
          if (P.meta.type === 'afferent') {
            fiber.onProximal = (t) => this.afferentArrives(P, i, t);
          } else if (P.meta.type === 'motor') {
            fiber.onDistal = (t) => this.motorArrives(P, i, t);
            fiber.onProximal = (t) => this.antidromicArrives(P, i, t);
          } else {
            fiber.onDistal = (t) => this.brainReceives(P, i, t);
          }
          P.fiber.push(fiber);
          this.fibers.push(fiber);
        }
      }
    }
  }

  // conduction speeds for the present temperature and myelin
  applySettings() {
    const s = this.settings;
    const tempOf = (where) => (where === 'cord' ? 37 : where === 'trunk' ? 36.5 : where === 'thigh' ? s.limbTemp : s.limbTemp - 2);
    for (const f of this.fibers) {
      const P = f.pool;
      const D = P.D[f.index];
      // the disease strips myelin from the peripheral nerves (not the roots
      // or the cord) in patches: some fibers lose much more than others.
      // Rounded to steps of 0.05 so the speed tables stay few.
      let fiberMyelin = 1;
      if (s.myelin < 1 && P.kind !== 'C' && P.kind !== 'PN') {
        fiberMyelin = Math.max(0.05, 1 - (1 - s.myelin) * f.patch);
        fiberMyelin = Math.round(fiberMyelin * 20) / 20;
      }
      const segs = f.path.map((seg) => {
        const T = tempOf(seg.temp);
        const my = seg.temp === 'cord' ? 1 : fiberMyelin;
        const cv = P.kind === 'C' ? unmyelinatedCV(Math.round(D * 20) / 20, T) : myelinatedCV(D, T, my);
        return { length: seg.length, cv };
      });
      f.setSegments(segs);
      f.myelin = fiberMyelin;
      if (P.kind !== 'C') f.refractory = refractoryPeriod(12, tempOf('thigh'), fiberMyelin);
      else f.refractory = 2.5;
    }
    // drugs and lesions
    for (const P of this.poolList) {
      const syn = P.pool.syn;
      syn.kinds.gly.scale = 1 - 0.97 * s.strychnine;
      if (P.meta.type === 'motor') P.pool.picScale = s.sci ? 3.5 : 1;
    }
    this.presynapticInhibition = s.jendrassik ? 0.08 : s.sci ? 0.05 : 0.3;
    for (const side of SIDES) {
      for (const kind of ['IaQ', 'IaH']) {
        const P = this.pools[`${side}.${kind}`];
        for (const sp of P.sense) sp.gamma = (s.jendrassik ? 0.35 : 0) + (s.spindleGain - 1);
      }
    }
  }

  setSettings(next) {
    Object.assign(this.settings, next);
    this.applySettings();
  }

  // ---------------------------------------------------------------- scenes
  setupScene() {
    const s = this.settings;
    this.legs = {};
    for (const side of SIDES) this.legs[side] = s.scene === 'tack' ? new StandingLeg() : new SeatedLeg();
    this.tap = null;
    this.tack = null;
    this.shock = null;
  }

  // the reflex hammer strikes the left patellar tendon. strength 1..5
  // each action starts a new trial: milestones are timed from it
  newTrial(kind) {
    this.firsts = {};
    this.recent = {};
    this.trial = { kind, t0: this.t };
  }

  hitTendon(strength = 3) {
    this.newTrial('tap');
    const amp = 0.6 * strength - 0.3; // mm of extra muscle-tendon length
    this.tap = { t0: this.t, amp, dur: 8, side: 'L', strength };
    this.note('tap', { amp });
  }

  // the left foot comes down on a tack
  stepOnTack() {
    this.newTrial('tack');
    this.tack = { t0: this.t, side: 'L', lifted: false };
    this.note('tack', {});
  }

  // Electric shock to the left femoral nerve just below the groin (the
  // H-reflex test): a 1 ms pulse of mA milliamps. Each fiber fires if the
  // shock is above its threshold, and the spike runs both ways from the
  // electrode.
  shockThresholds() {
    const s = this.settings;
    const key = `${s.limbTemp}|${s.myelin}`;
    if (this.thresholds?.key === key) return this.thresholds;
    const th = { key };
    for (const kind of ['IaQ', 'IbQ', 'MNQ']) {
      const P = this.pools[`L.${kind}`];
      const nap = kind === 'MNQ' ? 1 : SENSORY_NAP;
      th[kind] = P.D.map((D, i) => stimThreshold(D, P.depth[i], s.limbTemp, s.myelin, nap));
    }
    this.thresholds = th;
    return th;
  }

  shockNerve(mA) {
    this.newTrial('shock');
    const th = this.shockThresholds();
    const x = SHOCK_SITE;
    const count = { IaQ: 0, IbQ: 0, MNQ: 0 };
    for (const kind of ['IaQ', 'IbQ', 'MNQ']) {
      const P = this.pools[`L.${kind}`];
      for (let i = 0; i < P.n; i++) {
        if (mA >= th[kind][i] && P.fiber[i].stimulate(this.t, x)) count[kind]++;
      }
    }
    this.shock = { t0: this.t, mA, ...count };
    this.note('shock', { mA, ...count });
    return count;
  }

  // ---------------------------------------------------------------- events
  note(kind, data) {
    this.logSeq = (this.logSeq ?? 0) + 1;
    const ev = { seq: this.logSeq, t: this.t, kind, ...data };
    this.log.push(ev);
    if (this.log.length > 400) this.log.shift();
    return ev;
  }

  // A milestone that needs several spikes close together, so that the
  // background firing of a resting pool does not count as a response:
  // three sensory fibers, two interneurons, or one motor neuron (they are
  // silent at rest) within 3 ms.
  volley(key, P, t) {
    if (this.firsts[key] !== undefined) return;
    const type = P.meta.type;
    const need = type === 'afferent' ? 3 : type === 'motor' || type === 'tract' ? 1 : 2;
    const rec = (this.recent ??= {});
    const list = (rec[key] ??= []);
    list.push(t);
    while (list.length && list[0] < t - 3) list.shift();
    if (list.length >= need) this.first(key, { pool: P.id });
  }

  first(key, data) {
    if (this.firsts[key] !== undefined) return false;
    this.firsts[key] = this.t;
    this.note(key, data);
    return true;
  }

  // a presynaptic spike: each connection releases a random number of
  // vesicles after its axon delay plus the release latency
  release(P, i, t) {
    const out = P.out[i];
    const s = this.settings;
    const rng = this.rng;
    for (let k = 0; k < out.length; k++) {
      const c = out[k];
      let p = c.p;
      if (c.ia) p *= 1 - this.presynapticInhibition;
      if (c.inhib && s.tetanus) p *= 1 - 0.97 * s.tetanus;
      if (p <= 0) continue;
      const nq = rng.binomial(c.sites, p);
      if (nq === 0) continue;
      const latency = Math.max(0.15, 0.3 + 0.05 * rng.normal());
      this.queue.push(t + c.delay + latency, { type: 'syn', c, nq });
      if (this.queue.size > MAX_EVENTS) this.queue.pop();
    }
  }

  afferentArrives(P, i, t) {
    if (this.settings.rootCut && P.side === 'L' && P.kind !== 'C' && P.kind !== 'Ad') return;
    this.volley(`arrive.${P.id}`, P, t);
    this.release(P, i, t);
  }

  motorArrives(P, i, t) {
    const m = this.muscles[`${P.side}.${P.kind === 'MNQ' ? 'Q' : 'H'}`];
    m.spike(i, t);
    this.volley(`muscle.${P.id}`, P, t);
  }

  antidromicArrives(P, i, t) {
    // the spike invades the cell body; the axon behind it is refractory, so
    // the cell does not send a new spike out
    P.fiber[i].passes.push({ tau: 0, t });
    if (P.fiber[i].passes.length > 8) P.fiber[i].passes.shift();
    P.pool.forced[i] = 60;
    this.queue.push(t + 0.5, { type: 'unforce', P, i });
    this.antidromic = (this.antidromic ?? 0) + 1;
    // the collateral to the Renshaw cells branches off next to the soma
    this.release(P, i, t);
  }

  // A tract axon delivers a spike to the thalamus. A volley after a quiet
  // spell of more than 300 ms is a new wave of pain: the first (sharp, from
  // A-delta fibers) or the second (burning, from C fibers). The thalamus
  // relays it to the cortex in about 12 ms; becoming aware of it takes about
  // 150 ms more of cortical processing (not simulated).
  brainReceives(P, i, t) {
    const b = (this.brain ??= { arrivals: [], last: -1e9, waves: 0 });
    b.arrivals.push(t);
    if (b.arrivals.length > 2000) b.arrivals.shift();
    if (t - b.last > 300) {
      b.waves++;
      const wave = b.waves === 1 ? 'first' : 'second';
      this.first(`thalamus.${wave}`, { wave });
      this.queue.push(t + 12, { type: 'cortex', wave });
    }
    b.last = t;
  }

  // ---------------------------------------------------------------- stepping
  step() {
    const dt = this.dt;
    const t1 = this.t + dt;
    // 1. events that are due
    const q = this.queue;
    while (q.peek() <= t1) {
      const tEv = q.t[0];
      const ev = q.pop();
      if (ev.type === 'syn') {
        const c = ev.c;
        const syn = c.to.pool.syn;
        for (const k in c.rec) syn.add(k, c.comp, c.rec[k] * ev.nq);
        const st = this.projStats[c.key];
        st.recent += ev.nq;
        st.total += ev.nq;
      } else if (ev.type === 'unforce') {
        ev.P.pool.forced[ev.i] = 0;
      } else if (ev.type === 'cortex') {
        this.first(`cortex.${ev.wave}`, { wave: ev.wave });
        this.queue.push(tEv + 150, { type: 'felt', wave: ev.wave });
      } else if (ev.type === 'felt') {
        this.first(`felt.${ev.wave}`, { wave: ev.wave });
      }
    }
    // 2. background synaptic noise
    this.noise(t1);
    // 3. sense organs drive their fibers' encoders
    this.senses(dt);
    // 4. cells
    for (const P of this.poolList) {
      P.pool.step(t1);
      const sp = P.pool.spiked;
      for (let i = 0; i < P.n; i++) {
        if (!sp[i]) continue;
        this.cellFired(P, i, t1);
      }
    }
    // 5. spikes along the nerves
    for (const f of this.fibers) if (f.spikes.length) f.step(t1, dt);
    // 6. muscles and legs
    this.mechanics(dt, t1);
    this.t = t1;
    this.stepCount++;
  }

  cellFired(P, i, t) {
    const type = P.meta.type;
    if (type === 'afferent') {
      // spike starts at the sense organ and runs to the cord
      const f = P.fiber[i];
      f.start(t, f.length, -1);
      this.volley(`fire.${P.id}`, P, t);
    } else if (type === 'motor') {
      if (P.pool.forced[i] > 0 || t - (P.fiber[i].passes.at(-1)?.t ?? -1e9) < 1.0) {
        // antidromic invasion, nothing goes out
        return;
      }
      const ok = P.fiber[i].start(t, 0, 1);
      if (ok) this.release(P, i, t); // collateral to Renshaw cells
      this.volley(`fire.${P.id}`, P, t);
    } else if (type === 'tract') {
      P.fiber[i].start(t, 0, 1);
      this.volley(`fire.${P.id}`, P, t);
    } else {
      this.release(P, i, t);
      this.volley(`fire.${P.id}`, P, t);
    }
  }

  // Background synaptic noise: each cell gets single quanta at random
  // (Poisson) times. The next arrival time of each train is drawn ahead, so
  // the cost is per quantum rather than per step.
  noise(t1) {
    const rng = this.rng;
    const s = this.settings;
    if (!this.noiseTrains) this.noiseTrains = new Map();
    for (const P of this.poolList) {
      const type = P.meta.type;
      if (type === 'afferent') continue;
      const bg = BACKGROUND[type] ?? BACKGROUND.in;
      const syn = P.pool.syn;
      const n = P.n;
      const parts = [
        ['exc', bg.exc, bg.exc.rate * (bg.exc && type === 'motor' && s.jendrassik ? 1.25 : 1)],
        ['inh', bg.inh, bg.inh.rate],
      ];
      if (!s.sci && DESCENDING_FRA_INHIBITION.pools.includes(P.kind)) {
        parts.push(['desc', { q: DESCENDING_FRA_INHIBITION.q, kind: 'gly' }, DESCENDING_FRA_INHIBITION.rate]);
      }
      for (const [name, b, rate] of parts) {
        const key = `${P.id}.${name}`;
        let next = this.noiseTrains.get(key);
        const mean = 1000 / rate;
        if (!next) {
          next = new Float64Array(n);
          for (let i = 0; i < n; i++) next[i] = this.t + rng.exp(mean);
          this.noiseTrains.set(key, next);
        }
        for (let i = 0; i < n; i++) {
          while (next[i] <= t1) {
            const comp = type === 'motor' && b.comp === 'd' ? n + i : i;
            syn.add(b.kind, comp, b.q);
            next[i] += rng.exp(mean);
          }
        }
      }
    }
  }

  // receptor noise, held for 0.1 ms at a time
  senseNoise(P) {
    if (!P.noise) P.noise = new Float64Array(P.n);
    if (this.stepCount % 10 === 0) {
      const nz = SENSE.noise;
      for (let i = 0; i < P.n; i++) P.noise[i] = nz * this.rng.normal();
    }
    return P.noise;
  }

  senses(dt) {
    const t = this.t;
    for (const side of SIDES) {
      const mQ = this.muscles[`${side}.Q`];
      const mH = this.muscles[`${side}.H`];
      for (const [kind, m] of [
        ['IaQ', mQ],
        ['IaH', mH],
      ]) {
        const P = this.pools[`${side}.${kind}`];
        const stretch = m.fiber - m.fiberRest;
        const rheo = P.pool.rheo;
        const nz = this.senseNoise(P);
        for (let i = 0; i < P.n; i++) {
          P.pool.iinj[i] = (Math.min(SENSE.max, P.sense[i].drive(stretch, m.fiberV, dt)) + nz[i]) * rheo[i];
        }
      }
      for (const [kind, m] of [
        ['IbQ', mQ],
        ['IbH', mH],
      ]) {
        const P = this.pools[`${side}.${kind}`];
        const dF = (m.force - (m.prevForce ?? 0)) / dt;
        const rheo = P.pool.rheo;
        const nz = this.senseNoise(P);
        for (let i = 0; i < P.n; i++) {
          const sn = P.sense[i];
          P.pool.iinj[i] = (Math.min(SENSE.max, gtoDrive(m.force, dF, sn.k, sn.kd, SENSE.ib.base)) + nz[i]) * rheo[i];
        }
      }
      // pain endings in the sole
      const press = this.tack && this.tack.side === side ? this.tackPressure(t) : 0;
      for (const kind of ['Ad', 'C']) {
        const P = this.pools[`${side}.${kind}`];
        const k = kind === 'Ad' ? SENSE.ad : SENSE.c;
        const rheo = P.pool.rheo;
        const nz = this.senseNoise(P);
        for (let i = 0; i < P.n; i++) {
          const drive = k.base + k.peak * press * P.sense[i].gain;
          P.pool.iinj[i] = (drive + nz[i]) * rheo[i];
        }
      }
    }
  }

  // how hard the tack presses into the sole, 0..1: rises as the weight comes
  // down, gone once the foot has lifted
  tackPressure(t) {
    const k = this.tack;
    const s = t - k.t0;
    if (s < 0) return 0;
    const leg = this.legs[k.side];
    if (leg.lifted || k.lifted) return 0;
    // the weight comes down on the foot over 12 ms; the tack presses as hard
    // as the foot is loaded
    return Math.min(1, s / 12) * Math.min(1, leg.load / 0.5);
  }

  mechanics(dt, t1) {
    const s = this.settings;
    if (s.scene === 'tack') this.shiftWeight(dt);
    for (const side of SIDES) {
      const leg = this.legs[side];
      const mQ = this.muscles[`${side}.Q`];
      const mH = this.muscles[`${side}.H`];
      let dQ;
      let dH;
      if (s.scene === 'tack') {
        // standing: knee flexion lengthens the quadriceps, shortens the
        // hamstrings
        dQ = mQ.moment * leg.flex;
        dH = -mH.moment * leg.flex;
      } else {
        dQ = -mQ.moment * leg.phi;
        dH = mH.moment * leg.phi;
      }
      // the hammer
      if (this.tap && this.tap.side === side) {
        const u = (t1 - this.tap.t0) / this.tap.dur;
        mQ.mtuExtra = u >= 0 && u <= 1 ? this.tap.amp * Math.sin(Math.PI * u) ** 2 : 0;
      } else mQ.mtuExtra = 0;
      mQ.prevForce = mQ.force;
      mH.prevForce = mH.force;
      const fQ = mQ.step(t1, dt, dQ);
      const fH = mH.step(t1, dt, dH);
      const torque = (mQ.moment * fQ - mH.moment * fH) / 1000; // N m, extends
      leg.step(dt, torque);
      // EMG and movement milestones
      if (s.scene === 'tack' && leg.flex > (2 * Math.PI) / 180) this.first(`bend.${side}`, {});
      if (Math.abs(mQ.emg) > 0.05) this.first(`emg.${side}.Q`, {});
      if (Math.abs(mH.emg) > 0.05) this.first(`emg.${side}.H`, {});
      if (s.scene === 'knee' && leg.phi > (0.5 * Math.PI) / 180) this.first(`move.${side}`, {});
    }
  }

  // Standing: the body weight goes to the straighter leg. A foot carrying
  // almost nothing, on a knee bent by more than 10°, leaves the ground.
  shiftWeight(dt) {
    const L = this.legs.L;
    const R = this.legs.R;
    let target = 0.5 + 4 * (R.flex - L.flex);
    if (L.lifted) target = 0;
    else if (R.lifted) target = 1;
    target = Math.min(1, Math.max(0, target));
    L.load += (target - L.load) * (dt / 20);
    R.load = 1 - L.load;
    for (const [side, leg] of [
      ['L', L],
      ['R', R],
    ]) {
      if (!leg.lifted && leg.load < 0.03 && leg.flex > (10 * Math.PI) / 180) {
        leg.lifted = true;
        leg.load = 0;
        if (this.tack && this.tack.side === side) this.tack.lifted = true;
        this.first(`lift.${side}`, { side });
      }
    }
  }

  // run for ms of simulated time
  run(ms) {
    const n = Math.round(ms / this.dt);
    for (let k = 0; k < n; k++) this.step();
  }

  // ---------------------------------------------------------------- reading
  cellV(P, i) {
    return P.meta.type === 'motor' ? P.pool.vs[i] : P.pool.v[i];
  }
}

export function createSim(settings) {
  const sim = new Sim(settings);
  sim.setupScene();
  return sim;
}
