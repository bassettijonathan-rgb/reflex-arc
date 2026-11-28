// A thin unmyelinated nerve fiber (C fiber) as a continuous cable.
//
// The membrane has Hodgkin-Huxley-type sodium and potassium channels with
// the kinetics of Wang & Buzsáki (1996), a standard mammalian spike that
// works at body temperature. (Real C fibers use Nav1.7 and Nav1.8 channels,
// which this does not try to copy.) The speed is not set: it comes out of
// the diameter, the axoplasm resistance, the membrane and the temperature.
//
// Units: µm, ms, mV, µS, nF, nA.

// Wang & Buzsáki's rate functions; the channel densities are those of a
// C-fiber membrane, which carries more sodium than a cell body: with them a
// 1 µm fiber conducts at about 0.9 m/s at body temperature, in the range
// measured in human C nociceptors.
export const WB = {
  gNa: 100, // mS/cm²
  gK: 25,
  gL: 0.1,
  eNa: 55,
  eK: -90,
  eL: -65,
  cm: 1, // µF/cm²
  phi37: 5, // speed-up of h and n at 37 °C
  phiM37: 15, // sodium activation: about 30 µs near threshold at 37 °C
  q10: 3,
};

export function wbPhi(celsius) {
  return WB.phi37 * WB.q10 ** ((celsius - 37) / 10);
}

export function wbPhiM(celsius) {
  return WB.phiM37 * WB.q10 ** ((celsius - 37) / 10);
}

export function wbM(v) {
  const x = v + 35;
  const am = Math.abs(x) < 1e-6 ? 1 : (0.1 * x) / (1 - Math.exp(-x / 10));
  const bm = 4 * Math.exp(-(v + 60) / 18);
  return [am, bm];
}

export function wbMinf(v) {
  const [am, bm] = wbM(v);
  return am / (am + bm);
}

export function wbH(v) {
  const ah = 0.07 * Math.exp(-(v + 58) / 20);
  const bh = 1 / (Math.exp(-0.1 * (v + 28)) + 1);
  return [ah, bh];
}

export function wbN(v) {
  const x = v + 34;
  const an = Math.abs(x) < 1e-6 ? 0.1 : (0.01 * x) / (1 - Math.exp(-0.1 * x));
  const bn = 0.125 * Math.exp(-(v + 44) / 80);
  return [an, bn];
}

export class UnmyelinatedFiber {
  // opts: { d (µm), length (µm), seg (µm), celsius, ri (Ω·cm), dt }
  constructor(opts = {}) {
    this.d = opts.d ?? 1;
    this.lengthUm = opts.length ?? 4000;
    this.seg = opts.seg ?? 20;
    this.celsius = opts.celsius ?? 37;
    this.ri = opts.ri ?? 70;
    this.dt = opts.dt ?? 0.01;
    this.n = Math.max(3, Math.round(this.lengthUm / this.seg));
    const n = this.n;
    const area = Math.PI * this.d * this.seg * 1e-8; // cm²
    this.area = area;
    this.C = WB.cm * area * 1e3; // nF
    this.gNa = WB.gNa * area * 1e3; // µS
    this.gK = WB.gK * area * 1e3;
    this.gL = WB.gL * area * 1e3;
    const r = (this.ri * this.seg * 1e-4) / (Math.PI * ((this.d / 2) * 1e-4) ** 2); // Ω between centres
    this.ga = 1e6 / r; // µS
    this.v = new Float64Array(n);
    this.m = new Float64Array(n);
    this.h = new Float64Array(n);
    this.nk = new Float64Array(n);
    this.iinj = new Float64Array(n);
    this.cross = new Float64Array(n);
    this.vPrev = new Float64Array(n);
    this.a = new Float64Array(n);
    this.b = new Float64Array(n);
    this.c = new Float64Array(n);
    this.rhs = new Float64Array(n);
    this.reset();
  }

  reset() {
    this.t = 0;
    // resting potential of the cable: solve for the steady state of one patch
    let v = -65;
    for (let it = 0; it < 200; it++) {
      const m = wbMinf(v);
      const [ah, bh] = wbH(v);
      const [an, bn] = wbN(v);
      const h = ah / (ah + bh);
      const nk = an / (an + bn);
      const i = WB.gNa * m ** 3 * h * (v - WB.eNa) + WB.gK * nk ** 4 * (v - WB.eK) + WB.gL * (v - WB.eL);
      v -= i * 0.5;
    }
    this.vRest = v;
    const [ah, bh] = wbH(v);
    const [an, bn] = wbN(v);
    this.v.fill(v);
    this.vPrev.fill(v);
    this.m.fill(wbMinf(v));
    this.h.fill(ah / (ah + bh));
    this.nk.fill(an / (an + bn));
    this.iinj.fill(0);
    this.cross.fill(-1);
  }

  step() {
    const n = this.n;
    const dt = this.dt;
    const phi = wbPhi(this.celsius);
    const phiM = wbPhiM(this.celsius);
    const { v, m: mm, h, nk, a, b, c, rhs } = this;
    for (let i = 0; i < n; i++) {
      const vi = v[i];
      // activation is fast but not instantaneous, so that cooling slows it
      const [am, bm] = wbM(vi);
      const taum = 1 / (phiM * (am + bm));
      const minf = am / (am + bm);
      mm[i] = minf + (mm[i] - minf) * Math.exp(-dt / taum);
      const [ah, bh] = wbH(vi);
      const [an, bn] = wbN(vi);
      let tau = 1 / (phi * (ah + bh));
      let inf = ah / (ah + bh);
      h[i] = inf + (h[i] - inf) * Math.exp(-dt / tau);
      tau = 1 / (phi * (an + bn));
      inf = an / (an + bn);
      nk[i] = inf + (nk[i] - inf) * Math.exp(-dt / tau);
      const m = mm[i];
      const gna = this.gNa * m * m * m * h[i];
      const n4 = nk[i] ** 4;
      const gk = this.gK * n4;
      const G = gna + gk + this.gL;
      const E = gna * WB.eNa + gk * WB.eK + this.gL * WB.eL;
      const left = i > 0 ? this.ga : 0;
      const right = i < n - 1 ? this.ga : 0;
      a[i] = -left;
      c[i] = -right;
      b[i] = this.C / dt + G + left + right;
      rhs[i] = (this.C / dt) * vi + E + this.iinj[i];
    }
    // Thomas algorithm
    for (let i = 1; i < n; i++) {
      const w = a[i] / b[i - 1];
      b[i] -= w * c[i - 1];
      rhs[i] -= w * rhs[i - 1];
    }
    v[n - 1] = rhs[n - 1] / b[n - 1];
    for (let i = n - 2; i >= 0; i--) v[i] = (rhs[i] - c[i] * v[i + 1]) / b[i];
    this.t += dt;
    for (let i = 0; i < n; i++) {
      if (v[i] > -20 && this.vPrev[i] <= -20 && this.cross[i] < 0) {
        this.cross[i] = this.t - dt + (dt * (-20 - this.vPrev[i])) / (v[i] - this.vPrev[i]);
      }
      this.vPrev[i] = v[i];
    }
  }
}

export function conductionVelocityC(opts = {}) {
  const f = new UnmyelinatedFiber(opts);
  const i0 = Math.round(f.n * 0.25);
  const i1 = Math.round(f.n * 0.75);
  const tEnd = opts.tEnd ?? 20;
  while (f.t < tEnd) {
    f.iinj[1] = f.t < 0.5 ? (opts.amp ?? 0.5) : 0;
    f.step();
    if (f.cross[i1] > 0) break;
  }
  if (!(f.cross[i0] > 0 && f.cross[i1] > 0)) return { cv: null, fiber: f };
  const dx = (i1 - i0) * f.seg;
  return { cv: (dx / (f.cross[i1] - f.cross[i0])) * 1e-3, fiber: f };
}
