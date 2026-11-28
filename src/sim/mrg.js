// A myelinated nerve fiber as an electrical cable: the double-cable model of
// McIntyre, Richardson & Grill (2002, J Neurophysiol 87:995), with the
// geometry table and node channels of their published code (ModelDB 3810).
//
// Each internode is ten compartments (MYSA, FLUT, six STIN, FLUT, MYSA)
// between two nodes of Ranvier. Every compartment has two voltages: inside
// the axon, and in the thin space between the axon and its myelin. Only the
// nodes have fast sodium, persistent sodium and slow potassium channels.
// Nothing here is tuned to give a conduction speed: the speed comes out of
// the diameter, the myelin and the temperature.
//
// Units: lengths in µm, time in ms, voltage in mV, conductance in µS,
// capacitance in nF, current in nA.

// fiberD, axonD, nodeD, paraD1, paraD2, deltax, paralength2, nl
const TABLE = [
  [5.7, 3.4, 1.9, 1.9, 3.4, 500, 35, 80],
  [7.3, 4.6, 2.4, 2.4, 4.6, 750, 38, 100],
  [8.7, 5.8, 2.8, 2.8, 5.8, 1000, 40, 110],
  [10.0, 6.9, 3.3, 3.3, 6.9, 1150, 46, 120],
  [11.5, 8.1, 3.7, 3.7, 8.1, 1250, 50, 130],
  [12.8, 9.2, 4.2, 4.2, 9.2, 1350, 54, 135],
  [14.0, 10.4, 4.7, 4.7, 10.4, 1400, 56, 140],
  [15.0, 11.5, 5.0, 5.0, 11.5, 1450, 58, 145],
  [16.0, 12.7, 5.5, 5.5, 12.7, 1500, 60, 150],
];

export const MRG = {
  rhoa: 0.7e6, // axoplasm, Ω·µm (70 Ω·cm)
  mycm: 0.1, // µF/cm² per lamella membrane
  mygm: 0.001, // S/cm² per lamella membrane
  spaceP1: 0.002, // periaxonal space at MYSA, µm
  spaceP2: 0.004, // at FLUT
  spaceI: 0.004, // at STIN
  nodeLength: 1,
  paraLength1: 3,
  gNaf: 3.0, // S/cm²
  gNap: 0.01,
  gKs: 0.08,
  gL: 0.007,
  eNa: 50,
  eK: -90,
  eL: -90,
  vRest: -80,
};

// Geometry for any fiber diameter. Inside the published range it is
// interpolated; thinner fibers (A-delta) keep the ratios of the thinnest
// row, which is how the myelin of small fibers scales (g-ratio about 0.6,
// internode about 90 diameters); thicker ones extend the last step.
export function geometry(fiberD) {
  const rows = TABLE;
  let g;
  if (fiberD <= rows[0][0]) {
    const r = rows[0];
    const k = fiberD / r[0];
    g = [fiberD, r[1] * k, r[2] * k, r[3] * k, r[4] * k, r[5] * k, r[6] * k, r[7] * k];
  } else if (fiberD >= rows[rows.length - 1][0]) {
    const a = rows[rows.length - 2];
    const b = rows[rows.length - 1];
    const t = (fiberD - b[0]) / (b[0] - a[0]);
    g = b.map((v, i) => (i === 0 ? fiberD : v + (v - a[i]) * t));
  } else {
    let i = 0;
    while (rows[i + 1][0] < fiberD) i++;
    const a = rows[i];
    const b = rows[i + 1];
    const t = (fiberD - a[0]) / (b[0] - a[0]);
    g = a.map((v, j) => v + (b[j] - v) * t);
  }
  const [D, axonD, nodeD, paraD1, paraD2, deltax, paraLength2, nl] = g;
  return { D, axonD, nodeD, paraD1, paraD2, deltax, paraLength2, nl };
}

const PI = Math.PI;

// rate constants of the node channels (MRG AXNODE.mod), per ms
function rates(v, q1, q2, q3, out) {
  const vm = v + 21.4;
  const am = Math.abs(vm) < 1e-6 ? q1 * 1.86 * 10.3 : (q1 * 1.86 * vm) / (1 - Math.exp(-vm / 10.3));
  const vbm = v + 25.7;
  const bm = Math.abs(vbm) < 1e-6 ? q1 * 0.086 * 9.16 : (q1 * 0.086 * -vbm) / (1 - Math.exp(vbm / 9.16));
  const vh = v + 114;
  const ah = Math.abs(vh) < 1e-6 ? q2 * 0.062 * 11 : (q2 * 0.062 * -vh) / (1 - Math.exp(vh / 11));
  const bh = (q2 * 2.3) / (1 + Math.exp(-(v + 31.8) / 13.4));
  const vp = v + 27;
  const amp = Math.abs(vp) < 1e-6 ? q1 * 0.01 * 10.2 : (q1 * 0.01 * vp) / (1 - Math.exp(-vp / 10.2));
  const vbp = v + 34;
  const bmp = Math.abs(vbp) < 1e-6 ? q1 * 0.00025 * 10 : (q1 * 0.00025 * -vbp) / (1 - Math.exp(vbp / 10));
  const v2 = v + 80; // Traub convention, vtraub = -80
  const as = (q3 * 0.3) / (Math.exp((v2 - 27) / -5) + 1);
  const bs = (q3 * 0.03) / (Math.exp((v2 + 10) / -1) + 1);
  out[0] = am;
  out[1] = bm;
  out[2] = ah;
  out[3] = bh;
  out[4] = amp;
  out[5] = bmp;
  out[6] = as;
  out[7] = bs;
}

export function q10s(celsius) {
  return [2.2 ** ((celsius - 20) / 10), 2.9 ** ((celsius - 20) / 10), 3.0 ** ((celsius - 36) / 10)];
}

// opts: { fiberD, nodes, celsius, myelin (fraction of lamellae left, 1 =
// healthy), gNapScale (sensory fibers carry a little more persistent sodium),
// dt }
export class MyelinatedFiber {
  constructor(opts = {}) {
    this.fiberD = opts.fiberD ?? 10;
    this.nNodes = opts.nodes ?? 21;
    this.celsius = opts.celsius ?? 37;
    this.myelin = opts.myelin ?? 1;
    this.gNapScale = opts.gNapScale ?? 1;
    this.dt = opts.dt ?? 0.005;
    this.geo = geometry(this.fiberD);
    this.build();
    this.reset();
  }

  build() {
    const g = this.geo;
    const P = MRG;
    const nN = this.nNodes;
    const n = nN + (nN - 1) * 10;
    this.n = n;
    const interLength = (g.deltax - P.nodeLength - 2 * P.paraLength1 - 2 * g.paraLength2) / 6;
    const nl = Math.max(2, g.nl * this.myelin);
    const kind = new Uint8Array(n); // 0 node, 1 MYSA, 2 FLUT, 3 STIN
    const L = new Float64Array(n);
    const dIn = new Float64Array(n);
    const space = new Float64Array(n);
    let j = 0;
    for (let k = 0; k < nN; k++) {
      kind[j] = 0;
      L[j] = P.nodeLength;
      dIn[j] = g.nodeD;
      space[j] = P.spaceP1;
      j++;
      if (k === nN - 1) break;
      const seq = [1, 2, 3, 3, 3, 3, 3, 3, 2, 1];
      for (const s of seq) {
        kind[j] = s;
        if (s === 1) {
          L[j] = P.paraLength1;
          dIn[j] = g.paraD1;
          space[j] = P.spaceP1;
        } else if (s === 2) {
          L[j] = g.paraLength2;
          dIn[j] = g.paraD2;
          space[j] = P.spaceP2;
        } else {
          L[j] = interLength;
          dIn[j] = g.axonD;
          space[j] = P.spaceI;
        }
        j++;
      }
    }
    this.kind = kind;
    this.L = L;
    // position of each compartment's centre along the fiber, µm
    const x = new Float64Array(n);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      x[i] = acc + L[i] / 2;
      acc += L[i];
    }
    this.x = x;
    this.length = acc;
    this.nodeIdx = [];
    for (let i = 0; i < n; i++) if (kind[i] === 0) this.nodeIdx.push(i);

    const cm2 = 1e-8; // µm² to cm²
    this.Cm = new Float64Array(n); // axolemma capacitance, nF
    this.Gp = new Float64Array(n); // passive axolemma conductance, µS
    this.Cmy = new Float64Array(n); // myelin capacitance, nF
    this.Gmy = new Float64Array(n); // myelin conductance, µS
    this.area = new Float64Array(n); // axolemma area, cm²
    for (let i = 0; i < n; i++) {
      const a = PI * dIn[i] * L[i] * cm2;
      this.area[i] = a;
      this.Cm[i] = 2 * a * 1e3; // 2 µF/cm²
      if (kind[i] === 1) this.Gp[i] = 0.001 * a * 1e6;
      else if (kind[i] >= 2) this.Gp[i] = 0.0001 * a * 1e6;
      if (kind[i] !== 0) {
        const outer = PI * g.D * L[i] * cm2;
        this.Cmy[i] = (P.mycm / (nl * 2)) * outer * 1e3;
        this.Gmy[i] = (P.mygm / (nl * 2)) * outer * 1e6;
      }
    }
    // couplings to the next compartment
    this.gi = new Float64Array(n); // intracellular, µS
    this.gpx = new Float64Array(n); // periaxonal, µS
    const rhoOhmCm = P.rhoa / 1e4;
    const halfRi = (i) => (rhoOhmCm * (L[i] / 2) * 1e-4) / (PI * ((dIn[i] / 2) * 1e-4) ** 2); // Ω
    const rpPerCm = (i) => (P.rhoa * 0.01) / (PI * ((dIn[i] / 2 + space[i]) ** 2 - (dIn[i] / 2) ** 2)); // MΩ/cm
    for (let i = 0; i < n - 1; i++) {
      this.gi[i] = 1e6 / (halfRi(i) + halfRi(i + 1));
      const rp = rpPerCm(i) * (L[i] / 2) * 1e-4 + rpPerCm(i + 1) * (L[i + 1] / 2) * 1e-4; // MΩ
      this.gpx[i] = 1 / rp;
    }
    // node channel densities in µS for each node
    this.nodeArea = this.area[0];
    this.q = q10s(this.celsius);
    // state
    this.vi = new Float64Array(n);
    this.ve = new Float64Array(n);
    this.eext = new Float64Array(n);
    this.eextPrev = new Float64Array(n);
    this.iinj = new Float64Array(n);
    const nn = this.nodeIdx.length;
    this.m = new Float64Array(nn);
    this.h = new Float64Array(nn);
    this.mp = new Float64Array(nn);
    this.s = new Float64Array(nn);
    // solver scratch: 2x2 blocks
    this.d11 = new Float64Array(n);
    this.d12 = new Float64Array(n);
    this.d21 = new Float64Array(n);
    this.d22 = new Float64Array(n);
    this.b1 = new Float64Array(n);
    this.b2 = new Float64Array(n);
    this.Gion = new Float64Array(n);
    this.Irev = new Float64Array(n);
    this.cross = new Float64Array(nn); // last upward crossing of -20 mV, ms
    this.peak = new Float64Array(nn);
    this._r = new Float64Array(8);
  }

  reset() {
    const v0 = MRG.vRest;
    this.t = 0;
    this.vi.fill(v0);
    this.ve.fill(0);
    this.eext.fill(0);
    this.eextPrev.fill(0);
    this.iinj.fill(0);
    const r = this._r;
    const [q1, q2, q3] = this.q;
    rates(v0, q1, q2, q3, r);
    this.m.fill(r[0] / (r[0] + r[1]));
    this.h.fill(r[2] / (r[2] + r[3]));
    this.mp.fill(r[4] / (r[4] + r[5]));
    this.s.fill(r[6] / (r[6] + r[7]));
    this.cross.fill(-1);
    this.peak.fill(v0);
    this.crossings = [];
    this.vPrev = new Float64Array(this.nodeIdx.length).fill(v0);
  }

  // membrane potential (inside minus periaxonal) of compartment i
  V(i) {
    return this.vi[i] - this.ve[i];
  }

  nodeV(k) {
    const i = this.nodeIdx[k];
    return this.vi[i] - this.ve[i];
  }

  step() {
    const n = this.n;
    const dt = this.dt;
    const P = MRG;
    const [q1, q2, q3] = this.q;
    const r = this._r;
    const vi = this.vi;
    const ve = this.ve;
    const Gion = this.Gion;
    const Irev = this.Irev;
    const area = this.area;
    // 1. gates at the nodes (exponential Euler at the present voltage)
    const nodes = this.nodeIdx;
    const gNap = P.gNap * this.gNapScale;
    for (let k = 0; k < nodes.length; k++) {
      const i = nodes[k];
      const v = vi[i] - ve[i];
      rates(v, q1, q2, q3, r);
      let a = r[0];
      let b = r[1];
      let tau = 1 / (a + b);
      this.m[k] = a * tau + (this.m[k] - a * tau) * Math.exp(-dt / tau);
      a = r[2];
      b = r[3];
      tau = 1 / (a + b);
      this.h[k] = a * tau + (this.h[k] - a * tau) * Math.exp(-dt / tau);
      a = r[4];
      b = r[5];
      tau = 1 / (a + b);
      this.mp[k] = a * tau + (this.mp[k] - a * tau) * Math.exp(-dt / tau);
      a = r[6];
      b = r[7];
      tau = 1 / (a + b);
      this.s[k] = a * tau + (this.s[k] - a * tau) * Math.exp(-dt / tau);
      const m = this.m[k];
      const mp = this.mp[k];
      const gna = P.gNaf * m * m * m * this.h[k];
      const gnp = gNap * mp * mp * mp;
      const gk = P.gKs * this.s[k];
      const A = area[i] * 1e6; // S/cm² -> µS
      Gion[i] = (gna + gnp + gk + P.gL) * A;
      Irev[i] = ((gna + gnp) * P.eNa + gk * P.eK + P.gL * P.eL) * A;
    }
    for (let i = 0; i < n; i++) {
      if (this.kind[i] !== 0) {
        Gion[i] = this.Gp[i];
        Irev[i] = this.Gp[i] * P.vRest;
      }
    }
    // 2. implicit step of both cables: block-tridiagonal solve
    const d11 = this.d11;
    const d12 = this.d12;
    const d21 = this.d21;
    const d22 = this.d22;
    const b1 = this.b1;
    const b2 = this.b2;
    const gi = this.gi;
    const gp = this.gpx;
    const eext = this.eext;
    const eprev = this.eextPrev;
    for (let i = 0; i < n; i++) {
      const Vn = vi[i] - ve[i];
      const a = this.Cm[i] / dt + Gion[i];
      const giL = i > 0 ? gi[i - 1] : 0;
      const giR = i < n - 1 ? gi[i] : 0;
      d11[i] = a + giL + giR;
      d12[i] = -a;
      b1[i] = (this.Cm[i] / dt) * Vn + Irev[i] + this.iinj[i];
      if (this.kind[i] === 0) {
        // the node is open to the outside: periaxonal = extracellular
        d21[i] = 0;
        d22[i] = 1;
        b2[i] = eext[i];
      } else {
        const gpL = i > 0 ? gp[i - 1] : 0;
        const gpR = i < n - 1 ? gp[i] : 0;
        const cmy = this.Cmy[i] / dt;
        d21[i] = -a;
        d22[i] = a + gpL + gpR + cmy + this.Gmy[i];
        b2[i] = (cmy + this.Gmy[i]) * eext[i] + cmy * (ve[i] - eprev[i]) - (this.Cm[i] / dt) * Vn - Irev[i];
      }
    }
    // forward elimination; off-diagonal blocks are diag(-gi, -gp), and
    // zero in the periaxonal row of a node
    for (let i = 1; i < n; i++) {
      // lower block of row i couples to i-1
      const l1 = -gi[i - 1];
      const l2 = this.kind[i] === 0 ? 0 : -gp[i - 1];
      // upper block of row i-1 couples to i
      const u1 = -gi[i - 1];
      const u2 = this.kind[i - 1] === 0 ? 0 : -gp[i - 1];
      // inverse of the previous (already reduced) diagonal block
      const p11 = d11[i - 1];
      const p12 = d12[i - 1];
      const p21 = d21[i - 1];
      const p22 = d22[i - 1];
      const det = p11 * p22 - p12 * p21;
      const i11 = p22 / det;
      const i12 = -p12 / det;
      const i21 = -p21 / det;
      const i22 = p11 / det;
      // M = Lblock * inv(prev)
      const m11 = l1 * i11;
      const m12 = l1 * i12;
      const m21 = l2 * i21;
      const m22 = l2 * i22;
      // D_i -= M * Ublock(i-1) where Ublock = diag(u1, u2)
      d11[i] -= m11 * u1;
      d12[i] -= m12 * u2;
      d21[i] -= m21 * u1;
      d22[i] -= m22 * u2;
      b1[i] -= m11 * b1[i - 1] + m12 * b2[i - 1];
      b2[i] -= m21 * b1[i - 1] + m22 * b2[i - 1];
    }
    // back substitution
    for (let i = n - 1; i >= 0; i--) {
      let r1 = b1[i];
      let r2 = b2[i];
      if (i < n - 1) {
        const u1 = -gi[i];
        const u2 = this.kind[i] === 0 ? 0 : -gp[i];
        r1 -= u1 * vi[i + 1];
        r2 -= u2 * ve[i + 1];
      }
      const det = d11[i] * d22[i] - d12[i] * d21[i];
      vi[i] = (d22[i] * r1 - d12[i] * r2) / det;
      ve[i] = (d11[i] * r2 - d21[i] * r1) / det;
    }
    for (let i = 0; i < n; i++) eprev[i] = eext[i];
    this.t += dt;
    // 3. bookkeeping: spikes passing each node (time interpolated within
    // the step at which the voltage crosses -20 mV)
    const vPrev = this.vPrev;
    for (let k = 0; k < nodes.length; k++) {
      const v = vi[nodes[k]] - ve[nodes[k]];
      if (v > this.peak[k]) this.peak[k] = v;
      if (v > -20 && vPrev[k] <= -20) {
        const tc = this.t - dt + (dt * (-20 - vPrev[k])) / (v - vPrev[k]);
        this.cross[k] = tc;
        this.crossings.push([k, tc]);
      }
      vPrev[k] = v;
    }
  }
}

// Conduction speed (m/s) of a fiber: stimulate one end, time the spike
// between two nodes well away from both ends. Returns null when the spike
// does not get through (conduction block).
export function conductionVelocity(opts = {}) {
  const f = new MyelinatedFiber({ nodes: 21, ...opts });
  const k1 = 5;
  const k2 = 15;
  const stimNode = f.nodeIdx[1];
  const tEnd = opts.tEnd ?? 6;
  const pulse = opts.pulse ?? 0.1;
  const amp = opts.amp ?? 4; // nA, well above threshold
  while (f.t < tEnd) {
    f.iinj[stimNode] = f.t < pulse ? amp : 0;
    f.step();
    if (f.cross[k2] > 0) break;
  }
  if (!(f.cross[k1] > 0 && f.cross[k2] > 0)) return { cv: null, fiber: f };
  const dx = f.x[f.nodeIdx[k2]] - f.x[f.nodeIdx[k1]]; // µm
  const dtm = f.cross[k2] - f.cross[k1]; // ms
  return { cv: (dx / dtm) * 1e-3, fiber: f, peak: f.peak[k2] };
}
