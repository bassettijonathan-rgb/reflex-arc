// The Lab tab: change the body (temperature, myelin, drugs, lesions), run
// taps, tacks and nerve shocks, measure the H-reflex recruitment curve, and
// keep a log of every trial.

const HEALTHY = { limbTemp: 35, myelin: 1, strychnine: 0, tetanus: 0, sci: 0, jendrassik: 0, rootCut: 0, spindleGain: 1 };
const LEVELS = [1.6, 1.7, 1.8, 1.9, 2.0, 2.2, 2.4, 2.6, 2.9, 3.3, 3.8, 4.6];
const DT = 0.01;

const SLIDERS = [
  { key: 'limbTemp', label: 'Leg temperature', min: 25, max: 37, step: 1, show: (x) => `${x} °C`, note: 'Cold slows conduction and synapses. The calf is 2 °C cooler than the thigh.' },
  { key: 'myelin', label: 'Myelin left in the leg nerves', min: 0.15, max: 1, step: 0.05, show: (x) => `${Math.round(x * 100)}%`, note: 'Guillain–Barré syndrome strips myelin in patches: spikes slow down, and in the thickest, worst-hit fibers they stop.' },
  { key: 'spindleGain', label: 'Spindle sensitivity', min: 0.5, max: 2, step: 0.1, show: (x) => `×${Number(x).toFixed(1)}`, note: 'Gamma motor neurons tune how hard the spindles respond to stretch.' },
];

const SWITCHES = [
  { key: 'strychnine', label: 'Strychnine', note: 'Blocks glycine receptors: reciprocal, Renshaw and withdrawal inhibition fail.' },
  { key: 'tetanus', label: 'Tetanus toxin', note: 'Stops inhibitory interneurons releasing their transmitter.' },
  { key: 'sci', label: 'Spinal cord injury, months old', note: 'Control from the brain is lost: motor neurons grow persistent currents and reflexes become brisk.' },
  { key: 'jendrassik', label: 'Jendrassik manoeuvre', note: 'Hook your fingers and pull: the spindles are tuned up and the Ia synapses released from presynaptic inhibition.' },
  { key: 'rootCut', label: 'Cut the left dorsal roots', note: 'Spindle and tendon organ signals from the left leg no longer reach the cord.' },
];

function condition(s) {
  const out = [];
  if (s.limbTemp !== undefined && s.limbTemp !== 35) out.push(`${s.limbTemp} °C`);
  if (s.myelin !== undefined && s.myelin < 1) out.push(`myelin ${Math.round(s.myelin * 100)}%`);
  if (s.spindleGain !== undefined && s.spindleGain !== 1) out.push(`spindles ×${Number(s.spindleGain).toFixed(1)}`);
  if (s.strychnine) out.push('strychnine');
  if (s.tetanus) out.push('tetanus toxin');
  if (s.sci) out.push('spinal injury');
  if (s.jendrassik) out.push('Jendrassik');
  if (s.rootCut) out.push('roots cut');
  return out.length ? out.join(', ') : 'healthy';
}

function pp(data, from, to) {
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

const fmt = (t) => (t === undefined || !Number.isFinite(t) ? '–' : t < 100 ? `${t.toFixed(1)} ms` : t < 1000 ? `${Math.round(t)} ms` : `${(t / 1000).toFixed(2)} s`);

function niceStep(span, target) {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

export function createLab(el, app) {
  el.innerHTML = `
<h3>Lab</h3>
<p class="small muted">Change the body, then run a trial. Changes apply from the next trial on.</p>
<h4>The body</h4>
${SLIDERS.map(
  (s) => `<div class="ctl">
  <label for="lab-${s.key}">${s.label}</label><span class="val" data-val="${s.key}"></span>
  <input type="range" id="lab-${s.key}" data-key="${s.key}" min="${s.min}" max="${s.max}" step="${s.step}">
  <span class="note">${s.note}</span>
</div>`,
).join('')}
${SWITCHES.map(
  (s) => `<label class="switch"><input type="checkbox" data-key="${s.key}"><span>${s.label}<small>${s.note}</small></span></label>`,
).join('')}
<div class="row"><button type="button" class="btn small" data-healthy>Back to healthy</button><span class="small muted" data-cond></span></div>
<h4>Run a trial</h4>
<div class="lab-actions">
  <button type="button" class="btn primary small" data-run="tap">Tap the tendon</button>
  <button type="button" class="btn primary small" data-run="tack">Step on the tack</button>
</div>
<div class="ctl">
  <label for="lab-mA">Shock to the femoral nerve</label><span class="val" data-val="mA"></span>
  <input type="range" id="lab-mA" min="1" max="6" step="0.1" value="2">
  <span class="note">A 1 ms pulse through the skin in the groin. Weak shocks fire Ia fibers only, strong ones motor axons too.</span>
</div>
<div class="lab-actions"><button type="button" class="btn primary small" data-run="shock">Shock</button></div>
<h4>H-reflex recruitment curve</h4>
<p class="small muted">Shocks the nerve at ${LEVELS.length} strengths, each in a fresh trial with the body as set above, and plots the two answers of the quadriceps: the direct M-wave and the reflex H-wave.</p>
<div class="lab-actions"><button type="button" class="btn small" data-hm>Measure the curve</button><span class="small muted" data-hm-status></span></div>
<div class="progress" data-hm-progress hidden><i></i></div>
<div class="chart-wrap" data-chart-wrap hidden>
  <div class="chart-key"><span><i style="background:var(--chart-h)"></i>H-reflex</span><span><i style="background:var(--chart-m)"></i>M-wave</span></div>
  <svg class="chart" data-chart role="img" aria-label="M-wave and H-reflex size against shock strength"></svg>
  <div class="chart-tip" data-chart-tip hidden></div>
  <div class="table-wrap"><table data-hm-table></table></div>
</div>
<h4>Trials</h4>
<div class="table-wrap"><table data-log><thead><tr><th>#</th><th>Trial</th><th>Body</th><th>EMG from</th><th>Result</th><th>MNs fired</th></tr></thead><tbody></tbody></table></div>
<p class="small muted" data-log-empty>Every trial you run, here or in the Learn tab, is listed here.</p>`;

  const q = (sel) => el.querySelector(sel);

  // ---------------------------------------------------------------- controls
  function syncControls() {
    const s = app.state.settings ?? {};
    for (const sl of SLIDERS) {
      const input = q(`input[data-key="${sl.key}"]`);
      const x = s[sl.key] ?? HEALTHY[sl.key];
      if (document.activeElement !== input) input.value = x;
      q(`[data-val="${sl.key}"]`).textContent = sl.show(Number(input.value));
    }
    for (const sw of SWITCHES) q(`input[data-key="${sw.key}"]`).checked = !!s[sw.key];
    q('[data-cond]').textContent = `Now: ${condition(s)}`;
  }

  for (const sl of SLIDERS) {
    const input = q(`input[data-key="${sl.key}"]`);
    input.addEventListener('input', () => {
      q(`[data-val="${sl.key}"]`).textContent = sl.show(Number(input.value));
    });
    input.addEventListener('change', () => {
      app.setSettings({ [sl.key]: Number(input.value) });
      syncControls();
    });
  }
  for (const sw of SWITCHES) {
    const input = q(`input[data-key="${sw.key}"]`);
    input.addEventListener('change', () => {
      app.setSettings({ [sw.key]: input.checked ? 1 : 0 });
      syncControls();
    });
  }
  q('[data-healthy]').addEventListener('click', () => {
    const diff = {};
    for (const [k, x] of Object.entries(HEALTHY)) if (app.state.settings[k] !== x) diff[k] = x;
    if (Object.keys(diff).length) app.setSettings(diff);
    syncControls();
  });

  const mA = q('#lab-mA');
  const showMA = () => {
    q('[data-val="mA"]').textContent = `${Number(mA.value).toFixed(1)} mA`;
  };
  mA.addEventListener('input', showMA);
  showMA();

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-run]');
    if (!b) return;
    const kind = b.dataset.run;
    if (kind === 'tap') app.act({ kind: 'tap', strength: Number(document.getElementById('strength')?.value ?? 3) });
    else if (kind === 'tack') app.act({ kind: 'tack' });
    else app.act({ kind: 'shock', mA: Number(mA.value) });
    if (window.innerWidth < 1100) document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  app.on('ready', syncControls);
  app.on('trial', syncControls);
  app.on('settings', syncControls);
  app.on('settings-sent', syncControls);

  // ---------------------------------------------------------------- H-M curve
  let job = null;
  let curve = null;
  let curveCond = '';
  const hmBtn = q('[data-hm]');
  const hmStatus = q('[data-hm-status]');
  const bar = q('[data-hm-progress]');

  hmBtn.addEventListener('click', () => {
    if (job) {
      job.cancel();
      return;
    }
    const settings = { ...app.state.settings, trial: 0 };
    const cond = condition(settings);
    const got = [];
    bar.hidden = false;
    bar.firstElementChild.style.width = '0%';
    hmBtn.textContent = 'Stop';
    hmStatus.textContent = `Shocking the nerve (${cond})…`;
    job = app.task({ name: 'hm', settings, levels: LEVELS }, (p) => {
      bar.firstElementChild.style.width = `${(100 * p.done) / p.total}%`;
      if (p.last) got.push(p.last);
      hmStatus.textContent = `${p.done} of ${p.total} shocks`;
      curve = got.slice();
      curveCond = cond;
      drawCurve();
    });
    job.promise
      .then((res) => {
        if (Array.isArray(res) && res.length) curve = res;
        curveCond = cond;
        hmStatus.textContent = `Body: ${cond}`;
        drawCurve();
      })
      .catch((err) => {
        hmStatus.textContent = err?.message === 'cancelled' ? 'Stopped.' : `Could not finish: ${err?.message ?? err}`;
      })
      .finally(() => {
        job = null;
        hmBtn.textContent = 'Measure again';
        bar.hidden = true;
      });
  });

  const chart = q('[data-chart]');
  const tip = q('[data-chart-tip]');
  let geo = null;

  function drawCurve() {
    if (!curve?.length) return;
    q('[data-chart-wrap]').hidden = false;
    const W = Math.max(240, Math.round(chart.getBoundingClientRect().width || el.clientWidth - 32));
    const H = 190;
    const L = 36;
    const R = 16;
    const T = 12;
    const B = 32;
    const x0 = LEVELS[0] - 0.1;
    const x1 = LEVELS[LEVELS.length - 1] + 0.1;
    const top = Math.max(1, ...curve.map((c) => Math.max(c.M, c.H))) * 1.08;
    const ys = niceStep(top, 4);
    const ymax = Math.ceil(top / ys) * ys;
    const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
    const Y = (y) => T + (1 - y / ymax) * (H - T - B);
    geo = { X, Y, W, H, L, R, T, B };
    let svg = '';
    for (let y = 0; y <= ymax + 1e-9; y += ys) {
      svg += `<line x1="${L}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--line)" stroke-width="1"/>`;
      svg += `<text x="${L - 6}" y="${Y(y) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${+y.toFixed(2)}</text>`;
    }
    for (let x = 2; x <= x1; x += 0.5) {
      svg += `<text x="${X(x)}" y="${H - B + 15}" text-anchor="middle" font-size="11" fill="var(--muted)">${x.toFixed(1)}</text>`;
    }
    svg += `<text x="${(L + W - R) / 2}" y="${H - 3}" text-anchor="middle" font-size="11" fill="var(--muted)">shock strength (mA)</text>`;
    svg += `<text x="${L - 30}" y="${T - 2}" font-size="11" fill="var(--muted)" dominant-baseline="hanging" transform="rotate(-90 ${L - 30} ${T - 2})" text-anchor="end">mV</text>`;
    for (const [key, col] of [
      ['M', 'var(--chart-m)'],
      ['H', 'var(--chart-h)'],
    ]) {
      const pts = curve.map((c) => `${X(c.mA).toFixed(1)},${Y(c[key]).toFixed(1)}`).join(' ');
      svg += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>`;
      for (const c of curve) svg += `<circle cx="${X(c.mA)}" cy="${Y(c[key])}" r="4" fill="${col}" stroke="var(--panel-2)" stroke-width="2"/>`;
    }
    // direct labels: M at its peak; H further right, where it runs under
    // the M-wave instead of crossing it
    const peak = (key) => curve.reduce((a, c) => (c[key] > a[key] ? c : a), curve[0]);
    const pm = peak('M');
    const ph = peak('H');
    const hAt = curve.filter((c) => c.H >= 0.6 * ph.H).pop() ?? ph;
    for (const [p, val, name] of [
      [pm, pm.M, 'M-wave'],
      [hAt, hAt.H, 'H-reflex'],
    ]) {
      if (val <= 0) continue;
      const x = Math.min(W - R - 30, Math.max(L + 30, X(p.mA)));
      svg += `<text x="${x}" y="${Y(val) - 9}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ink)">${name}</text>`;
    }
    svg += `<line data-cross x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--faint)" stroke-width="1" visibility="hidden"/>`;
    svg += `<rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" data-hit/>`;
    chart.setAttribute('viewBox', `0 0 ${W} ${H}`);
    chart.setAttribute('height', String(H));
    chart.innerHTML = svg;
    const t = q('[data-hm-table]');
    t.innerHTML = `<thead><tr><th>mA</th><th>Ia fibers</th><th>Motor axons</th><th>M-wave</th><th>H-reflex</th></tr></thead><tbody>${curve
      .map((c) => `<tr><td class="num">${c.mA.toFixed(1)}</td><td class="num">${c.nIa} of 12</td><td class="num">${c.nMotor} of 20</td><td class="num">${c.M.toFixed(2)} mV</td><td class="num">${c.H.toFixed(2)} mV</td></tr>`)
      .join('')}</tbody><caption class="small muted" style="caption-side:bottom;text-align:left;padding-top:4px">Body: ${curveCond}. EMG peak to peak; M from 2 to 13.5 ms, H from 14 to 30 ms after the shock.</caption>`;
  }

  chart.addEventListener('pointermove', (e) => {
    if (!geo || !curve?.length) return;
    const r = chart.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * geo.W;
    let best = curve[0];
    for (const c of curve) if (Math.abs(geo.X(c.mA) - sx) < Math.abs(geo.X(best.mA) - sx)) best = c;
    const cross = chart.querySelector('[data-cross]');
    const x = geo.X(best.mA);
    cross.setAttribute('x1', x);
    cross.setAttribute('x2', x);
    cross.setAttribute('visibility', 'visible');
    tip.innerHTML = `${best.mA.toFixed(1)} mA · M <b>${best.M.toFixed(2)}</b> · H <b>${best.H.toFixed(2)}</b> mV`;
    tip.style.left = `${(x / geo.W) * r.width}px`;
    tip.style.top = `${(geo.Y(Math.max(best.M, best.H)) / geo.H) * r.height + 6}px`;
    tip.hidden = false;
  });
  chart.addEventListener('pointerleave', () => {
    tip.hidden = true;
    chart.querySelector('[data-cross]')?.setAttribute('visibility', 'hidden');
  });
  new ResizeObserver(() => drawCurve()).observe(el);

  // ---------------------------------------------------------------- trial log
  const rows = [];
  let row = null;
  let lastRender = 0;

  function name(a) {
    if (a.kind === 'tap') return `Tap, strength ${a.strength ?? 3}`;
    if (a.kind === 'tack') return 'Tack';
    return `Shock ${Number(a.mA).toFixed(1)} mA`;
  }

  function measure(r) {
    const f = app.firsts();
    const a = r.action;
    if (a.kind === 'tap') {
      r.onset = f['emg.L.Q'];
      r.result = `kick ${app.state.maxKnee.L.toFixed(1)}°`;
      r.mns = app.firedSince('L.MNQ').length;
    } else if (a.kind === 'tack') {
      r.onset = f['emg.L.H'];
      r.result = `knee bends ${app.state.maxKnee.L.toFixed(0)}°`;
      r.mns = app.firedSince('L.MNH').length;
    } else {
      const lq = app.scopeData('LQ');
      r.onset = f['emg.L.Q'];
      r.result = `M ${pp(lq, 2, 13.5).toFixed(1)} · H ${pp(lq, 14, 30).toFixed(1)} mV`;
      r.mns = app.firedSince('L.MNQ').length;
    }
  }

  function renderLog() {
    lastRender = performance.now();
    const body = q('[data-log] tbody');
    body.innerHTML = rows
      .slice()
      .reverse()
      .map((r) => `<tr><td class="num">${r.n}</td><td>${name(r.action)}</td><td>${r.cond}</td><td class="num">${fmt(r.onset)}</td><td>${r.result ?? ''}</td><td class="num">${r.mns ?? ''}</td></tr>`)
      .join('');
    q('[data-log-empty]').hidden = rows.length > 0;
  }

  let count = 0;
  app.on('trial', (msg) => {
    count += 1;
    row = { n: count, action: msg.action, cond: condition(app.state.settings) };
    rows.push(row);
    if (rows.length > 30) rows.shift();
    renderLog();
  });
  app.on('ready', () => {
    row = null;
  });
  app.on('frame', () => {
    if (!row || app.state.trialKind === 'rest') return;
    measure(row);
    if (performance.now() - lastRender > 500) renderLog();
  });
  app.on('ended', () => {
    if (row) measure(row);
    renderLog();
  });

  syncControls();
  return { syncControls };
}
