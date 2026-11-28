// The lumbar spinal cord and the nerves of both legs: which cells there are,
// what they look like and who talks to whom.
//
// Each leg has two muscle groups at the knee: the quadriceps (extensor) and
// the hamstrings (flexor). Pools are named by side (L or R) and kind.
// The wiring is the textbook one (Kandel ch. 32-33; Jankowska 1992;
// Pierrot-Deseilligny & Burke 2012):
//
//  stretch reflex   Ia (quadriceps) -> quadriceps motor neurons, one synapse
//  reciprocal       Ia (quadriceps) -> Ia inhibitory interneuron ->
//                   hamstring motor neurons (and the opposite Ia interneuron)
//  recurrent        motor axon collateral -> Renshaw cell -> the same motor
//                   neurons, their Ia interneuron and the other Renshaw cells
//  autogenic        Ib (tendon organ) -> Ib interneuron -> same muscle's
//                   motor neurons
//  withdrawal       A-delta / C pain fibers -> dorsal horn interneuron ->
//                   intermediate interneuron -> flexor motor neurons, and ->
//                   inhibitory interneuron -> extensor motor neurons
//  crossed extensor intermediate / dorsal horn -> commissural interneuron ->
//                   the other side's extensor motor neurons, and -> an
//                   inhibitory interneuron -> the other side's flexors
//  pain to brain    A-delta / C -> tract cell (spinothalamic) -> thalamus

export const SIDES = ['L', 'R'];

// pool kinds: label, cell type, count, excitatory or inhibitory, transmitter
export const KINDS = {
  IaQ: { label: 'Ia fibers from the quadriceps spindles', short: 'Ia (quadriceps)', type: 'afferent', n: 12, sign: 'exc', tx: 'glutamate' },
  IaH: { label: 'Ia fibers from the hamstring spindles', short: 'Ia (hamstrings)', type: 'afferent', n: 12, sign: 'exc', tx: 'glutamate' },
  IbQ: { label: 'Ib fibers from quadriceps tendon organs', short: 'Ib (quadriceps)', type: 'afferent', n: 6, sign: 'exc', tx: 'glutamate' },
  IbH: { label: 'Ib fibers from hamstring tendon organs', short: 'Ib (hamstrings)', type: 'afferent', n: 6, sign: 'exc', tx: 'glutamate' },
  Ad: { label: 'A-delta pain fibers from the sole', short: 'A-delta (sole)', type: 'afferent', n: 10, sign: 'exc', tx: 'glutamate' },
  C: { label: 'C pain fibers from the sole', short: 'C (sole)', type: 'afferent', n: 6, sign: 'exc', tx: 'glutamate' },
  MNQ: { label: 'Quadriceps motor neurons', short: 'Quadriceps MN', type: 'motor', n: 20, sign: 'exc', tx: 'acetylcholine' },
  MNH: { label: 'Hamstring motor neurons', short: 'Hamstring MN', type: 'motor', n: 20, sign: 'exc', tx: 'acetylcholine' },
  IaINQ: { label: 'Ia inhibitory interneurons (driven by quadriceps Ia)', short: 'Ia inhibitory IN (Q)', type: 'in', n: 6, sign: 'inh', tx: 'glycine' },
  IaINH: { label: 'Ia inhibitory interneurons (driven by hamstring Ia)', short: 'Ia inhibitory IN (H)', type: 'in', n: 6, sign: 'inh', tx: 'glycine' },
  RCQ: { label: 'Renshaw cells of the quadriceps pool', short: 'Renshaw (Q)', type: 'renshaw', n: 5, sign: 'inh', tx: 'glycine + GABA' },
  RCH: { label: 'Renshaw cells of the hamstring pool', short: 'Renshaw (H)', type: 'renshaw', n: 5, sign: 'inh', tx: 'glycine + GABA' },
  IbINQ: { label: 'Ib inhibitory interneurons (quadriceps)', short: 'Ib inhibitory IN (Q)', type: 'in', n: 4, sign: 'inh', tx: 'glycine' },
  IbINH: { label: 'Ib inhibitory interneurons (hamstrings)', short: 'Ib inhibitory IN (H)', type: 'in', n: 4, sign: 'inh', tx: 'glycine' },
  DH: { label: 'Dorsal horn excitatory interneurons (pain)', short: 'Dorsal horn IN', type: 'in', n: 8, sign: 'exc', tx: 'glutamate' },
  FX: { label: 'Intermediate excitatory interneurons (flexor reflex)', short: 'Flexor reflex IN', type: 'in', n: 8, sign: 'exc', tx: 'glutamate' },
  InE: { label: 'Inhibitory interneurons onto extensor motor neurons', short: 'Extensor-inhibiting IN', type: 'in', n: 6, sign: 'inh', tx: 'glycine' },
  CIN: { label: 'Commissural interneurons (cross to the other side)', short: 'Commissural IN', type: 'in', n: 6, sign: 'exc', tx: 'glutamate' },
  InF: { label: 'Inhibitory interneurons onto flexor motor neurons', short: 'Flexor-inhibiting IN', type: 'in', n: 6, sign: 'inh', tx: 'glycine' },
  PN: { label: 'Spinothalamic tract cells (to the brain)', short: 'Tract cell', type: 'tract', n: 3, sign: 'exc', tx: 'glutamate' },
};

// Membranes of the single-compartment cells: area (cm²), gate speed (phi),
// densities (mS/cm²) of leak, sodium, potassium and the slow potassium
// current that makes a cell adapt (gM, with time constant tauW in ms).
// Renshaw cells are small and fast: they can fire bursts near 1000 Hz.
export const CELL_TYPES = {
  encoder: { area: 5e-5, phi: 5, gM: 0.3, tauW: 40 }, // Ia, Ib, A-delta endings
  encoderC: { area: 5e-5, phi: 2.5, gM: 0.6, tauW: 150 }, // C endings
  renshaw: { area: 6e-5, phi: 20, gNa: 150, gK: 40, gL: 0.4, gM: 1, tauW: 30 },
  tract: { area: 8e-5, phi: 5, gM: 0.4, tauW: 80, gL: 0.2 },
  inFast: { area: 8e-5, phi: 5, gL: 0.3 }, // Ia and Ib inhibitory interneurons
  in: { area: 8e-5, phi: 5, gM: 0.3, tauW: 60, gL: 0.2 },
};

// Fiber anatomy (lengths in m) from the spinal cord out. temp: 'cord',
// 'trunk' (pelvis, 36.5 °C), 'thigh' (limb temperature), 'calf' (limb
// temperature minus 2 °C).
export const PATHS = {
  quad: [
    { name: 'dorsal or ventral root', length: 0.12, temp: 'cord' },
    { name: 'lumbar plexus and femoral nerve in the pelvis', length: 0.12, temp: 'trunk' },
    { name: 'femoral nerve in the thigh', length: 0.22, temp: 'thigh' },
  ],
  ham: [
    { name: 'sacral roots', length: 0.2, temp: 'cord' },
    { name: 'sciatic nerve in the pelvis', length: 0.14, temp: 'trunk' },
    { name: 'sciatic nerve in the thigh', length: 0.24, temp: 'thigh' },
  ],
  sole: [
    { name: 'sacral roots', length: 0.2, temp: 'cord' },
    { name: 'sciatic nerve in the pelvis', length: 0.14, temp: 'trunk' },
    { name: 'sciatic nerve in the thigh', length: 0.42, temp: 'thigh' },
    { name: 'tibial nerve in the calf and foot', length: 0.42, temp: 'calf' },
  ],
  tract: [{ name: 'spinothalamic tract to the thalamus', length: 0.46, temp: 'cord' }],
};

// fiber diameter (µm): mean and spread
export const DIAMETERS = {
  Ia: [14.3, 0.6],
  Ib: [12.8, 0.6],
  Ad: [3.2, 0.5],
  C: [0.9, 0.15], // unmyelinated
  MNsmall: 8.6,
  MNlarge: 12.6,
  tract: 3.6,
};

// Intraspinal axons (length m, diameter µm): from the root entry or cell to
// its targets. Delays come from the same cable model at 37 °C.
export const LOCAL = {
  IaToMN: [0.0025, 3],
  IaToIN: [0.0015, 3],
  IbToIN: [0.0015, 3],
  IaINaxon: [0.002, 3],
  RCaxon: [0.0015, 2],
  MNcollateral: [0.0008, 2],
  IbINaxon: [0.0015, 2.5],
  painToDH: [0.001, 1.5],
  DHtoFX: [0.0008, 2],
  FXtoMNH: [0.002, 3],
  FXtoInE: [0.03, 4], // up two to three segments to the quadriceps pool
  InEaxon: [0.0015, 2.5],
  toCIN: [0.0015, 2.5],
  CINaxon: [0.035, 4], // across the midline and up to the quadriceps pool
  InFaxon: [0.0015, 2.5],
  toPN: [0.001, 1.5],
};

// Projections. q: µS per vesicle; sites: release sites per contact;
// p: release probability; prob: chance that a given pair is connected;
// comp: 's' soma or 'd' dendrite (motor neurons); crossed: the target is
// on the other side.
export const PROJECTIONS = [
  // stretch reflex
  { from: 'IaQ', to: 'MNQ', comp: 'd', rec: { ampa: 0.024 }, sites: 6, p: 0.6, prob: 0.9, local: 'IaToMN', ia: true },
  { from: 'IaH', to: 'MNH', comp: 'd', rec: { ampa: 0.024 }, sites: 6, p: 0.6, prob: 0.9, local: 'IaToMN', ia: true },
  // weaker heteronymous Ia: none between antagonists
  // reciprocal inhibition
  { from: 'IaQ', to: 'IaINQ', rec: { ampa: 0.0042 }, sites: 4, p: 0.6, prob: 0.8, local: 'IaToIN', ia: true },
  { from: 'IaH', to: 'IaINH', rec: { ampa: 0.0042 }, sites: 4, p: 0.6, prob: 0.8, local: 'IaToIN', ia: true },
  { from: 'IaINQ', to: 'MNH', comp: 's', rec: { gly: 0.012 }, sites: 5, p: 0.5, prob: 0.8, local: 'IaINaxon', inhib: true },
  { from: 'IaINH', to: 'MNQ', comp: 's', rec: { gly: 0.012 }, sites: 5, p: 0.5, prob: 0.8, local: 'IaINaxon', inhib: true },
  { from: 'IaINQ', to: 'IaINH', rec: { gly: 0.0015 }, sites: 3, p: 0.5, prob: 0.6, local: 'IaINaxon', inhib: true },
  { from: 'IaINH', to: 'IaINQ', rec: { gly: 0.0015 }, sites: 3, p: 0.5, prob: 0.6, local: 'IaINaxon', inhib: true },
  // recurrent inhibition (motor axon collaterals onto Renshaw cells)
  { from: 'MNQ', to: 'RCQ', rec: { nach: 0.002, nachs: 0.0001 }, sites: 4, p: 0.6, prob: 0.6, local: 'MNcollateral', collateral: true },
  { from: 'MNH', to: 'RCH', rec: { nach: 0.002, nachs: 0.0001 }, sites: 4, p: 0.6, prob: 0.6, local: 'MNcollateral', collateral: true },
  { from: 'RCQ', to: 'MNQ', comp: 's', rec: { gly: 0.004, gaba: 0.0015 }, sites: 4, p: 0.5, prob: 0.7, local: 'RCaxon', inhib: true },
  { from: 'RCH', to: 'MNH', comp: 's', rec: { gly: 0.004, gaba: 0.0015 }, sites: 4, p: 0.5, prob: 0.7, local: 'RCaxon', inhib: true },
  { from: 'RCQ', to: 'IaINQ', rec: { gly: 0.0012 }, sites: 3, p: 0.5, prob: 0.6, local: 'RCaxon', inhib: true },
  { from: 'RCH', to: 'IaINH', rec: { gly: 0.0012 }, sites: 3, p: 0.5, prob: 0.6, local: 'RCaxon', inhib: true },
  { from: 'RCQ', to: 'RCH', rec: { gly: 0.0006 }, sites: 3, p: 0.5, prob: 0.4, local: 'RCaxon', inhib: true },
  { from: 'RCH', to: 'RCQ', rec: { gly: 0.0006 }, sites: 3, p: 0.5, prob: 0.4, local: 'RCaxon', inhib: true },
  // autogenic inhibition
  { from: 'IbQ', to: 'IbINQ', rec: { ampa: 0.0012 }, sites: 4, p: 0.6, prob: 0.8, local: 'IbToIN' },
  { from: 'IbH', to: 'IbINH', rec: { ampa: 0.0012 }, sites: 4, p: 0.6, prob: 0.8, local: 'IbToIN' },
  { from: 'IaQ', to: 'IbINQ', rec: { ampa: 0.0003 }, sites: 3, p: 0.6, prob: 0.5, local: 'IaToIN', ia: true },
  { from: 'IaH', to: 'IbINH', rec: { ampa: 0.0003 }, sites: 3, p: 0.6, prob: 0.5, local: 'IaToIN', ia: true },
  { from: 'IbINQ', to: 'MNQ', comp: 's', rec: { gly: 0.006 }, sites: 4, p: 0.5, prob: 0.7, local: 'IbINaxon', inhib: true },
  { from: 'IbINH', to: 'MNH', comp: 's', rec: { gly: 0.006 }, sites: 4, p: 0.5, prob: 0.7, local: 'IbINaxon', inhib: true },
  // withdrawal (flexor reflex)
  { from: 'Ad', to: 'DH', rec: { ampa: 0.0045, nmda: 0.0003 }, sites: 4, p: 0.6, prob: 0.7, local: 'painToDH' },
  { from: 'C', to: 'DH', rec: { ampa: 0.003, nmda: 0.0008 }, sites: 4, p: 0.6, prob: 0.7, local: 'painToDH' },
  { from: 'DH', to: 'FX', rec: { ampa: 0.0038, nmda: 0.0002 }, sites: 4, p: 0.6, prob: 0.6, local: 'DHtoFX' },
  { from: 'FX', to: 'MNH', comp: 'd', rec: { ampa: 0.04, nmda: 0.005 }, sites: 6, p: 0.5, prob: 0.6, local: 'FXtoMNH' },
  { from: 'FX', to: 'InE', rec: { ampa: 0.0035, nmda: 0.0002 }, sites: 4, p: 0.6, prob: 0.6, local: 'FXtoInE' },
  { from: 'InE', to: 'MNQ', comp: 's', rec: { gly: 0.01 }, sites: 5, p: 0.5, prob: 0.7, local: 'InEaxon', inhib: true },
  // the same interneurons also excite the extensors a little; normally the
  // inhibition wins, and glycine block (strychnine) unmasks it
  { from: 'FX', to: 'MNQ', comp: 'd', rec: { ampa: 0.012 }, sites: 6, p: 0.5, prob: 0.5, local: 'FXtoInE' },
  // crossed extensor
  { from: 'DH', to: 'CIN', rec: { ampa: 0.0022, nmda: 0.0002 }, sites: 4, p: 0.6, prob: 0.5, local: 'toCIN' },
  { from: 'FX', to: 'CIN', rec: { ampa: 0.0022, nmda: 0.0002 }, sites: 4, p: 0.6, prob: 0.5, local: 'toCIN' },
  { from: 'CIN', to: 'MNQ', comp: 'd', rec: { ampa: 0.016, nmda: 0.004 }, sites: 6, p: 0.5, prob: 0.6, local: 'CINaxon', crossed: true },
  { from: 'CIN', to: 'InF', rec: { ampa: 0.0035, nmda: 0.0002 }, sites: 4, p: 0.6, prob: 0.6, local: 'CINaxon', crossed: true },
  { from: 'InF', to: 'MNH', comp: 's', rec: { gly: 0.01 }, sites: 5, p: 0.5, prob: 0.7, local: 'InFaxon', inhib: true },
  // pain to the brain
  { from: 'Ad', to: 'PN', rec: { ampa: 0.0035, nmda: 0.0003 }, sites: 4, p: 0.6, prob: 0.8, local: 'toPN' },
  { from: 'C', to: 'PN', rec: { ampa: 0.003, nmda: 0.001 }, sites: 4, p: 0.6, prob: 0.8, local: 'toPN' },
];

// background synaptic noise (descending and propriospinal tone): Poisson
// trains of single quanta, rate per cell in Hz
export const BACKGROUND = {
  motor: { exc: { rate: 3000, q: 0.0012, kind: 'ampa', comp: 'd' }, inh: { rate: 900, q: 0.0015, kind: 'gly', comp: 's' } },
  in: { exc: { rate: 500, q: 0.00025, kind: 'ampa' }, inh: { rate: 300, q: 0.0003, kind: 'gly' } },
  renshaw: { exc: { rate: 200, q: 0.0002, kind: 'ampa' }, inh: { rate: 200, q: 0.0002, kind: 'gly' } },
  tract: { exc: { rate: 300, q: 0.0002, kind: 'ampa' }, inh: { rate: 300, q: 0.0002, kind: 'gly' } },
};

// tonic descending inhibition of the flexor reflex pathway (dorsal
// reticulospinal system), removed by spinal cord injury: extra inhibitory
// noise on these pools
export const DESCENDING_FRA_INHIBITION = { pools: ['DH', 'FX', 'CIN'], rate: 900, q: 0.0005 };
