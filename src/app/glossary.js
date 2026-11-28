// The Glossary tab: the words used on the page, searchable.

const WORDS = [
  ['Action potential (spike)', 'A brief, all-or-none reversal of a neuron\'s voltage, about 100 mV in 1 ms. Sodium channels open, then potassium channels bring the voltage back. Spikes are what travel along axons.'],
  ['Antidromic', 'Running the "wrong" way along an axon, towards the cell body. A shock in the middle of a nerve sends spikes both ways. Drawn as rings on the motor axons.'],
  ['Axon', 'The long cable of a neuron that carries its spikes to other cells. The Ia fibers in the thigh are about 45 cm long.'],
  ['C fiber', 'A thin axon without myelin, about 1 µm wide. Conducts at about 1 m/s and carries slow, burning pain, warmth and itch.'],
  ['A-delta fiber', 'A thin myelinated axon, 2 to 5 µm wide, conducting at 5 to 30 m/s. Carries sharp, first pain and cold.'],
  ['Collision', 'Two spikes running towards each other along the same axon cancel, because each leaves refractory membrane behind it. This is why strong shocks abolish the H-reflex.'],
  ['Commissural interneuron', 'An interneuron whose axon crosses the midline of the cord. Here it carries the withdrawal signal to the other leg, for the crossed extensor reflex.'],
  ['Conduction velocity', 'How fast spikes travel along an axon. Thick myelinated fibers are fastest; cold and loss of myelin slow them.'],
  ['Crossed extensor reflex', 'When one leg withdraws from pain, the other leg stiffens to carry the body. Commissural interneurons carry the signal across.'],
  ['Dorsal horn', 'The back part of the grey matter, where sensory fibers end. Pain fibers end in its outer layers.'],
  ['Dorsal root', 'The bundle of sensory axons entering the back of the cord. The cell bodies sit in a swelling on it, the dorsal root ganglion.'],
  ['EMG', 'Electromyogram: the electrical activity of a muscle, recorded through the skin. It starts a little before the muscle produces force.'],
  ['EPSP', 'Excitatory postsynaptic potential: a small rise in voltage when an excitatory transmitter such as glutamate opens channels. Many EPSPs must add up to reach threshold.'],
  ['Extensor, flexor', 'An extensor straightens a joint (the quadriceps extends the knee); a flexor bends it (the hamstrings flex the knee).'],
  ['Glutamate', 'The main excitatory transmitter in the spinal cord. Ia fibers and excitatory interneurons release it.'],
  ['Glycine', 'The main inhibitory transmitter in the spinal cord. Ia inhibitory interneurons and Renshaw cells release it; strychnine blocks its receptors.'],
  ['Golgi tendon organ', 'A sensor where the muscle joins its tendon. It measures force and sends it along Ib fibers.'],
  ['Grey matter', 'The butterfly-shaped core of the cord, full of cell bodies and synapses. The white matter around it is made of myelinated axons running up and down.'],
  ['H-reflex', 'The muscle\'s answer to an electric shock that fires Ia fibers in its nerve: the same pathway as the knee jerk without the spindles. Named after Paul Hoffmann.'],
  ['Hodgkin–Huxley model', 'Equations, from 1952, for how sodium and potassium channels open and close with voltage and time. Every neuron here is computed with equations of this kind.'],
  ['Ia fiber', 'The thickest, fastest sensory axon (12 to 20 µm, 70 to 120 m/s in people). It comes from the muscle spindle and reports stretch.'],
  ['Ia inhibitory interneuron', 'An interneuron excited by Ia fibers that inhibits the motor neurons of the opposing muscle: reciprocal inhibition.'],
  ['Ib fiber, Ib interneuron', 'Ib fibers come from the Golgi tendon organs. Through Ib interneurons they damp the motor neurons of the same muscle when force rises.'],
  ['Interneuron', 'A neuron that connects other neurons inside the cord. Most neurons in the cord are interneurons.'],
  ['IPSP', 'Inhibitory postsynaptic potential: a small drop in voltage, or a clamp near rest, when an inhibitory transmitter opens chloride channels.'],
  ['Jendrassik manoeuvre', 'Hooking the fingers together and pulling hard while the knee is tapped. It makes the knee jerk brisker, mainly by tuning up the spindles and releasing presynaptic inhibition.'],
  ['M-wave', 'The muscle\'s direct answer when a shock fires its motor axons. No synapse is involved, so it comes early, about 4 ms here.'],
  ['Monosynaptic', 'With a single synapse between the sensory fiber and the motor neuron. The knee jerk is the classic example.'],
  ['Motor neuron', 'A neuron in the ventral horn whose axon leaves the cord and makes a muscle contract. Each one drives a group of muscle fibers, its motor unit.'],
  ['Muscle spindle', 'A small capsule of special fibers inside a muscle, wrapped by sensory endings that fire when the muscle is stretched.'],
  ['Myelin', 'Fatty insulation wrapped around an axon, with gaps every millimeter or so (nodes of Ranvier). Spikes jump from node to node, much faster than along bare membrane.'],
  ['Node of Ranvier', 'A short gap in the myelin, packed with sodium channels, where the spike is regenerated.'],
  ['Neuromuscular junction', 'The synapse between a motor axon and a muscle fiber. It uses acetylcholine and almost never fails.'],
  ['Presynaptic inhibition', 'Inhibition that acts on the terminals of a sensory fiber, so it releases less transmitter. The brain uses it to turn reflexes up or down.'],
  ['Reciprocal inhibition', 'When a muscle is excited, its opponent is inhibited, so the two do not fight. In the knee jerk the hamstrings are inhibited.'],
  ['Recruitment', 'The adding of more motor neurons as the drive grows, from small to large (the size principle).'],
  ['Reflex', 'A fast, automatic response to a stimulus, wired in the spinal cord or brainstem.'],
  ['Refractory period', 'The millisecond or so after a spike when the membrane cannot fire again.'],
  ['Renshaw cell', 'An inhibitory interneuron excited by branches of motor axons. It feeds back onto the same motor neurons: recurrent inhibition.'],
  ['Size principle', 'Small motor neurons reach threshold first, large ones later. Found by Elwood Henneman in 1957.'],
  ['Spinothalamic tract', 'The pathway that carries pain and temperature up to the thalamus. Its axons cross to the other side of the cord.'],
  ['Strychnine', 'A poison that blocks glycine receptors. Inhibition in the cord fails and muscles go into spasm.'],
  ['Synapse', 'The junction where one neuron passes its signal to another, by releasing transmitter. Each crossing costs about half a millisecond.'],
  ['Synaptic delay', 'The time from a spike arriving at a terminal to the start of the response in the next cell: about 0.5 ms.'],
  ['Tetanus toxin', 'The toxin of Clostridium tetani. It travels into the cord and stops inhibitory interneurons releasing their transmitter: rigid spasms.'],
  ['Thalamus', 'The relay station in the middle of the brain. Pain messages arrive there before reaching the cortex.'],
  ['Threshold', 'The voltage, about 15 mV above rest, at which a neuron fires a spike.'],
  ['Ventral horn, ventral root', 'The front part of the grey matter, where motor neurons sit, and the bundle by which their axons leave the cord.'],
  ['Withdrawal reflex', 'Pulling a limb away from something painful: flexors contract, extensors relax.'],
];

export function createGlossary(el) {
  el.innerHTML = `<h3>Glossary</h3>
<input type="search" class="search" placeholder="Search ${WORDS.length} terms" aria-label="Search the glossary">
<dl class="words"></dl>
<p class="small muted" data-none hidden>No term matches.</p>`;
  const list = el.querySelector('.words');
  const none = el.querySelector('[data-none]');
  const input = el.querySelector('.search');
  const items = WORDS.slice()
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([term, text]) => {
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = text;
      list.append(dt, dd);
      return { dt, dd, hay: `${term} ${text}`.toLowerCase(), term: term.toLowerCase() };
    });
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    let shown = 0;
    for (const it of items) {
      const on = !q || it.hay.includes(q);
      it.dt.hidden = !on;
      it.dd.hidden = !on;
      if (on) shown += 1;
    }
    none.hidden = shown > 0;
  });
  return {
    find(word) {
      input.value = word;
      input.dispatchEvent(new Event('input'));
    },
  };
}
