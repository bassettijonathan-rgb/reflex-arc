// The body around the spinal cord: sense organs, muscles and the legs.
//
// Sense organs turn a physical quantity into a current for the spike-
// encoding membrane at the start of each sensory fiber:
//  - muscle spindle (Ia): stretch and stretch velocity of the muscle
//    fibers, after the Ia model of Prochazka & Gorassini (1998), plus the
//    extra sensitivity to sudden stretch that makes the initial burst;
//  - Golgi tendon organ (Ib): tendon force and its rate of rise;
//  - pain endings (A-delta, C): pressure above a high threshold.
//
// Muscles are motor units (Fuglevand et al. 1993): each spike that reaches
// the muscle makes a twitch, twitches add up and saturate, and the force is
// shaped by fiber length and speed (Hill). Each motor unit's spike also adds
// a motor unit action potential to the EMG.
//
// Units: N, mm, ms (forces in newtons, lengths in mm, time in ms).

// ---------------------------------------------------------------- muscles
// neuromuscular transmission and spread of the end plate potential, ms
export const NMJ_DELAY = 0.6;

export class Muscle {
  // units: array of { twitch (N), ct (contraction time, ms), muap (mV),
  // muapWidth (ms) }
  constructor({ name, units, l0, fiberRest, tendonK, moment, seed }) {
    this.name = name;
    this.units = units;
    this.n = units.length;
    this.l0 = l0; // optimal fiber length, mm
    this.fiberRest = fiberRest; // fiber length at the reference posture, mm
    this.tendonK = tendonK; // series elastic stiffness, N/mm
    this.moment = moment; // moment arm at the knee, mm
    this.seed = seed;
    // twitch filters: three first-order stages with time constant ct/2, so a
    // spike gives a twitch (t/τ)² e^(-t/τ) that peaks at the contraction time
    // and relaxes about as fast as it rose
    this.s1 = new Float64Array(this.n);
    this.s2 = new Float64Array(this.n);
    this.x = new Float64Array(this.n);
    this.dec = Float64Array.from(units, (u) => Math.exp(-0.01 / (u.ct / 2)));
    this.lastSpike = new Float64Array(this.n).fill(-1e9);
    this.emg = 0; // mV
    this.emgQueue = []; // [{t0, amp, w}]
    this.reset();
  }

  reset() {
    this.s1.fill(0);
    this.s2.fill(0);
    this.x.fill(0);
    this.lastSpike.fill(-1e9);
    this.emgQueue = [];
    this.emg = 0;
    this.force = 0;
    this.active = 0;
    this.fiber = this.fiberRest; // fiber length, mm
    this.fiberV = 0; // mm/ms, positive when lengthening
    this.mtuExtra = 0; // stretch imposed from outside (the hammer), mm
    this.prevMtu = undefined;
  }

  // a motor axon spike reaches the end plates of unit i at time t
  spike(i, t) {
    const u = this.units[i];
    // peak of (t/τ)² e^(-t/τ) / 2 is 2 e^-2
    this.s1[i] += u.twitch / (2 * Math.exp(-2));
    this.lastSpike[i] = t;
    // the motor unit's action potential in the EMG starts once the
    // transmitter has crossed the neuromuscular junction
    this.emgQueue.push({ t0: t + NMJ_DELAY, amp: u.muap, w: u.muapWidth ?? 1.6 });
  }

  // fiberStretch: length of the muscle-tendon unit minus its reference, mm
  step(t, dt, mtuDelta) {
    let fsum = 0;
    let act = 0;
    for (let i = 0; i < this.n; i++) {
      const u = this.units[i];
      // three-stage twitch filter (exact for dt = 0.01 ms)
      const d = this.dec[i];
      const s1 = this.s1[i];
      const s2 = this.s2[i];
      this.x[i] = this.x[i] * d + s2 * (1 - d);
      this.s2[i] = s2 * d + s1 * (1 - d);
      this.s1[i] = s1 * d;
      // summation saturates at the unit's tetanic force
      const tet = u.twitch / 0.22;
      const f = tet * Math.tanh(Math.max(0, this.x[i]) / tet);
      fsum += f;
      act += f / tet;
    }
    this.active = act / this.n;
    // length of the muscle-tendon unit; the fibers are shorter by the
    // stretch of the tendon, which grows with the force
    const mtu = this.fiberRest + mtuDelta + this.mtuExtra;
    const mtuV = this.prevMtu === undefined ? 0 : (mtu - this.prevMtu) / dt;
    this.prevMtu = mtu;
    const lf = mtu - this.force / this.tendonK;
    this.fiberV = (lf - this.fiber) / dt;
    this.fiber = lf;
    // Hill: force-length and force-velocity. The speed is that of the whole
    // muscle-tendon unit (L0 per s), which keeps the force smooth.
    const L = lf / this.l0;
    const fl = Math.exp(-(((L - 1) / 0.45) ** 2));
    const vs = (-mtuV * 1000) / this.l0; // shortening speed, L0/s
    const vmax = 10;
    let fv;
    if (vs >= 0) fv = Math.max(0, (1 - vs / vmax) / (1 + vs / (0.25 * vmax)));
    else fv = 1.5 - 0.5 / (1 + (4 * -vs) / vmax);
    // passive fibers resist stretch beyond the resting length (the tension
    // they already carry at rest is part of the leg's resting balance)
    const Lr = this.fiberRest / this.l0;
    const passive = L > Lr ? 30 * (Math.exp(6 * (L - Lr)) - 1) : 0;
    const target = fsum * fl * fv + passive;
    // the tendon passes force on with a short delay (it has to stretch)
    this.force += (target - this.force) * Math.min(1, dt / 2);
    // EMG: sum of biphasic motor unit potentials, each rising smoothly from
    // the moment its end plate fires
    let e = 0;
    const q = this.emgQueue;
    for (let k = q.length - 1; k >= 0; k--) {
      const m = q[k];
      const s = t - m.t0;
      if (s > 6 * m.w) {
        q.splice(k, 1);
        continue;
      }
      if (s < 0) continue;
      const z = (s - 1.8 * m.w) / m.w;
      const u = s / (0.6 * m.w);
      const ramp = u < 1 ? u * u * (3 - 2 * u) : 1;
      e += m.amp * ramp * -z * Math.exp(0.5 - 0.5 * z * z);
    }
    this.emg = e;
    return this.force;
  }
}

// ---------------------------------------------------------------- the seated leg
// Lower leg and foot swinging about the knee, thigh held on the table.
// phi: angle of the shank from hanging straight down, radians, positive
// when the knee extends (foot moves forward and up).
export class SeatedLeg {
  constructor() {
    this.mass = 4.6; // kg, shank and foot of a 75 kg adult
    this.com = 0.27; // m from knee to centre of mass
    this.inertia = 0.42; // kg m² about the knee
    this.k = 2.0; // N m/rad passive stiffness around the resting angle
    this.b = 0.9; // N m s/rad passive damping
    this.reset();
  }

  reset() {
    this.phi = 0;
    this.w = 0;
  }

  // torque in N m (positive extends); dt in ms
  step(dt, torque) {
    const s = dt / 1000;
    const g = -this.mass * 9.81 * this.com * Math.sin(this.phi);
    const passive = -this.k * this.phi - this.b * this.w;
    // soft end stops: full extension (phi = 90°) and deep flexion (-40°)
    let stop = 0;
    if (this.phi > 1.5) stop = -200 * (this.phi - 1.5) - 5 * this.w;
    if (this.phi < -0.7) stop = -200 * (this.phi + 0.7) - 5 * this.w;
    const acc = (torque + g + passive + stop) / this.inertia;
    this.w += acc * s;
    this.phi += this.w * s;
  }

  get kneeAngleDeg() {
    // knee flexion angle: 90° when hanging, 0° when straight
    return 90 - (this.phi * 180) / Math.PI;
  }
}

// ---------------------------------------------------------------- standing leg
// Knee of a standing person. flex: knee flexion in radians (0 = straight).
// With the foot on the ground the leg carries a share of the body weight
// (load, 0..1). The weight line passes just in front of the knee, so a
// straight knee is locked against its ligaments; once the knee bends by
// more than about 0.7° the weight bends it further unless the quadriceps
// hold it. A foot in the air hangs from the knee like the seated leg. Not
// a balance model: the hip and ankle are not simulated.
export class StandingLeg {
  constructor() {
    this.weight = 736; // N, a person of 75 kg
    this.shank = 0.43; // m, knee to ankle
    this.lock = 0.005; // m, weight line in front of the straight knee
    this.b = 2; // N m s/rad
    this.reset();
  }

  reset() {
    this.flex = 0;
    this.w = 0;
    this.load = 0.5;
    this.lifted = false;
  }

  // torque in N m, positive extends; dt in ms
  step(dt, torque) {
    const s = dt / 1000;
    let tq = -torque; // flexing torque
    let inertia;
    if (!this.lifted) {
      tq += this.weight * this.load * (this.shank * Math.sin(this.flex) - this.lock);
      // part of the body moves with a loaded knee
      inertia = 0.42 + 0.5 * this.load;
    } else {
      tq -= 4.6 * 9.81 * 0.27 * Math.sin(this.flex);
      inertia = 0.42;
    }
    tq -= this.b * this.w;
    // ligaments stop the knee at full extension, the thigh stops deep flexion
    if (this.flex < 0) tq -= 3000 * this.flex + 30 * this.w;
    if (this.flex > 2.2) tq -= 3000 * (this.flex - 2.2) + 30 * this.w;
    this.w += (tq / inertia) * s;
    this.flex += this.w * s;
  }

  get kneeAngleDeg() {
    return (this.flex * 180) / Math.PI;
  }
}

// ---------------------------------------------------------------- sense organs
// Muscle spindle primary ending. Returns the drive to its spike encoder, in
// multiples of the encoder's rheobase (1 = just enough to fire), from the
// stretch of the muscle fibers (mm from rest), their speed (mm/ms) and the
// step dt (ms). After Prochazka & Gorassini (1998): rate grows with the 0.6
// power of the stretch speed and a little with length; a sudden speed-up
// adds a brief extra burst.
export class Spindle {
  constructor({ bias, dyn, stat, burstGain }) {
    this.bias = bias; // background with no stretch (fusimotor tone)
    this.dyn = dyn; // per (mm/s)^0.6
    this.stat = stat; // per mm
    this.burstGain = burstGain; // per (mm/ms) of sudden speed-up
    this.gamma = 0; // extra fusimotor drive (Jendrassik)
    this.prevV = 0;
    this.burst = 0;
  }

  drive(stretch, vel, dt) {
    const vmm = vel * 1000; // mm/s
    const dynPart = vmm > 0 ? this.dyn * vmm ** 0.6 : -this.dyn * 0.5 * (-vmm) ** 0.6;
    const dv = vel - this.prevV;
    this.prevV = vel;
    if (dv > 0) this.burst += dv * this.burstGain;
    this.burst *= Math.exp(-dt / 1.5);
    const g = 1 + this.gamma;
    return g * (this.bias + this.stat * stretch + dynPart + this.burst);
  }
}

// Golgi tendon organ: drive (rheobase multiples) from the tendon force (N)
// and its rate of rise (N/ms). The response grows steeply at low forces and
// flattens at high ones.
export function gtoDrive(force, dForce, k, kd, base) {
  return base + k * Math.sqrt(Math.max(0, force)) + kd * Math.max(0, dForce);
}
