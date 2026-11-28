// The Validation tab: the model's numbers next to the ones measured in people
// and animals. The results computed when the page was built are shown at
// once; "Run again" repeats every check in the browser.

import { VALIDATION } from './vdata.js';

function valueText(c) {
  if (c.value === null || c.value === undefined) return 'no value';
  if (c.bool) return c.value ? 'yes' : 'no';
  return `${Number(c.value).toFixed(c.digits ?? 1)}${c.unit ? ` ${c.unit}` : ''}`;
}

function targetText(c) {
  if (c.bool) return 'yes';
  const [lo, hi] = c.target;
  const d = c.digits ?? 1;
  const f = (x) => (Math.abs(x) >= 100 ? Math.round(x) : +x.toFixed(Math.max(0, d)));
  if (lo === hi) return `${f(lo)}${c.unit ? ` ${c.unit}` : ''}`;
  return `${f(lo)} to ${f(hi)}${c.unit ? ` ${c.unit}` : ''}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function createChecks(el, app) {
  let result = VALIDATION;
  let job = null;
  let fresh = false;

  function render() {
    const groups = [];
    for (const c of result.checks) {
      let g = groups.find((x) => x.id === c.group);
      if (!g) groups.push((g = { id: c.group, title: c.groupTitle, checks: [] }));
      g.checks.push(c);
    }
    el.innerHTML = `
<h3>Validation</h3>
<p class="score">${result.passed} of ${result.total}</p>
<p class="small muted">${result.total ? `checks land in the range measured in people or animals. ${fresh ? `Just measured in your browser in ${Math.round(result.seconds ?? 0)} s.` : 'Measured when this page was built with the default seed; run them again here to see the same numbers come out.'}` : 'The checks have not been run for this build. Press Run the checks.'}</p>
<div class="row"><button type="button" class="btn small" data-run>${job ? 'Stop' : result.total ? 'Run again' : 'Run the checks'}</button><span class="small muted" data-status></span></div>
<div class="progress" data-progress ${job ? '' : 'hidden'}><i></i></div>
${groups
  .map(
    (g) => `<h4>${esc(g.title)}</h4><ul class="checks">${g.checks
      .map(
        (c) => `<li class="${c.pass ? 'pass' : 'fail'}"><p class="name">${esc(c.name)}</p><p class="meas">${c.pass ? 'Model' : 'Model, outside the range'}: ${esc(valueText(c))} · real: ${esc(targetText(c))}</p><p class="src">${esc(c.source)}</p></li>`,
      )
      .join('')}</ul>`,
  )
  .join('')}
<p class="small muted">Each check runs its own trials with the default seed. Release of transmitter is random, so other seeds give slightly different numbers; the README reports how many checks pass over 20 seeds.</p>`;
    el.querySelector('[data-run]').addEventListener('click', run);
  }

  function run() {
    if (job) {
      job.cancel();
      return;
    }
    const status = () => el.querySelector('[data-status]');
    job = app.task({ name: 'validate' }, (p) => {
      const bar = el.querySelector('[data-progress] i');
      if (bar) bar.style.width = `${Math.round(100 * p.overall)}%`;
      const s = status();
      if (s) s.textContent = `${p.group}…`;
    });
    render();
    status().textContent = 'Starting…';
    job.promise
      .then((res) => {
        job = null;
        if (res?.checks?.length) {
          result = res;
          fresh = true;
        }
        render();
      })
      .catch((err) => {
        job = null;
        render();
        status().textContent = err?.message === 'cancelled' ? 'Stopped.' : `Could not finish: ${err?.message ?? err}`;
      });
  }

  render();
  return { run };
}
