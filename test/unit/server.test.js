// The message interface the page talks to: it starts, runs trials, replays
// them exactly and answers with complete frames.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimServer } from '../../src/sim/server.js';

function server() {
  const got = [];
  const handle = createSimServer((msg) => got.push(msg));
  return { got, handle, last: (type) => got.filter((m) => m.type === type).pop() };
}

test('init answers with the cord and a first frame', () => {
  const s = server();
  s.handle({ type: 'init', settings: { scene: 'knee' } });
  const ready = s.last('ready');
  assert.ok(ready, 'ready');
  assert.ok(ready.statics.pools.length > 20, 'pools described');
  assert.equal(ready.statics.nCells, ready.statics.pools.reduce((a, p) => a + p.n, 0));
  const frame = s.last('frame');
  assert.equal(frame.V.length, ready.statics.nCells);
});

test('a tap starts a trial whose frames carry spikes and traces', () => {
  const s = server();
  s.handle({ type: 'init', settings: { scene: 'knee' } });
  s.handle({ type: 'action', action: { kind: 'tap', strength: 3 }, trial: 1 });
  const trial = s.last('trial');
  assert.equal(trial.action.kind, 'tap');
  for (let k = 0; k < 6; k++) s.handle({ type: 'advance', ms: 5 });
  const frame = s.last('frame');
  assert.ok(frame.t - trial.t >= 29.9, 'time advanced');
  assert.ok(frame.traces && frame.traces.n > 0, 'traces');
  assert.ok(frame.firsts['emg.L.Q'] !== undefined, 'the quadriceps EMG has started by 30 ms');
});

test('replaying a trial repeats it exactly', () => {
  const run = () => {
    const s = server();
    s.handle({ type: 'init', settings: { scene: 'knee' } });
    s.handle({ type: 'action', action: { kind: 'tap', strength: 3 }, trial: 4 });
    for (let k = 0; k < 5; k++) s.handle({ type: 'advance', ms: 5 });
    const f = s.last('frame');
    return { V: Array.from(f.V), firsts: f.firsts };
  };
  assert.deepEqual(run(), run());
});

test('switching to the tack scene rebuilds the standing body', () => {
  const s = server();
  s.handle({ type: 'init', settings: { scene: 'knee' } });
  s.handle({ type: 'settings', settings: { scene: 'tack' } });
  const ready = s.last('ready');
  assert.equal(ready.statics.settings.scene, 'tack');
  s.handle({ type: 'action', action: { kind: 'tack' }, trial: 1 });
  for (let k = 0; k < 4; k++) s.handle({ type: 'advance', ms: 30 });
  const frame = s.last('frame');
  assert.ok(frame.firsts['fire.L.Ad'] !== undefined, 'pain fibers fired');
});
