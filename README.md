# Reflex Arc

Tap a tendon or step on a tack, then follow every spike from the sense organ through the spinal cord to the muscle, a thousand times slower than life.

**Play:** https://claude.ai/artifact/GZEDoQcVXVCqnnaogvC1d3

A browser simulation of the spinal reflexes of both legs. 318 neurons, each a Hodgkin–Huxley-type membrane, and 190 nerve fibers whose speed comes from a cable model of myelinated axons. The page draws a cross-section of the lumbar cord between the two legs; every cell glows with its membrane potential and every spike runs along its fiber at the place the model puts it. Nothing is scripted: the knee jerk, the reciprocal inhibition of the hamstrings, the Renshaw brake, the withdrawal from a tack, the crossed extension of the other leg and the two waves of pain all come out of the cells and their wiring.

## What you can do

- **Two scenes.** Sitting with your legs hanging, a reflex hammer hits the left patellar tendon (strength 1 to 5). Standing, your left foot comes down on a tack.
- **Watch it slowly.** Auto speed slows time up to 1000× around the synapses and speeds up in the quiet stretches; or pick a fixed speed, pause and replay. A narrator says what is happening and a timeline keeps every milestone with its time.
- **Oscilloscope.** Tap any cell to put its membrane potential on the scope (two traces), above the EMG of the muscles in play and the knee angles. One sweep per trial, as on a storage scope; time bases from 10 ms to 2 s, and a zoom that shows EPSPs and IPSPs of a millivolt or two.
- **Learn.** Nine chapters: from tap to kick, where the time goes, the opposite muscle lets go, Renshaw cells, small motor neurons first, stepping on a tack, two pains, H-reflex and M-wave, drugs and damage. Each asks you to predict first, runs the simulation for you (Show me), then explains the run with the numbers measured in it.
- **Lab.** Change the body: leg temperature, myelin left in the leg nerves (Guillain–Barré), spindle gain, strychnine, tetanus toxin, chronic spinal cord injury, the Jendrassik manoeuvre, cut dorsal roots. Run taps, tacks and shocks to the femoral nerve (1 to 6 mA), measure the H-reflex recruitment curve (H and M against shock strength, with a table view), and keep a log of every trial.
- **Validation.** 28 checks of the model against numbers measured in people (or cats, where human data are missing), with sources. The results computed at build time show at once; Run again repeats them in your browser.
- **Glossary.** 49 terms, searchable.

## The model

**Cells.** Per side of the cord: 12 Ia fibers from the spindles of each muscle, 6 Ib fibers from each muscle's tendon organs, 10 A-delta and 6 C pain fibers from the sole, 20 motor neurons per muscle, 6 Ia inhibitory interneurons per muscle, 5 Renshaw cells per muscle, 4 Ib inhibitory interneurons per muscle, and for the flexor reflex 8 dorsal horn interneurons, 8 intermediate interneurons, 6 extensor-inhibiting, 6 commissural, 6 flexor-inhibiting interneurons and 3 spinothalamic tract cells.

- Motor neurons have two compartments. The cell body has the spike channels (Traub–Miles kinetics as fitted by Pospischil et al. 2008) and calcium-activated potassium channels whose after-hyperpolarization limits the firing rate; the dendrite has L-type calcium channels, the persistent inward current of Booth, Rinzel & Kiehn (1997). Size and leak follow cat data, so the size principle comes out of input resistance, not out of a rule.
- Interneurons, Renshaw cells, tract cells and the spike-encoding endings of the sensory fibers are single compartments with Wang & Buzsáki (1996) kinetics, plus a slow potassium current where cells adapt. Renshaw cells are small and fast and fire bursts of over 1000 Hz.

**Nerves.** The conduction speed of each myelinated fiber comes from the double-cable model of McIntyre, Richardson & Grill (2002) for its diameter, temperature and myelin; C fibers from a continuous unmyelinated cable. Each fiber is a chain of stretches (cord at 37 °C, pelvis at 36.5 °C, thigh at the leg temperature, calf 2 °C cooler), and a spike is a point moving along it. Spikes running into each other cancel, and a new spike cannot start where another passed less than a refractory period ago: the collisions behind the H-reflex.

**Synapses.** Quantal and random: each contact has release sites and a release probability, transmitter acts after the axon delay plus 0.3 ± 0.05 ms. AMPA, NMDA, glycine, GABA and the nicotinic synapses of motor axon collaterals on Renshaw cells. Every neuron also gets background synaptic noise (Poisson quanta), and the Ia terminals are under presynaptic inhibition.

**Wiring.** The textbook circuits (Kandel ch. 32–33; Jankowska 1992; Pierrot-Deseilligny & Burke 2012): the monosynaptic stretch reflex, reciprocal Ia inhibition, recurrent inhibition through Renshaw cells, autogenic Ib inhibition, the flexor withdrawal reflex with inhibition of the extensors, the crossed extensor reflex through commissural interneurons, and the spinothalamic tract to the brain.

**Body.** Spindles after Prochazka & Gorassini (1998), with the initial burst to a sudden stretch; tendon organs respond to force and its rate of rise; pain endings to pressure above a high threshold. Muscles are motor units (Fuglevand et al. 1993) whose twitches add up and saturate, shaped by Hill's force–length–velocity relations; each motor unit spike adds its action potential to the EMG. The seated lower leg swings as a pendulum; the standing knee is locked by the weight line until it bends.

The whole model advances in steps of 0.01 ms in a Web Worker. The same seed gives the same cells and the same run; each action starts a new trial with the same cells and its own random stream, so Replay repeats a trial exactly.

## Validation

All 28 checks pass with the default seed (the seed the page uses):

| Check | Model | Real | Source |
| --- | --- | --- | --- |
| **Conduction speeds** | | | |
| Ia fibers from muscle spindles conduct fast | 71.8 m/s | 50 to 80 m/s | Large group I afferents of human leg nerves: roughly 50–75 m/s. |
| Motor axons conduct a little slower than Ia fibers | 49.9 m/s | 40 to 65 m/s | Motor nerve conduction in the human leg: about 40–60 m/s. |
| A-delta pain fibers (thin, myelinated) | 11.8 m/s | 5 to 30 m/s | A-delta fibers: about 5–30 m/s. |
| C pain fibers (no myelin) crawl | 0.8 m/s | 0.5 to 2 m/s | Unmyelinated C fibers: about 0.5–2 m/s. |
| Cooling the leg slows conduction | 2.0 m/s per °C | 1.2 to 2.6 m/s per °C | Clinical rule of thumb for fast fibers: about 1.5–2.5 m/s slower per °C of cooling. |
| **Knee jerk** | | | |
| Synaptic delay in the cord | 0.51 ms | 0.3 to 1 ms | Fast central synapses: about 0.5 ms from the spike reaching the terminal to the transmitter acting (Eccles). |
| Tap to quadriceps EMG | 21.4 ms | 16 to 24 ms | Patellar reflex latency in adults: about 18–23 ms, longer in tall people. |
| The leg kicks visibly | 6.0 ° of extension | 2 to 25 ° of extension | A normal knee jerk swings the lower leg forward by a few to about twenty degrees. |
| Size principle: a weak tap fires the smallest motor neurons | 1.00 share among the smallest | 0.75 to 1 share among the smallest | Henneman (1957): motor neurons are recruited from small to large. |
| **Reciprocal inhibition** | | | |
| The antagonist IPSP comes one synapse after the EPSP | 1.23 ms later | 0.5 to 2 ms later | Disynaptic Ia inhibition starts about 0.8–1 ms after the monosynaptic EPSP (Eccles et al. 1956). Measured as there: spindle nerves cut, a shock that fires the quadriceps Ia fibers but no motor axon, 12 trials. |
| The IPSP is a few millivolts | 1.15 mV | 0.5 to 5 mV | Disynaptic reciprocal IPSPs in motor neurons: about 1–4 mV. |
| Strychnine (glycine blocked) abolishes the IPSP | 0.07 of the normal IPSP | -1 to 0.3 of the normal IPSP | Strychnine blocks the glycine receptors of Ia inhibitory interneuron synapses. |
| **H-reflex and M-wave** | | | |
| Weak shocks give an H-reflex before any M-wave | yes | yes | With 1 ms pulses the H-reflex appears at weaker shocks than the M-wave (Ia fibers have lower thresholds). |
| Strong shocks make the H-reflex vanish (collision) | 0.04 of the largest H | 0 to 0.2 of the largest H | At supramaximal strength the antidromic motor spikes collide with the reflex spikes: only the M-wave (and F-waves) remain. |
| The largest H is a fraction of the largest M | 0.15 Hmax / Mmax | 0.05 to 0.6 Hmax / Mmax | In healthy people Hmax is usually 5–60% of Mmax, smaller in the quadriceps than in the calf. |
| M-wave latency from the groin | 3.92 ms | 3 to 7 ms | Femoral nerve stimulated below the inguinal ligament, recorded on the quadriceps: about 4–6 ms. |
| H-reflex latency | 17.12 ms | 13 to 22 ms | Quadriceps H-reflex after femoral nerve stimulation: about 15–20 ms. |
| Renshaw cells fire a high-frequency burst | 1333 Hz at the peak | 500 to 1600 Hz at the peak | After an antidromic volley Renshaw cells fire bursts that start at up to about 1,500 Hz (Eccles et al. 1954). |
| **Stepping on a tack** | | | |
| Tack to hamstring EMG (withdrawal reflex) | 123 ms | 85 to 150 ms | Nociceptive withdrawal reflex of the hamstrings: about 90–130 ms for a stimulus at the foot. |
| The foot moves before the pain is felt | 36 ms earlier | 5 to 400 ms earlier | Withdrawal is spinal: it does not wait for the brain. |
| The other leg stiffens (crossed extensor) | 14 ms after the flexor | 0 to 60 ms after the flexor | The opposite quadriceps contracts shortly after the withdrawing leg flexes, to carry the weight. |
| Second (burning) pain comes later | 1.30 s after the first | 0.7 to 1.6 s after the first | For a stimulus on the foot, second pain follows first pain by about one second (C fibers, ~1 m/s). |
| Strychnine turns withdrawal into co-contraction | 3.1 × normal quadriceps firing | 2 to 100 × normal quadriceps firing | Without glycine the extensor is no longer silenced: limbs stiffen, as in strychnine poisoning. |
| **Disease and manoeuvres** | | | |
| Jendrassik manoeuvre enlarges the knee jerk | 1.64 × motor neurons firing | 1.2 to 5 × motor neurons firing | Pulling the hooked fingers apart reinforces tendon reflexes (less presynaptic inhibition, more fusimotor drive). |
| Spinal cord injury: hyperreflexia | 1.55 × motor neurons firing | 1.25 to 20 × motor neurons firing | Below a chronic cord lesion tendon reflexes become brisk (lost descending inhibition, stronger PICs). |
| Cutting the dorsal roots abolishes the reflex | 0 motor neuron spikes | 0 motor neuron spikes | Sherrington (1898): no sensory input, no reflex. |
| Losing myelin delays the reflex | 2.9 ms later (35% myelin) | 2 to 20 ms later (35% myelin) | Demyelinating neuropathy (Guillain–Barré) slows conduction and disperses volleys. |
| …and weakens it until it is almost gone | 0.30 of the normal kick (15% myelin) | 0 to 0.4 of the normal kick (15% myelin) | Lost or reduced tendon reflexes are an early sign of Guillain–Barré syndrome. |

**Other seeds.** The model was tuned with the default seed. With 20 other seeds (other cells, fibers and random release; `npm run seeds`), 27.7 of the 28 checks pass on average and 14 seeds pass all 28. The misses: strychnine raised the quadriceps firing 1.8 to 1.95 times instead of at least twice (3 seeds); with 35% myelin the reflex came 1.9 ms late instead of at least 2 ms on one seed and was lost altogether on another, so there was no latency to measure; with 15% myelin one seed kept half its kick.

## Simplifications

- **Few cells, big synapses.** A real quadriceps has hundreds of spindles and motor neurons; here each muscle has 12 Ia fibers and 20 motor neurons, so each Ia synapse is scaled up to give the motor neurons the same total drive. A single Ia fiber's EPSP is 2 to 4 mV instead of about 0.1 mV. One consequence: a resting spindle spike gives a bump of a few millivolts. The inhibition checks therefore measure the way it was done in cats: the spindle nerves are cut, and a shock that fires all the quadriceps Ia fibers but no motor axon sends one volley.
- **Sensory axons have more persistent sodium** than motor axons (2.5×), which gives them the lower thresholds to a shock that the H-reflex test relies on. Real Ia axons do have lower thresholds; how much of it is persistent sodium is an assumption.
- **Every action is a fresh trial.** The cells are rebuilt from the seed and settle for 60 ms at rest before each tap, tack or shock. Trials differ only in their random stream: transmitter release, background noise and the phases of the resting spindle discharge.
- **One joint per leg.** Only the knee and its two muscle groups (quadriceps and hamstrings) are modelled. There is no hip or ankle and no balance: the seated lower leg is a pendulum, and the standing knee is held straight by the weight line until it bends. The crossed extensor reflex shows as the other quadriceps firing, not as a shift of weight.
- **The cord is one segment in one plane.** The pools of several lumbar and sacral segments are drawn in one cross-section; distances between them only set axon delays. The brain is a destination: a wave of tract spikes reaching the thalamus is relayed to the cortex in 12 ms, and the pain counts as felt 150 ms later, for the first (A-delta) and the second (C) wave.
- **Descending control is tone.** The brain's influence is background noise, presynaptic inhibition of Ia terminals and tonic inhibition of the flexor reflex pathway. Spinal cord injury removes that inhibition, lowers presynaptic inhibition and strengthens the motor neurons' persistent inward currents (3.5×); it does not model spasticity's slow changes. The Jendrassik manoeuvre lowers presynaptic inhibition, adds fusimotor drive and a little more background excitation.
- **Drugs and disease are single switches.** Strychnine blocks 97% of glycine receptors; tetanus toxin cuts release from all inhibitory interneurons by 97%. Guillain–Barré strips myelin in patches from the peripheral nerves only (roots spared), down to a floor of 5%: the thickest, worst-hit fibers stop conducting.
- **EMG is the sum of the motor unit potentials**, without a volume conductor. The neuromuscular junction is a fixed 0.6 ms delay that never fails.
- **The withdrawal is a single tack, once.** No sensitization, wind-up or habituation over repeated trials.

## Run it

Requires Node 20 or later.

```sh
npm ci
npm test              # unit tests: determinism, rest, conduction speeds, knee jerk, page rules (seconds)
npm run test:long     # long runs: tack, strychnine, H-reflex, inhibition, lesions, 3 s at rest (about a minute)
npm run build         # runs the 28 checks, then writes dist/index.html and dist/validation.json
npm run test:browser  # the built page in Chromium at desktop and phone width (CHROMIUM_PATH to use another)
npm run seeds         # every check on 20 other seeds (about 15 minutes)
```

`npm run build:quick` rebuilds the page with the last saved check results. CI runs the tests, rebuilds the page, fails if the committed `dist/` differs from a fresh build, and runs the browser test.

## Layout

- `src/sim/` the model: `cells.js` (membranes), `mrg.js` and `cfiber.js` (axon cables), `nerve.js` (spikes along fibers, collisions), `body.js` (sense organs, muscles, legs), `circuit.js` (cells and wiring), `engine.js` (the simulation), `server.js` (message interface for the worker), `experiments.js` and `validation.js` (standard runs and the checks).
- `src/app/` the page: `main.js`, `stage.js` (the drawing), `scope.js`, `narrator.js`, `learn.js`, `lab.js`, `checks.js`, `glossary.js`, `style.css`, `index.html`.
- `tools/build-artifact.mjs` bundles everything into one HTML fragment (the worker inlined as a Blob) for a claude.ai Artifact; `tools/seeds.mjs` runs the checks on other seeds.
- `test/unit`, `test/long`, `test/browser`.
