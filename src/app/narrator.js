// The live narrator: turns the simulation's milestones into plain sentences,
// with the time each happened, and keeps a timeline of the trial.

const fmt = (t) => (t < 100 ? `${t.toFixed(1)} ms` : t < 1000 ? `${Math.round(t)} ms` : `${(t / 1000).toFixed(2)} s`);

// sentences for milestones; d = ms after the action, f = all milestones so far
const LINES = {
  tap: {
    tap: (e) => [
      'hammer',
      `The hammer hits the patellar tendon and stretches the quadriceps by ${e.amp.toFixed(1)} mm for 8 ms. The muscle spindles inside it are stretched too.`,
    ],
    'fire.L.IaQ': () => ['spindles fire', 'The spindle endings fire. Ia spikes start up the femoral nerve, jumping from node to node of their myelin at about 70 m/s.'],
    'arrive.L.IaQ': (e, f) => ['Ia in cord', `The Ia volley enters the spinal cord through the dorsal root, ${fmt(f['arrive.L.IaQ'] - (f['fire.L.IaQ'] ?? 0))} after leaving the muscle. Each spike releases glutamate onto the quadriceps motor neurons.`],
    'fire.L.IaINQ': () => ['Ia IN fire', 'Ia inhibitory interneurons fire too. They release glycine onto the hamstring motor neurons: the opposing muscle must stay relaxed.'],
    'fire.L.MNQ': (e, f) => [
      'MN fire',
      `Quadriceps motor neurons reach threshold and fire, ${fmt(f['fire.L.MNQ'] - (f['arrive.L.IaQ'] ?? 0))} after the volley arrived. One synapse is all it took: a monosynaptic reflex.`,
    ],
    'fire.L.RCQ': () => ['Renshaw', 'Renshaw cells, excited by branches of the motor axons, fire a fast burst and feed glycine back onto the same motor neurons: a brake.'],
    'muscle.L.MNQ': () => ['motor spikes arrive', 'The motor spikes reach the quadriceps. Acetylcholine crosses the neuromuscular junction.'],
    'emg.L.Q': (e, f) => ['EMG', `The quadriceps fires: its EMG starts ${fmt(f['emg.L.Q'])} after the tap.`],
    'move.L': (e, f) => ['leg moves', `Twitches add up and the lower leg starts to swing forward, ${fmt(f['move.L'])} after the tap. Muscles are much slower than nerves.`],
    'fire.L.IbQ': () => ['tendon organs', 'Golgi tendon organs feel the force rising in the tendon. Their Ib fibers fire.'],
    'fire.L.IbINQ': () => ['Ib IN', 'Ib interneurons damp the quadriceps motor neurons: the force regulates itself.'],
    'fire.L.IaH': () => ['hamstrings stretched', 'The swing stretches the hamstrings. Now their spindles fire, and the Ia inhibitory interneurons for the other side take over.'],
    'fire.L.MNH': () => ['hamstring MN', 'Hamstring motor neurons fire: the stretch reflex of the antagonist brakes the swing.'],
  },
  tack: {
    tack: () => ['tack', 'The left foot comes down on a tack. As the weight lands, the point presses into the sole.'],
    'fire.L.Ad': () => ['A-delta fire', 'A-delta pain endings fire: thin myelinated fibers, about 12 m/s. This will be the first, sharp pain.'],
    'fire.L.C': () => ['C fire', 'C endings fire too. Without myelin their spikes crawl at about 1 m/s: watch them lag behind.'],
    'fire.L.PN': () => ['tract cells', 'Tract cells in the dorsal horn send the news up the spinothalamic tract to the brain, crossing to the other side of the cord.'],
    'arrive.L.Ad': () => ['A-delta in cord', 'The A-delta volley reaches the dorsal horn, more than a meter from the foot.'],
    'fire.L.DH': () => ['dorsal horn', 'Dorsal horn interneurons fire.'],
    'fire.L.FX': () => ['flexor IN', 'Flexor reflex interneurons fire: two and three synapses from the pain fibers to the motor neurons.'],
    'fire.L.CIN': () => ['commissural', 'Commissural interneurons fire and send their axons across the midline to the right half of the cord.'],
    'fire.L.MNH': (e, f) => ['flexor MN', `Hamstring motor neurons fire, ${fmt(f['fire.L.MNH'] - (f['arrive.L.Ad'] ?? 0))} after the pain volley arrived. The knee will bend.`],
    'fire.L.InE': () => ['extensor inhibited', 'Inhibitory interneurons hold the left quadriceps silent: you cannot lift a leg that pushes down.'],
    'fire.R.InF': () => ['right flexors inhibited', 'On the right side, inhibitory interneurons silence the right hamstrings.'],
    'fire.R.MNQ': () => ['crossed extensor', 'Right quadriceps motor neurons fire: the right leg stiffens to take the weight. This is the crossed extensor reflex.'],
    'emg.L.H': (e, f) => ['flexor EMG', `The left hamstrings contract: EMG ${fmt(f['emg.L.H'])} after the tack.`],
    'thalamus.first': () => ['thalamus', 'The first pain message reaches the thalamus. Awareness needs about 150 ms more in the cortex.'],
    'emg.R.Q': () => ['extensor EMG', 'The right quadriceps contracts.'],
    'bend.L': (e, f) => ['knee bends', `The left knee starts to bend, ${fmt(f['bend.L'])} after the tack. Nobody has felt anything yet.`],
    'felt.first': (e, f) => [
      'ouch!',
      `Now you feel it: a sharp "ouch!", ${fmt(f['felt.first'])} after the tack${f['bend.L'] !== undefined ? `, ${fmt(f['felt.first'] - f['bend.L'])} after the leg began to move` : ''}. The reflex did not wait for you.`,
    ],
    'lift.L': () => ['foot lifts', 'The left foot leaves the tack, carried by the knee flexing while the right leg holds the body.'],
    'arrive.L.C': (e, f) => ['C in cord', `The slow C volley finally reaches the cord, ${fmt(f['arrive.L.C'])} after the tack.`],
    'thalamus.second': () => ['thalamus again', 'The second wave reaches the thalamus.'],
    'felt.second': (e, f) => ['burning pain', `A second, dull burning pain, ${fmt(f['felt.second'] - (f['felt.first'] ?? 0))} after the first: the C fibers' message.`],
  },
  shock: {
    shock: (e) => [
      'shock',
      `A ${e.mA.toFixed(1)} mA pulse, 1 ms long, through the skin over the femoral nerve fires ${e.IaQ} of 12 Ia fibers and ${e.MNQ} of 20 motor axons. Each spike runs both ways from the electrode.`,
    ],
    'muscle.L.MNQ': () => ['M-wave', 'Motor axons fired directly by the shock reach the quadriceps: the M-wave, with no synapse in the cord.'],
    'fire.L.MNQ': () => ['H-reflex', 'Meanwhile the Ia spikes reach the cord and fire motor neurons: the H-reflex is on its way down.'],
    'emg.L.Q': (e, f) => ['EMG', `First EMG ${fmt(f['emg.L.Q'])} after the shock.`],
    'fire.L.RCQ': () => ['Renshaw', 'Renshaw cells fire at hundreds of spikes per second, driven by the motor axons’ collaterals.'],
  },
};

const COLORS = { hammer: 'exc', tack: 'exc', shock: 'exc' };

export function createNarrator(line, list, app) {
  let kind = 'rest';
  let t0 = 0;
  let seen = new Set();

  function say(text, t) {
    line.innerHTML = t === undefined ? '' : `<span class="t">${fmt(t)}</span>`;
    line.append(document.createTextNode(text));
  }

  function chip(label, t, cls) {
    for (const li of list.querySelectorAll('li.now')) li.classList.remove('now');
    const li = document.createElement('li');
    li.className = 'now';
    const dot = document.createElement('i');
    dot.style.background = `var(--${cls})`;
    const tt = document.createElement('span');
    tt.className = 't';
    tt.textContent = fmt(t);
    li.append(dot, tt, document.createTextNode(label));
    list.append(li);
  }

  function classOf(key) {
    if (key.includes('IaIN') || key.includes('RC') || key.includes('InE') || key.includes('InF') || key.includes('IbIN')) return 'inh';
    if (key.includes('MN') || key.startsWith('emg') || key.startsWith('move') || key.startsWith('bend') || key.startsWith('lift')) return 'mn';
    if (key.includes('PN') || key.startsWith('thalamus') || key.startsWith('felt') || key.startsWith('cortex')) return 'tract';
    if (key.includes('.Ia') || key.includes('.Ib') || key.includes('.Ad') || key.includes('.C')) return 'sens';
    return COLORS[key] ?? 'exc';
  }

  return {
    rest() {
      kind = 'rest';
      seen = new Set();
      list.innerHTML = '';
      say('The cord is at rest. Background synapses keep every neuron flickering below threshold; now and then a spindle ending fires on its own.');
    },
    trial(action, t) {
      kind = action.kind;
      t0 = t;
      seen = new Set();
      list.innerHTML = '';
    },
    events(evs, frame) {
      const lines = LINES[kind];
      if (!lines) return;
      const f = {};
      for (const [k, v] of Object.entries(frame.firsts ?? {})) f[k] = v - t0;
      for (const e of evs) {
        if (seen.has(e.kind)) continue;
        const fn = lines[e.kind];
        if (!fn) continue;
        seen.add(e.kind);
        const t = e.t - t0;
        f[e.kind] ??= t;
        const [label, text] = fn(e, f);
        say(text, t);
        chip(label, t, classOf(e.kind));
      }
    },
    ended(k) {
      const tail = k === 'tack' ? 'Replay it, or tap a cell to watch it on the oscilloscope and replay.' : 'Replay it, change something in the Lab, or tap a cell to watch it and replay.';
      say(`End of the trial. ${tail}`);
    },
    note(text) {
      say(text);
    },
  };
}
