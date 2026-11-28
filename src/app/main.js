// The page: runs the simulation in a worker, plays it back in slow motion,
// draws the cord and legs and the oscilloscope, and wires up the controls and
// the side panels.

import { createHost } from './host.js';
import { createStage } from './stage.js';
import { createScope } from './scope.js';
import { readColors, onThemeChange } from './colors.js';
import { createNarrator } from './narrator.js';
import { createLearn } from './learn.js';
import { createLab } from './lab.js';
import { createChecks } from './checks.js';
import { createGlossary } from './glossary.js';

const DT = 0.01;

// how much slower than life, by time since the action (ms); 0 = as fast as
// the computer can go
const AUTO = {
  rest: [[Infinity, 100]],
  tap: [
    [7.4, 400],
    [10.5, 1000],
    [20, 300],
    [30, 150],
    [100, 50],
    [500, 20],
    [Infinity, 8],
  ],
  tack: [
    [12, 150],
    [96, 40],
    [132, 150],
    [360, 25],
    [1440, 0],
    [1700, 20],
    [Infinity, 8],
  ],
  shock: [
    [20, 400],
    [40, 100],
    [Infinity, 20],
  ],
};

// a trial pauses itself here (ms after the action) when the speed is Auto
const END = { tap: 1000, tack: 2000, shock: 150 };

const $ = (id) => document.getElementById(id);

const ICONS = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>',
  pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>',
  replay: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5a5.5 5.5 0 1 1-5.2 3.7l1.4.5A4 4 0 1 0 8 4v2L4.5 3.2 8 .5z"/></svg>',
};

function main() {
  let colors = readColors();
  const stageCanvas = $('stage');
  const scopeCanvas = $('scope');
  const stage = createStage(stageCanvas, { colors });
  const scope = createScope(scopeCanvas, { colors });
  stage.setColors(colors);

  const listeners = {};
  const emit = (ev, data) => (listeners[ev] ?? []).forEach((fn) => fn(data));

  const state = {
    ready: false,
    statics: null,
    scene: 'knee',
    settings: {},
    trialNo: 0,
    lastAction: null,
    trialKind: 'rest',
    t0: 0,
    playing: true,
    speed: 'auto',
    frame: null,
    probes: [-1, -1],
    userProbes: false,
    busy: false,
    awaitTrial: false, // an action was sent and its trial has not started yet
    ended: false,
    maxKnee: { L: 0, R: 0 },
  };

  // ---------------------------------------------------------------- host
  let pending = false;
  let reqSent = 0;
  let reqMs = 0;
  let throughput = 0.2; // simulated ms per wall-clock ms, measured
  let simDue = 0;
  let dirty = true;

  const host = createHost((msg) => {
    if (msg.type === 'ready' || msg.type === 'trial') {
      const first = !state.statics;
      state.statics = msg.statics;
      state.settings = { ...msg.statics.settings };
      stage.setStatics(msg.statics);
      if (first) stage.resize();
      pending = false;
      state.ready = true;
      if (msg.type === 'trial') state.awaitTrial = false;
      // an action sent after a rebuild keeps the page waiting for its trial
      state.busy = state.awaitTrial;
      $('busy').hidden = true;
      if (msg.type === 'trial') {
        state.trialKind = msg.action.kind;
        state.t0 = msg.t;
        state.ended = false;
        state.maxKnee = { L: 0, R: 0 };
        scope.trigger(msg.t, msg.action.kind);
        narrator.trial(msg.action, msg.t);
      } else {
        state.trialKind = 'rest';
        state.t0 = msg.t;
        state.ended = false;
        scope.trigger(msg.t, 'rest');
        narrator.rest();
        if (state.probes[0] < 0 || !state.userProbes) defaultProbes();
        else sendProbes();
      }
      stage.resetBaseline();
      emit(msg.type, msg);
      updateClock();
      dirty = true;
    } else if (msg.type === 'frame') {
      onFrame(msg);
    } else if (msg.type === 'settings') {
      state.settings = { ...msg.settings };
      if (state.statics) {
        state.statics.settings = msg.settings;
        msg.fibers.forEach((f, k) => {
          state.statics.fibers[k].cv = f.cv;
        });
      }
      state.busy = state.awaitTrial;
      $('busy').hidden = true;
      emit('settings', msg.settings);
    } else if (msg.type === 'error') {
      showError(msg.message);
    }
  });

  function showError(text) {
    const el = $('error');
    el.textContent = `Something went wrong: ${text}`;
    el.hidden = false;
  }

  function onFrame(f) {
    // a frame computed before the last action or rebuild: the new trial's
    // own frames follow its 'trial' or 'ready' message
    if (state.busy) return;
    if (f.traces) {
      pending = false;
      const wall = performance.now() - reqSent;
      if (wall > 0 && reqMs > 0) {
        const tp = reqMs / Math.max(1, wall);
        throughput = throughput * 0.8 + tp * 0.2;
      }
      scope.push(f.traces);
    }
    state.frame = f;
    scope.setFirsts(f.firsts);
    // largest knee movement of the trial
    for (const side of ['L', 'R']) {
      const leg = f.legs[side];
      const a = state.scene === 'tack' ? leg.flex : leg.phi;
      if (a !== undefined) state.maxKnee[side] = Math.max(state.maxKnee[side], (a * 180) / Math.PI);
    }
    if (f.events?.length) narrator.events(f.events, f);
    stage.draw(f, { fresh: true, flashWin: flashWindow(), tail: 9 });
    dirty = true;
    emit('frame', f);
    updateClock();
    if (state.speed === 'auto' && state.trialKind !== 'rest' && !state.ended && f.t - state.t0 >= END[state.trialKind]) {
      state.ended = true;
      setPlaying(false);
      narrator.ended(state.trialKind);
      emit('ended', state.trialKind);
    }
  }

  // ---------------------------------------------------------------- speed
  function slowdown() {
    if (state.speed !== 'auto') return Number(state.speed);
    const sched = AUTO[state.trialKind] ?? AUTO.rest;
    const el = (state.frame?.t ?? state.t0) - state.t0;
    for (const [until, s] of sched) if (el < until) return s;
    return 10;
  }

  // a spike's flash lasts at least 0.15 s on screen
  function flashWindow() {
    const s = slowdown();
    return s > 0 ? Math.max(0.6, 150 / s) : 4;
  }

  function updateClock() {
    const t = (state.frame?.t ?? 0) - state.t0;
    const kind = state.trialKind;
    const s = slowdown();
    let main;
    let sub;
    if (kind === 'rest') {
      main = 'at rest';
      sub = state.playing ? `${s}× slower than life` : 'paused';
    } else {
      main = t < 100 ? `${t.toFixed(2)} ms` : t < 1000 ? `${t.toFixed(1)} ms` : `${(t / 1000).toFixed(3)} s`;
      const what = kind === 'tap' ? 'after the tap' : kind === 'tack' ? 'after the tack' : 'after the shock';
      const speedText = !state.playing ? (state.ended ? 'trial over' : 'paused') : s > 0 ? `${s}× slower than life` : 'as fast as it can';
      sub = `${what} · ${speedText}`;
    }
    $('clock-t').textContent = main;
    $('clock-sub').textContent = sub;
  }

  // ---------------------------------------------------------------- loop
  let lastWall = performance.now();
  function tick(now) {
    const dtWall = Math.min(100, now - lastWall);
    lastWall = now;
    if (state.playing && state.ready && !state.busy) {
      const s = slowdown();
      const budget = Math.max(DT, Math.min(50, throughput * 40));
      if (s > 0) simDue = Math.min(simDue + dtWall / s, budget * 2);
      else simDue = budget;
      if (!pending && simDue >= DT) {
        // never run past the end of an Auto trial
        let ms = Math.min(simDue, budget);
        if (state.speed === 'auto' && state.trialKind !== 'rest') {
          const left = END[state.trialKind] - ((state.frame?.t ?? state.t0) - state.t0);
          if (left > 0) ms = Math.min(ms, Math.max(DT, left));
        }
        ms = Math.max(DT, Math.round(ms / DT) * DT);
        pending = true;
        reqSent = now;
        reqMs = ms;
        simDue -= ms;
        host.send({ type: 'advance', ms });
      }
    }
    if (dirty) {
      stage.draw(null, { flashWin: flashWindow(), tail: 9 });
      scope.draw();
      dirty = false;
    }
    requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- probes
  function poolDesc(id) {
    return state.statics?.pools.find((d) => d.id === id);
  }

  function cellName(g) {
    const d = state.statics?.pools.find((p) => g >= p.offset && g < p.offset + p.n);
    if (!d) return '';
    const i = g - d.offset;
    const side = d.side === 'L' ? 'left' : 'right';
    let extra = '';
    if (d.type === 'motor') extra = i < d.n / 3 ? ', small' : i >= (2 * d.n) / 3 ? ', large' : '';
    if (d.type === 'afferent') extra = ', its ending';
    return `${d.short} ${i + 1} (${side}${extra})`;
  }

  function cellInfo(g) {
    const d = state.statics?.pools.find((p) => g >= p.offset && g < p.offset + p.n);
    return d ? { pool: d, i: g - d.offset } : null;
  }

  function sendProbes() {
    host.send({ type: 'probe', probes: state.probes.map((g) => Math.max(0, g)) });
    stage.setProbes(state.probes);
    scope.setLabels(state.probes.map((g) => cellName(g)));
    emit('probes', state.probes);
    dirty = true;
  }

  function defaultProbes() {
    const a = state.scene === 'tack' ? poolDesc('L.MNH') : poolDesc('L.MNQ');
    const b = state.scene === 'tack' ? poolDesc('R.MNQ') : poolDesc('L.MNH');
    if (!a || !b) return;
    state.probes = [a.offset, b.offset];
    state.userProbes = false;
    scope.clearChannel(0);
    scope.clearChannel(1);
    sendProbes();
  }

  function setProbes(list, { user = true } = {}) {
    const old = state.probes.slice();
    state.probes = list.slice(0, 2);
    state.userProbes = user;
    if (old[0] !== state.probes[0]) scope.clearChannel(0);
    if (old[1] !== state.probes[1]) scope.clearChannel(1);
    sendProbes();
  }

  function probe(id, i = 0) {
    const d = poolDesc(id);
    return d ? d.offset + Math.min(d.n - 1, i) : -1;
  }

  // ---------------------------------------------------------------- actions
  function setPlaying(on) {
    state.playing = on;
    $('play').innerHTML = on ? ICONS.pause : ICONS.play;
    $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
    $('play').title = on ? 'Pause' : 'Play';
    simDue = 0;
    updateClock();
  }

  function setScene(scene, { quiet = false } = {}) {
    if (scene === state.scene && state.ready) return;
    state.scene = scene;
    for (const b of document.querySelectorAll('#scenes .seg-btn')) b.setAttribute('aria-pressed', String(b.dataset.scene === scene));
    $('act-knee').hidden = scene !== 'knee';
    $('act-tack').hidden = scene !== 'tack';
    stage.setScene(scene);
    scope.setScene(scene);
    state.userProbes = false;
    state.busy = true;
    if (!quiet) $('busy').hidden = false;
    pending = false;
    host.send({ type: 'settings', settings: { scene } });
    emit('scene', scene);
    dirty = true;
  }

  function act(action) {
    const scene = action.kind === 'tack' ? 'tack' : 'knee';
    if (scene !== state.scene) {
      state.scene = scene;
      for (const b of document.querySelectorAll('#scenes .seg-btn')) b.setAttribute('aria-pressed', String(b.dataset.scene === scene));
      $('act-knee').hidden = scene !== 'knee';
      $('act-tack').hidden = scene !== 'tack';
      stage.setScene(scene);
      scope.setScene(scene);
      if (!state.userProbes) {
        const a = scene === 'tack' ? poolDesc('L.MNH') : poolDesc('L.MNQ');
        const b = scene === 'tack' ? poolDesc('R.MNQ') : poolDesc('L.MNH');
        if (a && b) {
          state.probes = [a.offset, b.offset];
          sendProbes();
        }
      }
      emit('scene', scene);
    }
    state.trialNo += 1;
    state.lastAction = { action, trial: state.trialNo };
    startTrial(action, state.trialNo);
  }

  function startTrial(action, trial) {
    state.busy = true;
    state.awaitTrial = true;
    pending = false;
    simDue = 0;
    $('replay').disabled = false;
    host.send({ type: 'action', action, trial });
    setPlaying(true);
  }

  function replay() {
    if (!state.lastAction) return;
    startTrial(state.lastAction.action, state.lastAction.trial);
  }

  function setSettings(partial) {
    Object.assign(state.settings, partial);
    const slow = 'myelin' in partial || 'limbTemp' in partial;
    if (slow) {
      state.busy = true;
      $('busy').hidden = false;
    }
    host.send({ type: 'settings', settings: partial });
    emit('settings-sent', partial);
  }

  function setSpeed(v) {
    state.speed = v;
    $('speed').value = v;
    simDue = 0;
    updateClock();
  }

  // ---------------------------------------------------------------- controls
  $('play').innerHTML = ICONS.pause;
  $('replay').innerHTML = ICONS.replay;
  $('play').addEventListener('click', () => {
    if (!state.playing && state.ended) {
      // a finished trial plays on at the last Auto speed
      state.ended = false;
      if (state.speed === 'auto') setSpeed('10');
    }
    setPlaying(!state.playing);
  });
  $('replay').addEventListener('click', replay);
  $('speed').addEventListener('change', (e) => setSpeed(e.target.value));
  $('tap').addEventListener('click', () => act({ kind: 'tap', strength: Number($('strength').value) }));
  $('tack').addEventListener('click', () => act({ kind: 'tack' }));
  for (const b of document.querySelectorAll('#scenes .seg-btn')) b.addEventListener('click', () => setScene(b.dataset.scene));
  for (const b of document.querySelectorAll('#timebase .chip')) {
    b.addEventListener('click', () => {
      for (const x of document.querySelectorAll('#timebase .chip')) x.setAttribute('aria-pressed', String(x === b));
      scope.setTimebase(b.dataset.tb);
      dirty = true;
    });
  }
  $('zoom').addEventListener('click', () => {
    const on = $('zoom').getAttribute('aria-pressed') !== 'true';
    $('zoom').setAttribute('aria-pressed', String(on));
    scope.setZoom(on);
    dirty = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea')) return;
    if (e.key === ' ' && !e.target.closest('button')) {
      e.preventDefault();
      setPlaying(!state.playing);
    }
  });

  // stage: hover shows what a cell is, a tap puts it on the scope
  const tip = $('tip');
  const toLocal = (e) => {
    const r = stageCanvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  function showTip(g, x, y) {
    if (g < 0) {
      tip.hidden = true;
      return;
    }
    const info = cellInfo(g);
    const v = state.frame?.V?.[g];
    tip.innerHTML = `<b>${cellName(g)}</b><br><span class="mono">${v !== undefined ? `${v.toFixed(1)} mV` : ''}</span> · ${info.pool.sign === 'inh' ? 'inhibitory' : 'excitatory'}, ${info.pool.tx}`;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.hidden = false;
  }
  stageCanvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const [x, y] = toLocal(e);
    const g = stage.pick(x, y, 12);
    stage.setHover(g);
    showTip(g, x, y);
    stageCanvas.style.cursor = g >= 0 ? 'pointer' : 'crosshair';
    dirty = true;
  });
  stageCanvas.addEventListener('pointerleave', () => {
    stage.setHover(-1);
    tip.hidden = true;
    dirty = true;
  });
  stageCanvas.addEventListener('click', (e) => {
    const [x, y] = toLocal(e);
    const g = stage.pick(x, y, e.pointerType === 'touch' ? 22 : 14);
    if (g < 0) return;
    if (g === state.probes[0]) return;
    // the new cell goes on trace A, the old A moves to B
    const old = state.probes[0];
    state.probes = [g, old];
    state.userProbes = true;
    scope.clearChannel(0);
    scope.clearChannel(1);
    sendProbes();
    showTip(g, x, y);
    if (e.pointerType === 'touch') setTimeout(() => (tip.hidden = true), 1800);
    narrator.note(`${cellName(g)} is now on trace A of the oscilloscope. Replay the trial to see its whole trace.`);
  });

  // ---------------------------------------------------------------- tabs
  const tabs = [...document.querySelectorAll('#tabs [role="tab"]')];
  function showTab(name) {
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.tab === name));
    for (const p of document.querySelectorAll('.panel')) p.hidden = p.dataset.panel !== name;
    emit('tab', name);
    try {
      localStorage.setItem('reflex-arc-tab', name);
    } catch {
      /* storage can be unavailable */
    }
  }
  for (const t of tabs) t.addEventListener('click', () => showTab(t.dataset.tab));

  // ---------------------------------------------------------------- resize, theme
  const ro = new ResizeObserver(() => {
    stage.resize();
    scope.resize();
    dirty = true;
  });
  ro.observe(stageCanvas.parentElement);
  ro.observe(scopeCanvas.parentElement);
  onThemeChange(() => {
    colors = readColors();
    stage.setColors(colors);
    scope.setColors(colors);
    dirty = true;
  });

  // ---------------------------------------------------------------- the app object
  const app = {
    state,
    on(ev, fn) {
      (listeners[ev] ??= []).push(fn);
    },
    act,
    replay,
    setScene,
    setSettings,
    setSpeed,
    setPlaying,
    setProbes,
    probe,
    cellName,
    showTab,
    setTimebase(tb) {
      for (const x of document.querySelectorAll('#timebase .chip')) x.setAttribute('aria-pressed', String(x.dataset.tb === String(tb)));
      scope.setTimebase(String(tb));
      dirty = true;
    },
    setZoom(on) {
      $('zoom').setAttribute('aria-pressed', String(on));
      scope.setZoom(on);
      dirty = true;
    },
    // milestones of the present trial, in ms after its action
    firsts() {
      const out = {};
      const f = state.frame?.firsts ?? {};
      for (const [k, v] of Object.entries(f)) out[k] = v - state.t0;
      return out;
    },
    elapsed() {
      return (state.frame?.t ?? state.t0) - state.t0;
    },
    // which cells of a pool fired since the action
    firedSince(id) {
      const d = poolDesc(id);
      const f = state.frame;
      if (!d || !f) return [];
      const el = (f.t ?? 0) - state.t0;
      const out = [];
      for (let i = 0; i < d.n; i++) if (f.since[d.offset + i] <= el) out.push(i);
      return out;
    },
    scopeData: (ch) => scope.data(ch),
    task: (job, onProgress) => host.task(job, onProgress),
    get hostMode() {
      return host.mode;
    },
  };
  const narrator = createNarrator($('narrator'), $('timeline'), app);
  app.panels = {
    learn: createLearn($('panel-learn'), app),
    lab: createLab($('panel-lab'), app),
    checks: createChecks($('panel-check'), app),
    glossary: createGlossary($('panel-words')),
  };

  let startTab = 'learn';
  try {
    startTab = localStorage.getItem('reflex-arc-tab') || 'learn';
  } catch {
    /* storage can be unavailable */
  }
  showTab(['learn', 'lab', 'check', 'words'].includes(startTab) ? startTab : 'learn');

  window.__reflexArc = app;
  stage.resize();
  scope.resize();
  host.send({ type: 'init', settings: { scene: 'knee' } });
  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main);
else main();
