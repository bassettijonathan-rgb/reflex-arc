// The Learn tab: nine short chapters. Each one asks you to predict what will
// happen, runs the simulation for you ("Show me") and then explains the run
// with the numbers measured in it.

import { vcheck } from './vdata.js';

const HEALTHY = { limbTemp: 35, myelin: 1, strychnine: 0, tetanus: 0, sci: 0, jendrassik: 0, rootCut: 0, spindleGain: 1 };
const DT = 0.01;

function fmt(t) {
  if (t === undefined || t === null || !Number.isFinite(t)) return '–';
  return t < 100 ? `${t.toFixed(1)} ms` : t < 1000 ? `${Math.round(t)} ms` : `${(t / 1000).toFixed(2)} s`;
}

// peak-to-peak of a trace between two times (ms after the action)
function pp(data, from, to) {
  if (!data) return 0;
  let mn = Infinity;
  let mx = -Infinity;
  for (let i = Math.round(from / DT); i < Math.min(data.length, Math.round(to / DT)); i++) {
    const v = data[i];
    if (Number.isNaN(v)) continue;
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  return mx > mn ? mx - mn : 0;
}

// times of the upward crossings of -20 mV
function spikeTimes(data) {
  const out = [];
  if (!data) return out;
  for (let i = 1; i < data.length; i++) if (data[i - 1] < -20 && data[i] >= -20) out.push(i * DT);
  return out;
}

// the deepest dip below the voltage just before time `at`, within 8 ms
function dip(data, at) {
  if (!data || !Number.isFinite(at)) return null;
  const i0 = Math.max(0, Math.round((at - 2) / DT));
  const i1 = Math.round((at - 0.2) / DT);
  let s = 0;
  let n = 0;
  for (let i = i0; i < i1 && i < data.length; i++) {
    if (Number.isNaN(data[i])) continue;
    s += data[i];
    n++;
  }
  if (!n) return null;
  const base = s / n;
  let lo = base;
  let tLo = at;
  for (let i = Math.round(at / DT); i < Math.min(data.length, Math.round((at + 8) / DT)); i++) {
    if (data[i] < lo) {
      lo = data[i];
      tLo = i * DT;
    }
  }
  return { depth: base - lo, at: tLo };
}

const v = (id, digits = 1) => {
  const c = vcheck(id);
  return c && Number.isFinite(c.value) ? c.value.toFixed(digits) : '–';
};
const pct = (id) => {
  const c = vcheck(id);
  return c && Number.isFinite(c.value) ? `${Math.round(c.value * 100)}%` : '–';
};

// typical values from the default run, for an explanation read before any run
const TYPICAL = {
  'fire.L.IaQ': 1.4,
  'arrive.L.IaQ': 7.7,
  'fire.L.IaINQ': 9.0,
  'fire.L.MNQ': 9.7,
  'fire.L.RCQ': 11.4,
  'muscle.L.MNQ': 20.2,
  'emg.L.Q': 20.9,
  'move.L': 94,
  'arrive.L.Ad': 103,
  'fire.L.MNH': 115,
  'fire.R.MNQ': 129,
  'bend.L': 260,
  'felt.first': 291,
  'arrive.L.C': 1465,
  'felt.second': 1638,
};

// a milestone of the run m, or the typical value marked with ~
function at(m, key) {
  const x = m?.f?.[key];
  if (Number.isFinite(x)) return fmt(x);
  return TYPICAL[key] !== undefined ? `~${fmt(TYPICAL[key])}` : '–';
}
function num(m, key) {
  const x = m?.f?.[key];
  return Number.isFinite(x) ? x : TYPICAL[key];
}

const CHAPTERS = [
  {
    kicker: 'The stretch reflex',
    title: 'From tap to kick',
    body: `<p>You sit on a table with your legs hanging. A doctor taps the tendon below your kneecap and your lower leg kicks. You did not decide to kick: the message went from the thigh muscle to the spinal cord and straight back to the same muscle.</p>
<p>The hammer stretches the quadriceps for a few milliseconds. Inside the muscle, <b>muscle spindles</b> sense the stretch and their <b>Ia fibers</b> (orange) fire. In the cord, each Ia fiber excites the quadriceps <b>motor neurons</b> (purple) directly, through a single synapse.</p>`,
    q: 'How long after the tap does the quadriceps start to contract?',
    opts: ['About 2 ms', 'About 20 ms', 'About 200 ms'],
    right: 1,
    why: 'Nerve impulses are fast, but the round trip is about a meter, and the synapse and the muscle add a few milliseconds.',
    run: { action: { kind: 'tap', strength: 3 }, probes: [['L.MNQ', 0], ['L.MNH', 0]] },
    watch: 'Watch the orange spikes run up the nerve to the cord, then the purple ones run back down to the thigh.',
    explain: (m) => `<p>In this run the spindle endings fired ${at(m, 'fire.L.IaQ')} after the hammer hit. The Ia volley reached the cord at ${at(m, 'arrive.L.IaQ')}, the first quadriceps motor neuron fired at ${at(m, 'fire.L.MNQ')}, and the muscle's electrical activity, the <b>EMG</b>, began at <b>${at(m, 'emg.L.Q')}</b>. In real knee jerks it begins 16 to 24 ms after the tap.</p>
<p>The leg itself only started to move at ${at(m, 'move.L')}${m?.knee ? ` and kicked up to ${m.knee.L.toFixed(1)}°` : ''}. Nerves deliver the order in about 20 ms; the muscle then needs much longer to build force and swing the leg.</p>`,
  },
  {
    kicker: 'The latency budget',
    title: 'Where the time goes',
    body: `<p>A spike crosses a synapse in under a millisecond, yet the reflex takes about twenty. Where does the time go?</p>
<p>Every stage leaves a mark in the timeline under the picture: the spindles fire, the Ia volley enters the cord, the motor neurons fire, their spikes reach the muscle, the EMG starts.</p>`,
    q: 'Between the tap and the EMG, what takes the longest?',
    opts: ['Crossing the synapse in the cord', 'Travelling along the nerves, up and back down', 'The spindle noticing the stretch'],
    right: 1,
    why: 'The Ia fibers run about 45 cm from the thigh to the cord at about 70 m/s, and the motor axons about 50 cm back at 50 m/s: some 16 of the 20 ms.',
    run: { action: { kind: 'tap', strength: 3 }, probes: [['L.MNQ', 0], ['L.IaINQ', 0]], timebase: '50' },
    watch: 'The clock slows down at each stage so you can follow the volley.',
    explain: (m) => {
      const t = (k) => num(m, k);
      const parts = [
        ['Spindle', 0, t('fire.L.IaQ'), 'var(--faint)'],
        ['Ia fibers up', t('fire.L.IaQ'), t('arrive.L.IaQ'), 'var(--sens)'],
        ['Synapse and motor neuron', t('arrive.L.IaQ'), t('fire.L.MNQ'), 'var(--exc)'],
        ['Motor axons down', t('fire.L.MNQ'), t('muscle.L.MNQ'), 'var(--mn)'],
        ['Junction and muscle fibers', t('muscle.L.MNQ'), t('emg.L.Q'), 'var(--tract)'],
      ];
      const total = t('emg.L.Q');
      const bar = parts.map(([name, a, b, col]) => `<span style="flex:${Math.max(0.01, b - a)};background:${col}" title="${name}: ${(b - a).toFixed(1)} ms">${b - a > total * 0.12 ? `${(b - a).toFixed(1)}` : ''}</span>`).join('');
      const key = parts.map(([name, a, b, col]) => `<span><i style="background:${col}"></i>${name} ${(b - a).toFixed(1)} ms</span>`).join('');
      const road = t('arrive.L.IaQ') - t('fire.L.IaQ') + t('muscle.L.MNQ') - t('fire.L.MNQ');
      return `<div class="budget" role="img" aria-label="Time from tap to EMG, by stage">${bar}</div><div class="budget-key">${key}</div>
<p>${m ? 'In this run' : 'Typically'}, the trip along the nerves took <b>${road.toFixed(1)} ms</b> of the ${total.toFixed(1)} ms. The synapse itself delays a spike by under a millisecond; the rest of the ${(t('fire.L.MNQ') - t('arrive.L.IaQ')).toFixed(1)} ms in the cord is the time it takes many small EPSPs to add up to threshold.</p>
<p>This is why neurologists measure reflex times: a slow reflex points to slow nerves, as in diabetes or Guillain–Barré syndrome (try less myelin in the Lab).</p>`;
    },
  },
  {
    kicker: 'Reciprocal inhibition',
    title: 'The opposite muscle lets go',
    body: `<p>For the leg to kick, the hamstrings on the back of the thigh must not fight the quadriceps. The same Ia fibers also excite small <b>Ia inhibitory interneurons</b> (blue), and these release glycine onto the hamstring motor neurons.</p>
<p>For this chapter trace A on the oscilloscope shows the smallest hamstring motor neuron and trace B a quadriceps motor neuron. <b>Zoom mV</b> is on, so changes of a millivolt or two are visible.</p>`,
    q: 'When the Ia volley arrives, what does the hamstring motor neuron do?',
    opts: ['Its voltage rises a little', 'Its voltage dips a little', 'Nothing: it is not connected'],
    right: 1,
    why: 'It receives an IPSP: glycine opens chloride channels that pull the voltage away from threshold.',
    run: { action: { kind: 'tap', strength: 3 }, probes: [['L.MNH', 0], ['L.MNQ', 0]], timebase: '20', zoom: true },
    watch: 'Look at trace A between 8 and 14 ms.',
    explain: (m) => {
      const d = m ? dip(m.a, num(m, 'arrive.L.IaQ')) : null;
      const here = d && d.depth > 0.2 ? `<p>In this run trace A dipped by <b>${d.depth.toFixed(1)} mV</b>, lowest at ${fmt(d.at)}, while the quadriceps motor neuron on trace B was pushed up to fire. ` : '<p>';
      return `${here}The Ia interneurons fired at ${at(m, 'fire.L.IaINQ')}, after the Ia volley arrived at ${at(m, 'arrive.L.IaQ')}. This path has two synapses (Ia fiber, interneuron, motor neuron), so the inhibition comes about a millisecond after the excitation.</p>
<p>A single trace is noisy: transmitter release is random, and the hamstrings' own spindle fibers keep adding EPSPs. The Validation tab measures it the way it was measured in cats: the spindle nerves are cut so that no resting spikes get in the way, a weak shock fires all the quadriceps Ia fibers at once, and twelve trials are combined. It finds an IPSP ${v('ipsp-size')} mV deep that starts ${v('ipsp-delay', 2)} ms after the EPSP; in cats the delay is about 0.8 to 1 ms. After a tap the Ia spikes arrive spread over a few milliseconds, so in a run like this one the inhibition can start later.</p>`;
    },
  },
  {
    kicker: 'Recurrent inhibition',
    title: 'Renshaw cells, a brake',
    body: `<p>Before a motor axon leaves the cord, it sends a branch back to <b>Renshaw cells</b>. These are inhibitory and feed back onto the same motor neurons, and onto the Ia interneurons: a brake that stops motor neurons firing too long or too fast.</p>
<p>To see them at their busiest, this run shocks the femoral nerve hard enough to fire every motor axon at once. Trace A is a Renshaw cell.</p>`,
    q: 'How fast does a Renshaw cell fire right after such a volley?',
    opts: ['About 10 spikes a second', 'About 100 a second', 'Over 1000 a second'],
    right: 2,
    why: 'Renshaw cells answer a motor volley with a burst of up to about 1500 spikes per second, among the fastest firing in the nervous system.',
    run: { action: { kind: 'shock', mA: 4.6 }, probes: [['L.RCQ', 0], ['L.MNQ', 0]], timebase: '50' },
    watch: 'Trace A: a tight burst of spikes soon after the shock.',
    explain: (m) => {
      const ts = m ? spikeTimes(m.a) : [];
      let fastest = 0;
      for (let k = 1; k < ts.length; k++) fastest = Math.max(fastest, 1000 / (ts[k] - ts[k - 1]));
      const here = ts.length >= 2 ? `<p>In this run the Renshaw cell on trace A fired <b>${ts.length} spikes</b>, starting ${fmt(ts[0])} after the shock; its fastest two came at a rate of <b>${Math.round(fastest)} per second</b>.</p>` : ts.length === 1 ? '<p>This Renshaw cell fired only once. Tap another blue dot under "Renshaw" to put it on the scope, then replay.</p>' : '';
      return `${here}<p>The motor spikes reached the Renshaw cells through the axon branches inside the cord, so there is no sensory organ and no reflex in this loop. In the Validation run the fastest Renshaw cell reached ${v('renshaw', 0)} spikes per second; recordings in cats show bursts of up to 1500 per second.</p>
<p>Strychnine blocks their glycine. In the Lab you can watch motor neurons fire longer bursts without the brake.</p>`;
    },
  },
  {
    kicker: 'The size principle',
    title: 'Small motor neurons first',
    body: `<p>Each cluster of motor neurons goes from small cells near its center to large ones at its edge. A small neuron has a high input resistance: the same synaptic current raises its voltage more, so it reaches threshold first.</p>
<p>Small motor neurons drive a few weak, tireless muscle fibers; large ones drive many strong fibers. Trace A is the smallest quadriceps motor neuron, trace B the largest.</p>`,
    q: 'With a gentle tap, which quadriceps motor neurons fire?',
    opts: ['A few of the smallest', 'A random handful', 'All of them, each a little'],
    right: 0,
    why: "Henneman's size principle: motor neurons are recruited from small to large, in the same order every time.",
    run: { action: { kind: 'tap', strength: 2 }, probes: [['L.MNQ', 0], ['L.MNQ', 19]] },
    extra: [{ label: 'Strong tap', action: { kind: 'tap', strength: 5 } }],
    watch: 'Which purple dots of the quadriceps cluster flash?',
    explain: (m) => {
      const s = m?.action?.strength;
      const fired = (m?.firedQ ?? []).map((i) => i + 1);
      const here = m
        ? `<p>With this ${s >= 4 ? 'strong' : s <= 2 ? 'gentle' : ''} tap (strength ${s}), <b>${fired.length} of 20</b> quadriceps motor neurons fired: number${fired.length === 1 ? '' : 's'} ${fired.join(', ') || 'none'}, where 1 is the smallest and 20 the largest. The kick reached ${m.knee.L.toFixed(1)}°.</p>`
        : '';
      return `${here}<p>${s >= 4 ? 'More and larger motor neurons joined, and the kick grew.' : 'Now try the strong tap: more and larger motor neurons join in, always from the small end, and the kick grows.'} The order is set by size, not by chance: in the Validation run, ${pct('size')} of the cells fired by a gentle tap were the smallest of the pool.</p>`;
    },
  },
  {
    kicker: 'Withdrawal and crossed extension',
    title: 'Stepping on a tack',
    body: `<p>Now you are standing, and your left foot comes down on a tack. Pain endings in the sole fire. Their thin <b>A-delta fibers</b> conduct at only about 12 m/s, so the news needs about 90 ms to reach the cord.</p>
<p>In the cord, excitatory interneurons fire the left <b>hamstring</b> motor neurons and the knee bends; inhibitory interneurons keep the left quadriceps quiet as the withdrawal starts; and <b>commissural interneurons</b> cross the midline to fire the right quadriceps, so the right leg stiffens and takes your weight.</p>`,
    q: 'What comes first?',
    opts: ['You feel the pain, then pull the foot away', 'The leg pulls away before you feel anything', 'Both at the same moment'],
    right: 1,
    why: 'The reflex is wired in the cord. The pain message must still climb to the brain, and the cortex needs a further 100 ms or more to make you aware of it.',
    run: { action: { kind: 'tack' }, probes: [['L.MNH', 0], ['R.MNQ', 0]] },
    watch: 'Follow the orange spikes up the left leg, then the purple ones going down both legs.',
    explain: (m) => {
      const lag = num(m, 'felt.first') - num(m, 'bend.L');
      return `<p>The A-delta volley reached the cord at ${at(m, 'arrive.L.Ad')}. The left hamstring motor neurons fired at ${at(m, 'fire.L.MNH')}, through two or three synapses, and the right quadriceps motor neurons at ${at(m, 'fire.R.MNQ')}: the <b>crossed extensor reflex</b>.</p>
<p>The knee began to bend at ${at(m, 'bend.L')}${m?.knee ? ` and bent up to ${m.knee.L.toFixed(0)}°` : ''}. You felt the first, sharp pain at <b>${at(m, 'felt.first')}</b>, ${Number.isFinite(lag) ? `${Math.round(lag)} ms` : 'well'} after the leg was already moving.</p>`;
    },
  },
  {
    kicker: 'Fast and slow pain',
    title: 'Two pains',
    body: `<p>Stub your toe and you feel a sharp pain at once, then a moment later a dull, burning one. They travel on two kinds of fibers: thin myelinated <b>A-delta</b> fibers, about 12 m/s, and unmyelinated <b>C fibers</b>, about 1 m/s. Without myelin a spike must be rebuilt all along the membrane instead of jumping from node to node.</p>`,
    q: 'How long after the sharp pain does the burning pain come?',
    opts: ['Less than a tenth of a second', 'About a second', 'About ten seconds'],
    right: 1,
    why: 'C fibers from the foot need well over a second to reach the cord, against about a tenth of a second for A-delta fibers.',
    run: { action: { kind: 'tack' }, probes: [['L.PN', 0], ['L.MNH', 0]], timebase: '2000' },
    watch: 'After the reflex the run speeds up, then slows again as the C spikes reach the cord.',
    explain: (m) => {
      const gap = num(m, 'felt.second') - num(m, 'felt.first');
      return `<p>A-delta spikes reached the cord at ${at(m, 'arrive.L.Ad')}, C spikes only at <b>${at(m, 'arrive.L.C')}</b>. The sharp pain was felt at ${at(m, 'felt.first')} and the burning one at ${at(m, 'felt.second')}: <b>${fmt(gap)}</b> later.</p>
<p>The Validation tab checks this delay against the 1 to 1.5 s reported for the foot (${v('second-pain', 2)} s here). The withdrawal itself runs on A-delta fibers; by the time the C fibers report, the foot is long gone.</p>`;
    },
  },
  {
    kicker: 'An electric shock',
    title: 'H-reflex and M-wave',
    body: `<p>Neurologists can skip the hammer and the spindles: a brief shock over the femoral nerve fires its axons directly. The thick Ia fibers have the lowest threshold, so a weak shock fires only them. Their volley crosses the synapse and the motor neurons answer: the <b>H-reflex</b>, about 16 ms after the shock.</p>
<p>A stronger shock also fires the motor axons themselves. Then the muscle answers after only about 4 ms, with no synapse at all: the <b>M-wave</b>.</p>`,
    q: 'As the shock gets stronger and the M-wave grows, what happens to the H-reflex?',
    opts: ['It grows as well', 'It shrinks and disappears', 'It stays the same'],
    right: 1,
    why: 'The shock also sends spikes backwards up the motor axons. They collide with the reflex spikes coming down, and colliding spikes cancel.',
    run: { action: { kind: 'shock', mA: 1.8 }, probes: [['L.MNQ', 0], ['L.RCQ', 0]], timebase: '50' },
    extra: [
      { label: '2.4 mA', action: { kind: 'shock', mA: 2.4 } },
      { label: '4.6 mA', action: { kind: 'shock', mA: 4.6 } },
    ],
    watch: 'Look at the quadriceps EMG on the oscilloscope: an early wave (M) and a late one (H).',
    explain: (m) => {
      const mA = m?.action?.mA;
      const M = m ? pp(m.LQ, 2, 13.5) : null;
      const H = m ? pp(m.LQ, 14, 30) : null;
      const here = m && m.action?.kind === 'shock' ? `<p>At <b>${mA.toFixed(1)} mA</b> the M-wave was ${M.toFixed(1)} mV and the H-reflex ${H.toFixed(1)} mV peak to peak.${mA < 2 ? ' Try 2.4 and 4.6 mA next.' : ''}</p>` : '';
      return `${here}<p>With a weak shock only Ia fibers fire, so there is an H-reflex and no M-wave. As the shock grows, motor axons fire too: the M-wave grows, while their backward spikes collide with the reflex volley and the H-reflex fades. In the Validation run the H-reflex appeared at a weaker shock than the M-wave, and at the strongest shock it was down to ${pct('h-gone')} of its peak.</p>
<p>The Lab draws the whole recruitment curve, shock by shock.</p>`;
    },
  },
  {
    kicker: 'When inhibition fails',
    title: 'Drugs and damage',
    body: `<p>Inhibition matters as much as excitation. <b>Strychnine</b> blocks the glycine receptors that the inhibitory interneurons and Renshaw cells act through. Tetanus toxin does something similar from the other side: it stops those interneurons releasing glycine.</p>
<p>This run gives the cord strychnine, then steps on the tack.</p>`,
    q: 'With strychnine, what happens when you step on the tack?',
    opts: ['The leg pulls away as usual', 'Flexors and extensors contract together and the leg stiffens', 'Nothing: no reflex at all'],
    right: 1,
    why: 'The interneurons that should silence the extensors fire, but their glycine has no effect, so everything that is excited contracts at once.',
    run: { action: { kind: 'tack' }, settings: { strychnine: 1 }, probes: [['L.MNQ', 0], ['L.MNH', 0]] },
    extra: [{ label: 'Back to healthy', reset: true }],
    watch: 'Compare the left quadriceps EMG with chapter 6, where it stayed flat while the withdrawal began.',
    explain: (m) => {
      const n = m?.firedQ?.length;
      const here = m ? `<p>With strychnine, <b>${n} of 20</b> left quadriceps motor neurons fired while the hamstrings were pulling the knee up. Peak EMG in the first 600 ms: left hamstrings ${pp(m.LH, 0, 600).toFixed(1)} mV, left quadriceps ${pp(m.LQ, 0, 600).toFixed(1)} mV.</p>` : '';
      return `${here}<p>In the Validation run the left quadriceps fired <b>${v('strychnine-cocontraction')} times</b> as many spikes in the first 400 ms as without strychnine: the extensor is no longer held back, so the two muscles pull against each other. Spread over the whole body, this is why strychnine poisoning and tetanus cause rigid, painful spasms.</p>
<p>The Lab has more to break: tetanus toxin, a spinal cord injury, cold, the loss of myelin in Guillain–Barré syndrome, cut dorsal roots, and the Jendrassik manoeuvre that makes reflexes brisker.</p>`;
    },
  },
];

export function createLearn(el, app) {
  let cur = 0;
  let pick = {}; // chapter -> chosen option
  let done = new Set();
  let run = null; // {chapter, trial}
  const measured = {}; // chapter -> snapshot
  const opened = new Set(); // chapters whose explanation is open

  try {
    cur = Math.max(0, Math.min(CHAPTERS.length - 1, Number(localStorage.getItem('reflex-arc-chapter') ?? 0) || 0));
    done = new Set(JSON.parse(localStorage.getItem('reflex-arc-done') ?? '[]'));
  } catch {
    /* storage can be unavailable */
  }

  function save() {
    try {
      localStorage.setItem('reflex-arc-chapter', String(cur));
      localStorage.setItem('reflex-arc-done', JSON.stringify([...done]));
    } catch {
      /* storage can be unavailable */
    }
  }

  function snapshot() {
    return {
      f: app.firsts(),
      knee: { ...app.state.maxKnee },
      action: app.state.lastAction?.action,
      firedQ: app.firedSince('L.MNQ'),
      a: app.scopeData('a').slice(),
      LQ: app.scopeData('LQ').slice(),
      LH: app.scopeData('LH').slice(),
    };
  }

  function go(action, chapter, settings) {
    const ch = CHAPTERS[chapter];
    const want = { ...HEALTHY, ...(settings ?? ch.run.settings ?? {}) };
    const diff = {};
    for (const [k, x] of Object.entries(want)) if (app.state.settings[k] !== x) diff[k] = x;
    if (Object.keys(diff).length) app.setSettings(diff);
    app.setSpeed('auto');
    app.setTimebase(ch.run.timebase ?? 'auto');
    app.setZoom(!!ch.run.zoom);
    app.setProbes(ch.run.probes.map(([id, i]) => app.probe(id, i)));
    app.act(action);
    run = { chapter, trial: app.state.lastAction?.trial };
    status(chapter, 'Running in slow motion. The explanation opens when the run ends.');
    if (window.innerWidth < 1100) document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function status(chapter, text) {
    if (chapter !== cur) return;
    const s = el.querySelector('[data-status]');
    if (s) s.textContent = text;
  }

  function reveal(chapter) {
    opened.add(chapter);
    done.add(chapter);
    save();
    if (chapter === cur) render();
    else renderNav();
  }

  app.on('ended', () => {
    if (!run) return;
    if (app.state.lastAction?.trial !== run.trial) return;
    measured[run.chapter] = snapshot();
    const ch = run.chapter;
    run = null;
    reveal(ch);
  });

  function renderNav() {
    const nav = el.querySelector('.chapters');
    if (!nav) return;
    nav.querySelectorAll('button').forEach((b, k) => {
      b.setAttribute('aria-current', String(k === cur));
      b.classList.toggle('done', done.has(k));
    });
  }

  function render() {
    const ch = CHAPTERS[cur];
    const m = measured[cur] ?? null;
    const open = opened.has(cur);
    const chosen = pick[cur];
    const opts = ch.opts
      .map((o, k) => {
        let cls = 'opt';
        if (open && k === ch.right) cls += ' right';
        else if (open && k === chosen) cls += ' wrong';
        return `<button type="button" class="${cls}" data-opt="${k}" aria-pressed="${k === chosen}">${o}</button>`;
      })
      .join('');
    let verdict = '';
    if (open) {
      if (chosen === undefined) verdict = `<div class="verdict">Answer: ${ch.opts[ch.right].toLowerCase()}. ${ch.why}</div>`;
      else if (chosen === ch.right) verdict = `<div class="verdict right">Right. ${ch.why}</div>`;
      else verdict = `<div class="verdict wrong">Not quite: ${ch.opts[ch.right].toLowerCase()}. ${ch.why}</div>`;
    } else if (chosen !== undefined) verdict = '<div class="verdict">Now press Show me to find out.</div>';
    const extra = (ch.extra ?? []).map((x, k) => `<button type="button" class="btn small" data-extra="${k}">${x.label}</button>`).join('');
    el.innerHTML = `
<ol class="chapters" aria-label="Chapters">${CHAPTERS.map((c, k) => `<li><button type="button" data-ch="${k}" title="${c.title}" aria-label="Chapter ${k + 1}: ${c.title}">${k + 1}</button></li>`).join('')}</ol>
<p class="kicker">Chapter ${cur + 1} · ${ch.kicker}</p>
<h3>${ch.title}</h3>
${ch.body}
<div class="predict">
  <div class="q">Predict first: ${ch.q}</div>
  <div class="opts">${opts}</div>
  ${verdict}
</div>
<div class="row">
  <button type="button" class="btn primary" data-show>Show me</button>
  <button type="button" class="btn" data-explain aria-expanded="${open}">${open ? 'Hide explanation' : 'Explain'}</button>
  ${extra}
</div>
<p class="small muted" data-status>${ch.watch}</p>
<div class="explain" ${open ? '' : 'hidden'}>${open ? ch.explain(m) : ''}${open && !m ? '<p class="small muted">Numbers marked ~ are typical values; press Show me to measure your own run.</p>' : ''}</div>
<div class="nav">
  <button type="button" class="btn ghost" data-prev ${cur === 0 ? 'disabled' : ''}>← Back</button>
  <button type="button" class="btn" data-next ${cur === CHAPTERS.length - 1 ? 'disabled' : ''}>Next →</button>
</div>`;
    renderNav();
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !el.contains(b)) return;
    const ch = CHAPTERS[cur];
    if (b.dataset.ch !== undefined) {
      cur = Number(b.dataset.ch);
      save();
      render();
      el.scrollIntoView?.({ block: 'nearest' });
    } else if (b.dataset.opt !== undefined) {
      if (opened.has(cur)) return;
      pick[cur] = Number(b.dataset.opt);
      render();
    } else if (b.hasAttribute('data-show')) {
      go(ch.run.action, cur);
    } else if (b.dataset.extra !== undefined) {
      const x = ch.extra[Number(b.dataset.extra)];
      if (x.reset) {
        const diff = {};
        for (const [k, val] of Object.entries(HEALTHY)) if (app.state.settings[k] !== val) diff[k] = val;
        if (Object.keys(diff).length) app.setSettings(diff);
        status(cur, 'Back to a healthy cord.');
      } else go(x.action, cur, ch.run.settings);
    } else if (b.hasAttribute('data-explain')) {
      if (opened.has(cur)) {
        opened.delete(cur);
        render();
        return;
      }
      // a run of this chapter still going: explain with what it has so far
      if (run && run.chapter === cur && app.state.lastAction?.trial === run.trial) measured[cur] = snapshot();
      reveal(cur);
    } else if (b.hasAttribute('data-prev')) {
      cur = Math.max(0, cur - 1);
      save();
      render();
    } else if (b.hasAttribute('data-next')) {
      cur = Math.min(CHAPTERS.length - 1, cur + 1);
      save();
      render();
    }
  });

  render();
  return {
    chapters: CHAPTERS.length,
    show(k) {
      cur = Math.max(0, Math.min(CHAPTERS.length - 1, k));
      save();
      render();
    },
  };
}
