// The Validation tab: the model's numbers against what is measured in people
// (and, where human data are missing, in cats). Every check runs the model
// afresh; the page shows the results computed when it was built and can run
// them again.

import { kneeJerk, reciprocal, tack, shock, hmCurve, speeds } from './experiments.js';

const pause = () => new Promise((res) => setTimeout(res, 0));

// groups of checks that share runs of the model
const GROUPS = [
  {
    id: 'speeds',
    title: 'Conduction speeds',
    weight: 2,
    async run() {
      const warm = speeds({ limbTemp: 35 });
      const cold = speeds({ limbTemp: 25 });
      return { warm, cold };
    },
    checks: [
      {
        id: 'cv-ia',
        name: 'Ia fibers from muscle spindles conduct fast',
        target: [50, 80],
        unit: 'm/s',
        source: 'Large group I afferents of human leg nerves: roughly 50–75 m/s.',
        value: (r) => r.warm.Ia,
      },
      {
        id: 'cv-motor',
        name: 'Motor axons conduct a little slower than Ia fibers',
        target: [40, 65],
        unit: 'm/s',
        source: 'Motor nerve conduction in the human leg: about 40–60 m/s.',
        value: (r) => r.warm.motor,
      },
      {
        id: 'cv-ad',
        name: 'A-delta pain fibers (thin, myelinated)',
        target: [5, 30],
        unit: 'm/s',
        source: 'A-delta fibers: about 5–30 m/s.',
        value: (r) => r.warm.Ad,
      },
      {
        id: 'cv-c',
        name: 'C pain fibers (no myelin) crawl',
        target: [0.5, 2],
        unit: 'm/s',
        source: 'Unmyelinated C fibers: about 0.5–2 m/s.',
        value: (r) => r.warm.C,
      },
      {
        id: 'cv-cold',
        name: 'Cooling the leg slows conduction',
        target: [1.2, 2.6],
        unit: 'm/s per °C',
        source: 'Clinical rule of thumb for fast fibers: about 1.5–2.5 m/s slower per °C of cooling.',
        value: (r) => (r.warm.Ia - r.cold.Ia) / 10,
      },
    ],
  },
  {
    id: 'knee',
    title: 'Knee jerk',
    weight: 5,
    async run() {
      const normal = kneeJerk({}, { strength: 3, ms: 450 });
      await pause();
      const weak = kneeJerk({}, { strength: 2, ms: 40 });
      return { normal, weak };
    },
    checks: [
      {
        id: 'syn-delay',
        name: 'Synaptic delay in the cord',
        target: [0.3, 1.0],
        unit: 'ms',
        source: 'Fast central synapses: about 0.5 ms from the spike reaching the terminal to the transmitter acting (Eccles).',
        value: (r) => r.normal.synapticDelay,
        digits: 2,
      },
      {
        id: 'knee-latency',
        name: 'Tap to quadriceps EMG',
        target: [16, 24],
        unit: 'ms',
        source: 'Patellar reflex latency in adults: about 18–23 ms, longer in tall people.',
        value: (r) => r.normal.emgLatency,
      },
      {
        id: 'knee-kick',
        name: 'The leg kicks visibly',
        target: [2, 25],
        unit: '° of extension',
        source: 'A normal knee jerk swings the lower leg forward by a few to about twenty degrees.',
        value: (r) => r.normal.kick,
      },
      {
        id: 'size',
        name: 'Size principle: a weak tap fires the smallest motor neurons',
        target: [0.75, 1],
        unit: 'share among the smallest',
        source: 'Henneman (1957): motor neurons are recruited from small to large.',
        value: (r) => {
          const c = r.weak.mnqCells;
          if (!c.length) return 0;
          return c.filter((i) => i < c.length + 1).length / c.length;
        },
        digits: 2,
      },
    ],
  },
  {
    id: 'recip',
    title: 'Reciprocal inhibition',
    weight: 3,
    async run() {
      const normal = await reciprocal({});
      const strych = await reciprocal({ strychnine: 1 });
      return { normal, strych };
    },
    checks: [
      {
        id: 'ipsp-delay',
        name: 'The antagonist IPSP comes one synapse after the EPSP',
        target: [0.5, 2.0],
        unit: 'ms later',
        source: 'Disynaptic Ia inhibition starts about 0.8–1 ms after the monosynaptic EPSP (Eccles et al. 1956). Measured as there: spindle nerves cut, a shock that fires the quadriceps Ia fibers but no motor axon, 12 trials.',
        value: (r) => r.normal.ipspDelay,
        digits: 2,
      },
      {
        id: 'ipsp-size',
        name: 'The IPSP is a few millivolts',
        target: [0.5, 5],
        unit: 'mV',
        source: 'Disynaptic reciprocal IPSPs in motor neurons: about 1–4 mV.',
        value: (r) => r.normal.ipspDepth,
        digits: 2,
      },
      {
        id: 'strychnine-ipsp',
        name: 'Strychnine (glycine blocked) abolishes the IPSP',
        target: [-1, 0.3],
        unit: 'of the normal IPSP',
        source: 'Strychnine blocks the glycine receptors of Ia inhibitory interneuron synapses.',
        value: (r) => r.strych.ipspDepth / Math.max(0.01, r.normal.ipspDepth),
        digits: 2,
      },
    ],
  },
  {
    id: 'hm',
    title: 'H-reflex and M-wave',
    weight: 4,
    async run(progress) {
      const levels = [1.6, 1.7, 1.8, 1.9, 2.0, 2.2, 2.4, 2.6, 2.9, 3.3, 3.8, 4.6];
      const curve = await hmCurve({}, levels, (p) => progress?.(p.done / p.total));
      const strong = shock({}, { mA: 4.6 });
      return { curve, strong };
    },
    checks: [
      {
        id: 'h-first',
        name: 'Weak shocks give an H-reflex before any M-wave',
        target: [1, 1],
        unit: '',
        format: (v) => (v ? 'yes' : 'no'),
        source: 'With 1 ms pulses the H-reflex appears at weaker shocks than the M-wave (Ia fibers have lower thresholds).',
        value: (r) => {
          const hT = r.curve.find((x) => x.H > 0.2)?.mA ?? Infinity;
          const mT = r.curve.find((x) => x.M > 0.2)?.mA ?? Infinity;
          return hT < mT ? 1 : 0;
        },
      },
      {
        id: 'h-gone',
        name: 'Strong shocks make the H-reflex vanish (collision)',
        target: [0, 0.2],
        unit: 'of the largest H',
        source: 'At supramaximal strength the antidromic motor spikes collide with the reflex spikes: only the M-wave (and F-waves) remain.',
        value: (r) => {
          const hmax = Math.max(...r.curve.map((x) => x.H));
          return r.curve[r.curve.length - 1].H / Math.max(0.01, hmax);
        },
        digits: 2,
      },
      {
        id: 'h-ratio',
        name: 'The largest H is a fraction of the largest M',
        target: [0.05, 0.6],
        unit: 'Hmax / Mmax',
        source: 'In healthy people Hmax is usually 5–60% of Mmax, smaller in the quadriceps than in the calf.',
        value: (r) => Math.max(...r.curve.map((x) => x.H)) / Math.max(0.01, ...r.curve.map((x) => x.M)),
        digits: 2,
      },
      {
        id: 'm-latency',
        name: 'M-wave latency from the groin',
        target: [3, 7],
        unit: 'ms',
        source: 'Femoral nerve stimulated below the inguinal ligament, recorded on the quadriceps: about 4–6 ms.',
        value: (r) => r.strong.mLatency,
        digits: 2,
      },
      {
        id: 'h-latency',
        name: 'H-reflex latency',
        target: [13, 22],
        unit: 'ms',
        source: 'Quadriceps H-reflex after femoral nerve stimulation: about 15–20 ms.',
        value: (r) => r.curve.find((x) => x.H > 0.2)?.hLatency ?? null,
        digits: 2,
      },
      {
        id: 'renshaw',
        name: 'Renshaw cells fire a high-frequency burst',
        target: [500, 1600],
        unit: 'Hz at the peak',
        source: 'After an antidromic volley Renshaw cells fire bursts that start at up to about 1,500 Hz (Eccles et al. 1954).',
        value: (r) => r.strong.rcFastest,
        digits: 0,
      },
    ],
  },
  {
    id: 'tack',
    title: 'Stepping on a tack',
    weight: 8,
    async run() {
      const r = tack({}, { ms: 1800 });
      await pause();
      const s = tack({ strychnine: 1 }, { ms: 400 });
      return { r, s };
    },
    checks: [
      {
        id: 'withdrawal',
        name: 'Tack to hamstring EMG (withdrawal reflex)',
        target: [85, 150],
        unit: 'ms',
        source: 'Nociceptive withdrawal reflex of the hamstrings: about 90–130 ms for a stimulus at the foot.',
        value: (r) => r.r.firsts['emg.L.H'] ?? null,
        digits: 0,
      },
      {
        id: 'reflex-first',
        name: 'The foot moves before the pain is felt',
        target: [5, 400],
        unit: 'ms earlier',
        source: 'Withdrawal is spinal: it does not wait for the brain.',
        value: (r) => (r.r.firsts['felt.first'] ?? NaN) - (r.r.firsts['bend.L'] ?? NaN),
        digits: 0,
      },
      {
        id: 'crossed',
        name: 'The other leg stiffens (crossed extensor)',
        target: [0, 60],
        unit: 'ms after the flexor',
        source: 'The opposite quadriceps contracts shortly after the withdrawing leg flexes, to carry the weight.',
        value: (r) => (r.r.firsts['emg.R.Q'] ?? NaN) - (r.r.firsts['emg.L.H'] ?? NaN),
        digits: 0,
      },
      {
        id: 'second-pain',
        name: 'Second (burning) pain comes later',
        target: [0.7, 1.6],
        unit: 's after the first',
        source: 'For a stimulus on the foot, second pain follows first pain by about one second (C fibers, ~1 m/s).',
        value: (r) => ((r.r.firsts['felt.second'] ?? NaN) - (r.r.firsts['felt.first'] ?? NaN)) / 1000,
        digits: 2,
      },
      {
        id: 'strychnine-cocontraction',
        name: 'Strychnine turns withdrawal into co-contraction',
        target: [2, 100],
        unit: '× normal quadriceps firing',
        source: 'Without glycine the extensor is no longer silenced: limbs stiffen, as in strychnine poisoning.',
        value: (r) => r.s.lmnqSpikes / Math.max(1, r.r.lmnqSpikes),
        digits: 1,
      },
    ],
  },
  {
    id: 'lab',
    title: 'Disease and manoeuvres',
    weight: 9,
    async run() {
      // motor neuron spikes of one tap, averaged over three trials
      const spikes = async (settings) => {
        let n = 0;
        for (const trial of [1, 2, 3]) {
          n += kneeJerk({ ...settings, trial }, { ms: 40 }).mnqSpikes / 3;
          await pause();
        }
        return n;
      };
      const base = kneeJerk({}, { ms: 450 });
      await pause();
      const n0 = await spikes({});
      const nJ = await spikes({ jendrassik: 1 });
      const nS = await spikes({ sci: 1 });
      const cut = kneeJerk({ rootCut: 1 }, { ms: 60 });
      await pause();
      const gbs1 = kneeJerk({ myelin: 0.35 }, { ms: 60 });
      await pause();
      const gbs2 = kneeJerk({ myelin: 0.15 }, { ms: 450 });
      return { base, n0, nJ, nS, cut, gbs1, gbs2 };
    },
    checks: [
      {
        id: 'jendrassik',
        name: 'Jendrassik manoeuvre enlarges the knee jerk',
        target: [1.2, 5],
        unit: '× motor neurons firing',
        source: 'Pulling the hooked fingers apart reinforces tendon reflexes (less presynaptic inhibition, more fusimotor drive).',
        value: (r) => r.nJ / Math.max(0.5, r.n0),
        digits: 2,
      },
      {
        id: 'sci',
        name: 'Spinal cord injury: hyperreflexia',
        target: [1.25, 20],
        unit: '× motor neurons firing',
        source: 'Below a chronic cord lesion tendon reflexes become brisk (lost descending inhibition, stronger PICs).',
        value: (r) => r.nS / Math.max(0.5, r.n0),
        digits: 2,
      },
      {
        id: 'root-cut',
        name: 'Cutting the dorsal roots abolishes the reflex',
        target: [0, 0],
        unit: 'motor neuron spikes',
        source: 'Sherrington (1898): no sensory input, no reflex.',
        value: (r) => r.cut.mnqSpikes,
        digits: 0,
      },
      {
        id: 'gbs-slow',
        name: 'Losing myelin delays the reflex',
        target: [2, 20],
        unit: 'ms later (35% myelin)',
        source: 'Demyelinating neuropathy (Guillain–Barré) slows conduction and disperses volleys.',
        value: (r) => (r.gbs1.emgLatency ?? NaN) - (r.base.emgLatency ?? NaN),
        digits: 1,
      },
      {
        id: 'gbs-weak',
        name: '…and weakens it until it is almost gone',
        target: [0, 0.4],
        unit: 'of the normal kick (15% myelin)',
        source: 'Lost or reduced tendon reflexes are an early sign of Guillain–Barré syndrome.',
        value: (r) => r.gbs2.kick / Math.max(0.1, r.base.kick),
        digits: 2,
      },
    ],
  },
];

export function checkList() {
  const out = [];
  for (const g of GROUPS) for (const c of g.checks) out.push({ group: g.id, groupTitle: g.title, id: c.id, name: c.name, target: c.target, unit: c.unit, source: c.source });
  return out;
}

function judge(c, v) {
  if (v === null || v === undefined || Number.isNaN(v)) return false;
  return v >= c.target[0] - 1e-9 && v <= c.target[1] + 1e-9;
}

// run all checks (or those of the groups in `only`); onProgress gets
// {overall 0..1, group}
export async function runValidation(onProgress, only = null, cancelled = null) {
  const t0 = Date.now();
  const groups = GROUPS.filter((g) => !only || only.includes(g.id));
  const total = groups.reduce((s, g) => s + g.weight, 0);
  let done = 0;
  const checks = [];
  for (const g of groups) {
    if (cancelled?.()) break;
    onProgress?.({ overall: done / total, group: g.title });
    const gt = Date.now();
    const res = await g.run((f) => onProgress?.({ overall: (done + g.weight * f) / total, group: g.title }));
    for (const c of g.checks) {
      let v = null;
      try {
        v = c.value(res);
      } catch {
        v = null;
      }
      if (typeof v === 'number' && !Number.isFinite(v)) v = null;
      checks.push({
        group: g.id,
        groupTitle: g.title,
        id: c.id,
        name: c.name,
        target: c.target,
        unit: c.unit,
        source: c.source,
        digits: c.digits ?? 1,
        bool: !!c.format,
        value: v,
        pass: judge(c, v),
        seconds: (Date.now() - gt) / 1000,
      });
    }
    done += g.weight;
    onProgress?.({ overall: done / total, group: g.title });
    await pause();
  }
  const passed = checks.filter((c) => c.pass).length;
  return { passed, total: checks.length, checks, seconds: (Date.now() - t0) / 1000 };
}
