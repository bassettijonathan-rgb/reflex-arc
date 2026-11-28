// Runs every Validation check again with other seeds (other random cells,
// fibers and release), to show how much the results depend on the default
// seed. Takes about 45 seconds per seed.
//
//   node tools/seeds.mjs [count]

import { runValidation } from '../src/sim/validation.js';
import { useSeed } from '../src/sim/experiments.js';

const count = Number(process.argv[2] ?? 20);
const perCheck = {};
const totals = [];
for (let k = 1; k <= count; k++) {
  const seed = `seed${k}`;
  useSeed(seed);
  const r = await runValidation();
  totals.push(r.passed);
  for (const c of r.checks) {
    const e = (perCheck[c.id] ??= { name: c.name, pass: 0, values: [] });
    if (c.pass) e.pass += 1;
    e.values.push(c.value);
  }
  console.log(`${seed}: ${r.passed}/${r.total}${r.checks.filter((c) => !c.pass).map((c) => ` ${c.id}=${typeof c.value === 'number' ? c.value.toFixed(2) : c.value}`).join('')}`);
}
const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
console.log(`\nmean over ${count} seeds: ${mean.toFixed(2)} of ${Object.keys(perCheck).length} checks pass`);
for (const [id, e] of Object.entries(perCheck)) console.log(`${id.padEnd(26)} ${String(e.pass).padStart(2)}/${count}  ${e.name}`);
