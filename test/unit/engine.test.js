// Fast checks of the model: it is deterministic, quiet at rest, and the knee
// jerk runs its course with sensible timing.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, DT } from '../../src/sim/engine.js';
import { kneeJerk, speeds } from '../../src/sim/experiments.js';

function voltages(sim) {
  const out = [];
  for (const P of sim.poolList) {
    if (P.meta.type === 'afferent') continue;
    const v = P.meta.type === 'motor' ? P.pool.vs : P.pool.v;
    for (let i = 0; i < P.n; i++) out.push(v[i]);
  }
  return out;
}

test('the same settings give exactly the same run', () => {
  const a = createSim({ seed: 'unit' });
  const b = createSim({ seed: 'unit' });
  a.run(30);
  b.run(30);
  assert.deepEqual(voltages(a), voltages(b));
});

test('another trial keeps the cells but draws other random release', () => {
  const a = createSim({ seed: 'unit', trial: 0 });
  const b = createSim({ seed: 'unit', trial: 7 });
  assert.deepEqual(
    a.pools['L.MNQ'].D ? Array.from(a.pools['L.MNQ'].D) : null,
    b.pools['L.MNQ'].D ? Array.from(b.pools['L.MNQ'].D) : null,
  );
  a.run(40);
  b.run(40);
  assert.notDeepEqual(voltages(a), voltages(b));
});

test('at rest every voltage stays finite and no motor neuron fires', () => {
  const sim = createSim({ seed: 'rest' });
  let motorSpikes = 0;
  const fired = sim.cellFired.bind(sim);
  sim.cellFired = (P, i, t) => {
    if (P.meta.type === 'motor') motorSpikes += 1;
    fired(P, i, t);
  };
  sim.run(200);
  for (const v of voltages(sim)) {
    assert.ok(Number.isFinite(v), 'voltage is a number');
    assert.ok(v > -100 && v < 60, `voltage ${v} in range`);
  }
  assert.equal(motorSpikes, 0);
});

test('nerve fibers conduct at their real speeds', () => {
  const s = speeds({});
  assert.ok(s.Ia > 50 && s.Ia < 80, `Ia ${s.Ia}`);
  assert.ok(s.motor > 40 && s.motor < 65, `motor ${s.motor}`);
  assert.ok(s.motor < s.Ia, 'motor axons are slower than Ia fibers');
  assert.ok(s.Ad > 5 && s.Ad < 30, `A-delta ${s.Ad}`);
  assert.ok(s.C > 0.5 && s.C < 2, `C ${s.C}`);
  const cold = speeds({ limbTemp: 25 });
  assert.ok(cold.Ia < s.Ia - 10, 'cold slows conduction');
});

test('a tap makes the knee jerk, in the right order', () => {
  const r = kneeJerk({});
  const f = r.firsts;
  assert.ok(f['fire.L.IaQ'] < f['arrive.L.IaQ'], 'spindles fire before the volley reaches the cord');
  assert.ok(f['arrive.L.IaQ'] < f['fire.L.MNQ'], 'motor neurons fire after the volley arrives');
  assert.ok(f['fire.L.MNQ'] < f['emg.L.Q'], 'the EMG follows the motor neurons');
  assert.ok(r.emgLatency > 16 && r.emgLatency < 24, `EMG latency ${r.emgLatency} ms`);
  assert.ok(r.kick > 2, `kick ${r.kick} degrees`);
  assert.ok(r.synapticDelay > 0.3 && r.synapticDelay < 1, `synaptic delay ${r.synapticDelay} ms`);
  assert.ok(DT === 0.01);
});
