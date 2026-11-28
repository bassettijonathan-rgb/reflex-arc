// Longer runs of the whole model: the withdrawal from a tack, the H-reflex
// recruitment curve, inhibition and its loss, lesions, and a long rest.
// About a minute in all.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim } from '../../src/sim/engine.js';
import { kneeJerk, tack, hmCurve, reciprocal } from '../../src/sim/experiments.js';

test('stepping on a tack: withdrawal, crossed extension, then pain', () => {
  const r = tack({});
  const f = r.firsts;
  assert.ok(f['arrive.L.Ad'] > 60 && f['arrive.L.Ad'] < 140, `A-delta arrives at ${f['arrive.L.Ad']} ms`);
  assert.ok(f['emg.L.H'] > 85 && f['emg.L.H'] < 150, `flexor EMG at ${f['emg.L.H']} ms`);
  assert.ok(f['fire.R.MNQ'] !== undefined, 'the right extensors are excited');
  assert.ok(f['bend.L'] < f['felt.first'], 'the knee bends before the pain is felt');
  assert.ok(f['felt.second'] - f['felt.first'] > 700, 'the burning pain comes later');
  assert.ok(r.maxFlexL > 10, `left knee bends ${r.maxFlexL} degrees`);
  // the left extensors stay quiet while the withdrawal starts
  const early = tack({}, { ms: 220 });
  assert.ok(early.lmnqSpikes <= 2, `left quadriceps fired ${early.lmnqSpikes} spikes in 220 ms`);
});

test('the same tack trial runs the same every time', () => {
  assert.deepEqual(tack({}, { ms: 300 }).firsts, tack({}, { ms: 300 }).firsts);
});

test('strychnine turns withdrawal into co-contraction', () => {
  const healthy = tack({}, { ms: 400 });
  const r = tack({ strychnine: 1 }, { ms: 400 });
  assert.ok(r.lmnqSpikes >= 2 * Math.max(1, healthy.lmnqSpikes), `left quadriceps ${healthy.lmnqSpikes} -> ${r.lmnqSpikes} spikes`);
});

test('H-reflex: Ia fibers first, then the M-wave takes over', async () => {
  const curve = await hmCurve({}, [1.8, 2.0, 2.4, 4.6]);
  const [weak, , mid, strong] = curve;
  assert.ok(weak.H > 0.3 && weak.M < 0.2, `1.8 mA: H ${weak.H}, M ${weak.M}`);
  assert.ok(mid.M > 5, `2.4 mA: M ${mid.M}`);
  assert.ok(strong.H < 0.3 * Math.max(...curve.map((c) => c.H)), `4.6 mA: H ${strong.H}`);
  assert.ok(strong.mLatency > 3 && strong.mLatency < 7, `M latency ${strong.mLatency}`);
});

test('reciprocal inhibition follows excitation by about a millisecond, and strychnine removes it', async () => {
  const r = await reciprocal({}, { trials: 6 });
  assert.ok(r.ipspDelay > 0.3 && r.ipspDelay < 2.5, `IPSP delay ${r.ipspDelay} ms`);
  assert.ok(r.ipspDepth > 0.4, `IPSP depth ${r.ipspDepth} mV`);
  const s = await reciprocal({ strychnine: 1 }, { trials: 6 });
  assert.ok(s.ipspDepth < 0.3 * r.ipspDepth, `with strychnine ${s.ipspDepth} mV`);
});

test('lesions: cut roots abolish the knee jerk, lost myelin slows it', () => {
  const healthy = kneeJerk({});
  const cut = kneeJerk({ rootCut: 1 });
  assert.equal(cut.mnqSpikes, 0, 'no motor neuron fires without the dorsal roots');
  const gbs = kneeJerk({ myelin: 0.35 });
  assert.ok(gbs.emgLatency > healthy.emgLatency + 2, `latency ${healthy.emgLatency} -> ${gbs.emgLatency} ms`);
});

test('three seconds at rest: stable, spindles tick over slowly', () => {
  const sim = createSim({ seed: 'long-rest', scene: 'tack' });
  let ia = 0;
  let motor = 0;
  const arrives = sim.afferentArrives.bind(sim);
  sim.afferentArrives = (P, i, t) => {
    if (P.id === 'L.IaQ' && t > 500) ia += 1;
    arrives(P, i, t);
  };
  const fired = sim.cellFired.bind(sim);
  sim.cellFired = (P, i, t) => {
    if (P.meta.type === 'motor') motor += 1;
    fired(P, i, t);
  };
  sim.run(3000);
  const rate = ia / sim.pools['L.IaQ'].n / 2.5;
  assert.ok(rate > 0.5 && rate < 20, `Ia rest rate ${rate} per second`);
  assert.equal(motor, 0, 'no motor neuron fires at rest');
  for (const P of sim.poolList) {
    if (P.meta.type === 'afferent') continue;
    const v = P.meta.type === 'motor' ? P.pool.vs : P.pool.v;
    for (let i = 0; i < P.n; i++) assert.ok(Number.isFinite(v[i]) && v[i] > -100 && v[i] < 60);
  }
});
