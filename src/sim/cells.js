// Nerve cells as Hodgkin-Huxley-type membranes.
//
// Motor neurons have two compartments, a cell body and a lumped dendritic
// tree. The cell body has the fast sodium and delayed-rectifier potassium
// channels that make the spike (Traub & Miles kinetics, in the form that
// Pospischil et al. 2008 fitted to mammalian neurons at body temperature) and
// calcium-activated potassium (SK) channels that each spike opens a little:
// their long after-hyperpolarization limits the firing rate. The dendrites
// carry L-type calcium channels, the persistent inward current of Booth,
// Rinzel & Kiehn (1997). Cell sizes and leak follow cat motor neuron data, so
// input resistance and rheobase fall as the cell gets bigger: the size
// principle comes out of that, not out of a rule.
//
// Interneurons, Renshaw cells, tract cells and the spike-encoding endings of
// sensory fibers are single compartments with the sodium and potassium
// kinetics of Wang & Buzsáki (1996), plus an optional slow potassium current
// that makes them adapt.
//
// Units: mV, ms, µS, nF, nA. Areas in cm².

// ---------------------------------------------------------------- tables
// Gate rates are looked up from tables of voltage at 0.05 mV steps. For a
// given gate speed and time step the tables hold the steady state and the
// one-step decay factor, so a step needs no exponentials.
const V0 = -130;
const V1 = 70;
const DV = 0.05;
const NV = Math.round((V1 - V0) / DV) + 1;

function table(fn) {
  const t = new Float64Array(NV);
  for (let i = 0; i < NV; i++) t[i] = fn(V0 + i * DV);
  return t;
}

function look(t, v) {
  let x = (v - V0) / DV;
  if (x < 0) x = 0;
  else if (x > NV - 1.001) x = NV - 1.001;
  const i = x | 0;
  const f = x - i;
  return t[i] + (t[i + 1] - t[i]) * f;
}

// steady state and one-step factor for a gate with rates a(v), b(v)
function gateTables(a, b, phi, dt) {
  const inf = new Float64Array(NV);
  const dec = new Float64Array(NV);
  for (let i = 0; i < NV; i++) {
    const s = a[i] + b[i];
    inf[i] = a[i] / s;
    dec[i] = Math.exp(-dt * phi * s);
  }
  return { inf, dec };
}

// Motor neuron spike channels: Traub-Miles rates with threshold offset VT
const VT = -66;
function trate(fn) {
  return table((v) => fn(v - VT));
}
function safe(x, f) {
  return Math.abs(x) < 1e-6 ? f : null;
}
const MN_RATES = {
  am: trate((u) => safe(u - 13, 1.28) ?? (-0.32 * (u - 13)) / (Math.exp(-(u - 13) / 4) - 1)),
  bm: trate((u) => safe(u - 40, 1.4) ?? (0.28 * (u - 40)) / (Math.exp((u - 40) / 5) - 1)),
  ah: trate((u) => 0.128 * Math.exp(-(u - 17) / 18)),
  bh: trate((u) => 4 / (1 + Math.exp(-(u - 40) / 5))),
  an: trate((u) => safe(u - 15, 0.16) ?? (-0.032 * (u - 15)) / (Math.exp(-(u - 15) / 5) - 1)),
  bn: trate((u) => 0.5 * Math.exp(-(u - 10) / 40)),
};
// L-type calcium activation (BRK 1997), time constant 40 ms
const MN_MLINF = table((v) => 1 / (1 + Math.exp(-(v + 40) / 7)));

// Wang-Buzsáki rates
function wbAm(v) {
  const x = v + 35;
  return Math.abs(x) < 1e-6 ? 1 : (0.1 * x) / (1 - Math.exp(-x / 10));
}
const WB_RATES = {
  am: table(wbAm),
  bm: table((v) => 4 * Math.exp(-(v + 60) / 18)),
  ah: table((v) => 0.07 * Math.exp(-(v + 58) / 20)),
  bh: table((v) => 1 / (Math.exp(-0.1 * (v + 28)) + 1)),
  an: table((v) => {
    const x = v + 34;
    return Math.abs(x) < 1e-6 ? 0.1 : (0.01 * x) / (1 - Math.exp(-0.1 * x));
  }),
  bn: table((v) => 0.125 * Math.exp(-(v + 44) / 80)),
};
const WB_MINF = table((v) => {
  const am = wbAm(v);
  return am / (am + 4 * Math.exp(-(v + 60) / 18));
});
// slow potassium (M-like) for adaptation
const WB_WINF = table((v) => 1 / (1 + Math.exp(-(v + 35) / 10)));

// NMDA magnesium block (Jahr & Stevens 1990, 1 mM Mg²⁺)
const MG_T = table((v) => 1 / (1 + Math.exp(-0.062 * v) / 3.57));

const tableCache = new Map();
function wbTables(phi, dt) {
  const key = `wb|${phi}|${dt}`;
  let t = tableCache.get(key);
  if (!t) {
    t = { h: gateTables(WB_RATES.ah, WB_RATES.bh, phi, dt), n: gateTables(WB_RATES.an, WB_RATES.bn, phi, dt) };
    tableCache.set(key, t);
  }
  return t;
}
function mnTables(phi, dt) {
  const key = `mn|${phi}|${dt}`;
  let t = tableCache.get(key);
  if (!t) {
    t = {
      m: gateTables(MN_RATES.am, MN_RATES.bm, phi, dt),
      h: gateTables(MN_RATES.ah, MN_RATES.bh, phi, dt),
      n: gateTables(MN_RATES.an, MN_RATES.bn, phi, dt),
    };
    tableCache.set(key, t);
  }
  return t;
}

// ---------------------------------------------------------------- synapses
// receptor kinds: rise and decay (ms) at 37 °C, reversal potential (mV)
export const RECEPTORS = {
  ampa: { rise: 0.15, decay: 0.9, e: 0 },
  nmda: { rise: 2, decay: 60, e: 0 },
  gly: { rise: 0.3, decay: 4, e: -78 },
  gaba: { rise: 0.6, decay: 14, e: -78 },
  nach: { rise: 0.3, decay: 3.5, e: 0 },
  nachs: { rise: 2, decay: 32, e: 0 },
};
export const RECEPTOR_KINDS = Object.keys(RECEPTORS);

function norm(rise, decay) {
  const tp = ((decay * rise) / (decay - rise)) * Math.log(decay / rise);
  return 1 / (Math.exp(-tp / decay) - Math.exp(-tp / rise));
}

// Conductances of every receptor kind on n compartments: each is the
// difference of two decaying exponentials, so a release gives a smooth rise
// and a slower fall, peaking at the quantal conductance w. add() is called
// at the release time.
export class SynapticInputs {
  constructor(n, dt) {
    this.n = n;
    this.kinds = {};
    this.list = [];
    for (const k of RECEPTOR_KINDS) {
      const r = RECEPTORS[k];
      const s = {
        name: k,
        a: new Float64Array(n),
        b: new Float64Array(n),
        fa: Math.exp(-dt / r.decay),
        fb: Math.exp(-dt / r.rise),
        k: norm(r.rise, r.decay),
        e: r.e,
        nmda: k === 'nmda',
        scale: 1, // drugs: 0 blocks the receptor
        active: false,
      };
      this.kinds[k] = s;
      this.list.push(s);
    }
  }

  add(kind, i, w) {
    const s = this.kinds[kind];
    const x = w * s.k;
    s.a[i] += x;
    s.b[i] += x;
    s.active = true;
  }

  g(kind, i) {
    const s = this.kinds[kind];
    return (s.a[i] - s.b[i]) * s.scale;
  }

  // adds each compartment's synaptic conductance to G and conductance times
  // reversal potential to E, then lets every conductance decay one step.
  // Compartment i has voltage vA[i] for i < split, else vB[i - split].
  collect(G, E, vA, vB, split) {
    const n = this.n;
    for (const s of this.list) {
      if (!s.active) continue;
      const { a, b, fa, fb, e, scale } = s;
      let any = false;
      for (let i = 0; i < n; i++) {
        const ai = a[i];
        if (ai === 0) continue;
        let g = (ai - b[i]) * scale;
        if (g > 0) {
          if (s.nmda) g *= look(MG_T, i < split ? vA[i] : vB[i - split]);
          G[i] += g;
          E[i] += g * e;
        }
        const na = ai * fa;
        const nb = b[i] * fb;
        if (na < 1e-9 && na - nb < 1e-9) {
          a[i] = 0;
          b[i] = 0;
        } else {
          a[i] = na;
          b[i] = nb;
          any = true;
        }
      }
      s.active = any;
    }
  }

  clear() {
    for (const s of this.list) {
      s.a.fill(0);
      s.b.fill(0);
      s.active = false;
    }
  }
}

// ---------------------------------------------------------------- motor neurons
export const MN = {
  eNa: 55,
  eK: -85,
  eCa: 80,
  eL: -72,
  cm: 1, // µF/cm²
  gNa: 100, // mS/cm², soma
  gKdr: 100,
  gAhp: 20, // mS/cm² of soma at full activation (SK channels)
  ahpStep: 0.3, // share of the AHP channels a spike opens (calcium entry)
  gLs: 0.5,
  gCaLd: 0.02, // dendritic L-type calcium: the persistent inward current
  gLd: 0.15,
  phi: 1.5, // gate speed: the kinetics are for 36 °C, the cord is at 37
};

// cells: array of { somaD (µm), dendRatio (dendrite area / soma area),
// coupling (µS), tauAhp (ms), pic (L-type scale) }
export class MotorPool {
  constructor(cells, dt) {
    const n = cells.length;
    this.n = n;
    this.dt = dt;
    this.cells = cells;
    this.tab = mnTables(MN.phi, dt);
    this.As = new Float64Array(n);
    this.Ad = new Float64Array(n);
    this.Cs = new Float64Array(n);
    this.Cd = new Float64Array(n);
    this.Gc = new Float64Array(n);
    this.ahpDecay = new Float64Array(n);
    this.pic = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const c = cells[i];
      const as = Math.PI * (c.somaD * 1e-4) ** 2; // sphere, cm²
      const ad = as * c.dendRatio;
      this.As[i] = as;
      this.Ad[i] = ad;
      this.Cs[i] = MN.cm * as * 1e3;
      this.Cd[i] = MN.cm * ad * 1e3;
      this.Gc[i] = c.coupling;
      this.ahpDecay[i] = Math.exp(-dt / c.tauAhp);
      this.pic[i] = c.pic ?? 1;
    }
    this.vs = new Float64Array(n);
    this.vd = new Float64Array(n);
    this.m = new Float64Array(n);
    this.h = new Float64Array(n);
    this.nk = new Float64Array(n);
    this.mL = new Float64Array(n);
    this.ahp = new Float64Array(n);
    this.iinj = new Float64Array(n); // nA into the soma
    this.idend = new Float64Array(n); // nA into the dendrite
    this.lastSpike = new Float64Array(n).fill(-1e9);
    this.spiked = new Uint8Array(n);
    this.forced = new Float64Array(n); // antidromic invasion: brief current
    this.syn = new SynapticInputs(2 * n, dt); // soma i, dendrite n + i
    this.G = new Float64Array(2 * n);
    this.E = new Float64Array(2 * n);
    this.picScale = 1; // spinal cord injury raises it
    this.reset();
  }

  reset() {
    const v = MN.eL;
    this.vs.fill(v);
    this.vd.fill(v);
    this.m.fill(look(this.tab.m.inf, v));
    this.h.fill(look(this.tab.h.inf, v));
    this.nk.fill(look(this.tab.n.inf, v));
    this.mL.fill(look(MN_MLINF, v));
    this.ahp.fill(0);
    this.iinj.fill(0);
    this.idend.fill(0);
    this.forced.fill(0);
    this.syn.clear();
    // settle to rest (the L-type window current moves it a little)
    for (let k = 0; k < 3000; k++) this.step(-1e9);
    this.lastSpike.fill(-1e9);
    this.spiked.fill(0);
  }

  // one step; t is the time at the end of the step. Sets spiked[i] for cells
  // whose soma crossed -20 mV upward during the step.
  step(t) {
    const n = this.n;
    const dt = this.dt;
    const T = this.tab;
    const mInf = T.m.inf;
    const mDec = T.m.dec;
    const hInf = T.h.inf;
    const hDec = T.h.dec;
    const nInf = T.n.inf;
    const nDec = T.n.dec;
    const eLt = Math.exp(-dt / 40); // L-type activation
    const G = this.G;
    const E = this.E;
    G.fill(0);
    E.fill(0);
    this.syn.collect(G, E, this.vs, this.vd, n);
    const vsA = this.vs;
    const vdA = this.vd;
    for (let i = 0; i < n; i++) {
      const vs = vsA[i];
      const vd = vdA[i];
      let x = (vs - V0) / DV;
      if (x < 0) x = 0;
      else if (x > NV - 1.001) x = NV - 1.001;
      const j = x | 0;
      const f = x - j;
      let inf = mInf[j] + (mInf[j + 1] - mInf[j]) * f;
      let dec = mDec[j] + (mDec[j + 1] - mDec[j]) * f;
      const m = inf + (this.m[i] - inf) * dec;
      this.m[i] = m;
      inf = hInf[j] + (hInf[j + 1] - hInf[j]) * f;
      dec = hDec[j] + (hDec[j + 1] - hDec[j]) * f;
      const h = inf + (this.h[i] - inf) * dec;
      this.h[i] = h;
      inf = nInf[j] + (nInf[j + 1] - nInf[j]) * f;
      dec = nDec[j] + (nDec[j + 1] - nDec[j]) * f;
      const nk = inf + (this.nk[i] - inf) * dec;
      this.nk[i] = nk;
      inf = look(MN_MLINF, vd);
      const mL = inf + (this.mL[i] - inf) * eLt;
      this.mL[i] = mL;
      const ahp = this.ahp[i] * this.ahpDecay[i];
      this.ahp[i] = ahp;
      const as = this.As[i] * 1e3; // mS/cm² × cm² × 1000 = µS
      const ad = this.Ad[i] * 1e3;
      const gNa = MN.gNa * m * m * m * h * as;
      const n2 = nk * nk;
      const gK = MN.gKdr * n2 * n2 * as;
      const gAhp = MN.gAhp * ahp * as;
      const gLs = MN.gLs * as;
      const gCaL = MN.gCaLd * this.pic[i] * this.picScale * mL * ad;
      const gLd = MN.gLd * ad;
      // linearly implicit step of the two coupled compartments
      const Gs = gNa + gK + gAhp + gLs + G[i];
      const Is = gNa * MN.eNa + (gK + gAhp) * MN.eK + gLs * MN.eL + E[i] + this.iinj[i] + this.forced[i];
      const Gd = gCaL + gLd + G[n + i];
      const Id = gCaL * MN.eCa + gLd * MN.eL + E[n + i] + this.idend[i];
      const gc = this.Gc[i];
      const cs = this.Cs[i] / dt;
      const cd = this.Cd[i] / dt;
      const a11 = cs + Gs + gc;
      const a22 = cd + Gd + gc;
      const b1 = cs * vs + Is;
      const b2 = cd * vd + Id;
      const det = a11 * a22 - gc * gc;
      const nvs = (b1 * a22 + gc * b2) / det;
      const nvd = (a11 * b2 + gc * b1) / det;
      const spk = vs < -20 && nvs >= -20;
      this.spiked[i] = spk ? 1 : 0;
      if (spk) {
        this.lastSpike[i] = t;
        // calcium entering with the spike opens SK channels: the AHP
        this.ahp[i] = ahp + MN.ahpStep * (1 - ahp);
        this.forced[i] = 0;
      }
      vsA[i] = nvs;
      vdA[i] = nvd;
    }
  }
}

// ---------------------------------------------------------------- single compartment cells
export const IN = {
  gNa: 35,
  gK: 9,
  gL: 0.1,
  eNa: 55,
  eK: -90,
  eL: -65,
  cm: 1,
};

// cells: array of { area (cm²), phi (gate speed), gM (mS/cm², adaptation),
// tauW (ms), eL (mV), gNa, gK, gL (mS/cm², optional) }
export class SimplePool {
  constructor(cells, dt) {
    const n = cells.length;
    this.n = n;
    this.dt = dt;
    this.cells = cells;
    this.A = new Float64Array(n);
    this.C = new Float64Array(n);
    this.phi = new Float64Array(n);
    this.gM = new Float64Array(n);
    this.wDec = new Float64Array(n);
    this.eL = new Float64Array(n);
    this.gNa = new Float64Array(n);
    this.gK = new Float64Array(n);
    this.gL = new Float64Array(n);
    this.tabs = [];
    for (let i = 0; i < n; i++) {
      const c = cells[i];
      this.A[i] = c.area;
      this.C[i] = IN.cm * c.area * 1e3;
      this.phi[i] = c.phi ?? 5;
      this.gM[i] = c.gM ?? 0;
      this.wDec[i] = Math.exp(-dt / (c.tauW ?? 80));
      this.eL[i] = c.eL ?? IN.eL;
      this.gNa[i] = c.gNa ?? IN.gNa;
      this.gK[i] = c.gK ?? IN.gK;
      this.gL[i] = c.gL ?? IN.gL;
      this.tabs.push(wbTables(this.phi[i], dt));
    }
    this.v = new Float64Array(n);
    this.h = new Float64Array(n);
    this.nk = new Float64Array(n);
    this.w = new Float64Array(n);
    this.iinj = new Float64Array(n);
    this.lastSpike = new Float64Array(n).fill(-1e9);
    this.spiked = new Uint8Array(n);
    this.syn = new SynapticInputs(n, dt);
    this.G = new Float64Array(n);
    this.E = new Float64Array(n);
    this.reset();
  }

  // steady-state membrane current (outward positive, per area) at voltage v
  // with every gate at its steady state
  steadyCurrent(i, v) {
    const m = look(WB_MINF, v);
    const ah = look(WB_RATES.ah, v);
    const bh = look(WB_RATES.bh, v);
    const an = look(WB_RATES.an, v);
    const bn = look(WB_RATES.bn, v);
    const h = ah / (ah + bh);
    const nk = an / (an + bn);
    const w = this.gM[i] > 0 ? look(WB_WINF, v) : 0;
    return (
      this.gNa[i] * m ** 3 * h * (v - IN.eNa) +
      this.gK[i] * nk ** 4 * (v - IN.eK) +
      this.gM[i] * w * (v - IN.eK) +
      this.gL[i] * (v - this.eL[i])
    );
  }

  // resting potential: the most negative voltage where the steady-state
  // current is zero (a depolarized fixed point would be unstable)
  restingV(i) {
    let lo = -100;
    let flo = this.steadyCurrent(i, lo);
    for (let v = -99.9; v < 0; v += 0.1) {
      const f = this.steadyCurrent(i, v);
      if ((flo < 0 && f >= 0) || (flo > 0 && f <= 0)) {
        let a = lo;
        let b = v;
        for (let it = 0; it < 30; it++) {
          const mid = (a + b) / 2;
          const fm = this.steadyCurrent(i, mid);
          if ((flo < 0 && fm >= 0) || (flo > 0 && fm <= 0)) b = mid;
          else a = mid;
        }
        return (a + b) / 2;
      }
      lo = v;
      flo = f;
    }
    return this.eL[i];
  }

  reset() {
    for (let i = 0; i < this.n; i++) {
      const v = this.restingV(i);
      this.v[i] = v;
      this.h[i] = look(this.tabs[i].h.inf, v);
      this.nk[i] = look(this.tabs[i].n.inf, v);
      this.w[i] = look(WB_WINF, v);
    }
    this.iinj.fill(0);
    this.lastSpike.fill(-1e9);
    this.spiked.fill(0);
    this.syn.clear();
  }

  step(t) {
    const n = this.n;
    const dt = this.dt;
    const G = this.G;
    const E = this.E;
    G.fill(0);
    E.fill(0);
    const vA = this.v;
    this.syn.collect(G, E, vA, vA, n);
    for (let i = 0; i < n; i++) {
      const v = vA[i];
      const T = this.tabs[i];
      let x = (v - V0) / DV;
      if (x < 0) x = 0;
      else if (x > NV - 1.001) x = NV - 1.001;
      const j = x | 0;
      const f = x - j;
      let inf = T.h.inf[j] + (T.h.inf[j + 1] - T.h.inf[j]) * f;
      let dec = T.h.dec[j] + (T.h.dec[j + 1] - T.h.dec[j]) * f;
      const h = inf + (this.h[i] - inf) * dec;
      this.h[i] = h;
      inf = T.n.inf[j] + (T.n.inf[j + 1] - T.n.inf[j]) * f;
      dec = T.n.dec[j] + (T.n.dec[j + 1] - T.n.dec[j]) * f;
      const nk = inf + (this.nk[i] - inf) * dec;
      this.nk[i] = nk;
      const A = this.A[i] * 1e3;
      let gM = 0;
      if (this.gM[i] > 0) {
        inf = WB_WINF[j] + (WB_WINF[j + 1] - WB_WINF[j]) * f;
        const w = inf + (this.w[i] - inf) * this.wDec[i];
        this.w[i] = w;
        gM = this.gM[i] * w * A;
      }
      const m = WB_MINF[j] + (WB_MINF[j + 1] - WB_MINF[j]) * f;
      const gNa = this.gNa[i] * m * m * m * h * A;
      const n2 = nk * nk;
      const gK = this.gK[i] * n2 * n2 * A;
      const gL = this.gL[i] * A;
      const Gt = gNa + gK + gM + gL + G[i];
      const I = gNa * IN.eNa + (gK + gM) * IN.eK + gL * this.eL[i] + E[i] + this.iinj[i];
      const c = this.C[i] / dt;
      const nv = (c * v + I) / (c + Gt);
      const spk = v < -10 && nv >= -10;
      this.spiked[i] = spk ? 1 : 0;
      if (spk) this.lastSpike[i] = t;
      vA[i] = nv;
    }
  }
}

// Rheobase of a single-compartment cell: the smallest steady current that
// makes it fire within 150 ms. All conductances are densities, so the
// rheobase grows in proportion to the area: this returns nA per cm², the
// same for cells that differ only in size. Cached by configuration.
const rheoCache = new Map();
export function rheobaseDensity(cfg) {
  const key = JSON.stringify({ ...cfg, area: undefined });
  const hit = rheoCache.get(key);
  if (hit !== undefined) return hit;
  const dt = 0.02;
  const area = 1e-4;
  const fires = (I) => {
    const p = new SimplePool([{ ...cfg, area }], dt);
    for (let s = 0; s < 150 / dt; s++) {
      p.iinj[0] = I;
      p.step(s * dt);
      if (p.spiked[0]) return true;
    }
    return false;
  };
  let lo = 0;
  let hi = 0.5;
  while (!fires(hi)) hi *= 2;
  for (let it = 0; it < 14; it++) {
    const mid = (lo + hi) / 2;
    if (fires(mid)) hi = mid;
    else lo = mid;
  }
  const d = hi / area;
  rheoCache.set(key, d);
  return d;
}
