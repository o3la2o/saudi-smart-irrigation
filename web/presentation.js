/* Offline presentation controller. IrrigationSim owns all experiment calculations. */
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const slides = Array.from(document.querySelectorAll('.slide'));
  const labels = { normal: 'Normal sensors', missing: 'Missing readings', stuck: 'False wet reading', shortage: 'Water shortage', combined: 'Fault + shortage' };
  const controllers = { fixed: 'Fixed schedule', sensor: 'Trust the sensor', bayes: 'Bayesian agent' };
  const controllerDetails = { fixed: 'Regular watering times', sensor: 'Reading-based decisions', bayes: 'Reasoning under uncertainty' };
  const state = { slide: 0, result: null, controller: 'bayes', scenario: 'stuck', seed: 7, index: 0, playing: false, timer: null, speed: 2 };
  const number = (value, decimals = 0) => Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US', { maximumFractionDigits: decimals, minimumFractionDigits: decimals }) : '—';
  const percent = value => value == null || !Number.isFinite(Number(value)) ? 'Missing' : Math.round(Math.max(0, Math.min(1, value)) * 100) + '%';
  const sum = values => values.reduce((total, value) => total + value, 0);
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;

  function announce(message) { $('announcement').textContent = message; }
  function toast(message) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').hidden = false; toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4200); }
  function showSlide(index, updateHash = true) {
    const nextIndex = Math.max(0, Math.min(slides.length - 1, index));
    if (nextIndex !== 4) pause();
    slides.forEach((slide, i) => { const active = i === nextIndex; slide.classList.toggle('active', active); slide.hidden = !active; if (active) slide.scrollTop = 0; });
    state.slide = nextIndex;
    $('slide-number').textContent = String(nextIndex + 1).padStart(2, '0');
    $('slide-total').textContent = String(slides.length).padStart(2, '0');
    $('slide-title').textContent = slides[nextIndex].dataset.title;
    $('previous').disabled = nextIndex === 0;
    $('next').disabled = nextIndex === slides.length - 1;
    $('deck-progress-fill').style.width = ((nextIndex + 1) / slides.length * 100) + '%';
    document.querySelectorAll('.slide-dot').forEach((dot, i) => { if (i === nextIndex) dot.setAttribute('aria-current', 'step'); else dot.removeAttribute('aria-current'); });
    if (updateHash) { try { history.replaceState(null, '', '#' + (nextIndex + 1)); } catch (_) { /* Navigation also works when history is unavailable. */ } }
    announce('Slide ' + (nextIndex + 1) + ': ' + slides[nextIndex].dataset.title);
  }
  slides.forEach((slide, i) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'slide-dot'; button.setAttribute('aria-label', 'Slide ' + (i + 1) + ': ' + slide.dataset.title); button.title = slide.dataset.title; button.addEventListener('click', () => showSlide(i)); $('slide-dots').appendChild(button); });
  $('previous').addEventListener('click', () => showSlide(state.slide - 1));
  $('next').addEventListener('click', () => showSlide(state.slide + 1));
  document.querySelectorAll('[data-next]').forEach(button => button.addEventListener('click', () => showSlide(state.slide + 1)));
  ['demo-shortcut', 'closing-demo', 'edit-experiment'].forEach(id => $(id).addEventListener('click', () => showSlide(4)));
  document.querySelector('.wordmark').addEventListener('click', event => { event.preventDefault(); showSlide(0); });
  async function fullscreen() { try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); else await document.exitFullscreen(); } catch (_) { toast('Use your browser’s full-screen shortcut (usually F11).'); } }
  $('fullscreen').addEventListener('click', fullscreen);
  document.addEventListener('fullscreenchange', () => { $('fullscreen').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (event.key === 'Escape') { pause(); return; }
    if (target && (target.closest('input,select,textarea') || target.isContentEditable)) return;
    // Buttons and links retain native activation while arrow shortcuts remain
    // available after clicking a slide-navigation or playback button.
    if ((event.key === ' ' || event.key === 'Enter') && target && target.closest('button,a')) return;
    if (['ArrowRight', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); showSlide(state.slide + 1); }
    else if (['ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); showSlide(state.slide - 1); }
    else if (event.key === 'Home') { event.preventDefault(); showSlide(0); }
    else if (event.key === 'End') { event.preventDefault(); showSlide(slides.length - 1); }
    else if (event.key.toLowerCase() === 'f') { event.preventDefault(); fullscreen(); }
    else if (event.key.toLowerCase() === 'p' && state.slide === 4) { event.preventDefault(); togglePlay(); }
    else if (event.key === 'Escape') { pause(); }
  });
  window.addEventListener('hashchange', () => { const requested = Number(location.hash.slice(1)); if (Number.isInteger(requested) && requested >= 1 && requested <= slides.length) showSlide(requested - 1, false); });

  function createZones() {
    $('farm-zones').innerHTML = Array.from({ length: 4 }, (_, zone) => '<div class="plot" id="zone-' + zone + '"><div class="plot-top"><strong>Zone ' + (zone + 1) + '</strong><span class="soil-status" id="soil-status-' + zone + '">—</span></div><div class="plot-visual"><svg aria-hidden="true" viewBox="0 0 100 120"><use href="#palm"/></svg><svg aria-hidden="true" viewBox="0 0 100 120"><use href="#palm"/></svg><svg aria-hidden="true" viewBox="0 0 100 120"><use href="#palm"/></svg><div class="irrigation-pipe"></div></div><div class="plot-values"><span>Sensor · start<strong id="reading-' + zone + '">—</strong></span><span>Estimate · start<strong id="estimate-' + zone + '">—</strong></span><span class="viewer-value">True · viewer<strong id="actual-' + zone + '">—</strong></span></div><div class="plot-bottom"><span class="water-dose" id="dose-' + zone + '">— L</span><span id="end-moisture-' + zone + '">End: —</span><span class="fault-confidence" id="fault-' + zone + '"></span></div></div>').join('');
  }
  function trace() { return state.result ? state.result.traces[state.controller] : []; }
  function currentFrame() { return trace()[state.index]; }
  function pause() { clearTimeout(state.timer); state.timer = null; state.playing = false; if ($('play')) $('play').textContent = '▶ Play'; if ($('simulation-state')) $('simulation-state').textContent = state.result && state.index === trace().length - 1 ? 'Complete' : 'Paused'; if ($('sim-workspace')) $('sim-workspace').classList.add('is-paused'); }
  function togglePlay() {
    if (!state.result) return;
    if (state.playing) { pause(); announce('Simulation paused.'); return; }
    if (state.index >= trace().length - 1) { state.index = 0; renderFrame(); }
    state.playing = true;
    $('play').textContent = 'Ⅱ Pause'; $('simulation-state').textContent = 'Playing'; $('sim-workspace').classList.remove('is-paused');
    tick(); announce('Simulation playing.');
  }
  function tick() {
    clearTimeout(state.timer);
    if (!state.playing) return;
    state.timer = setTimeout(() => {
      if (!state.playing) return;
      if (state.index >= trace().length - 1) { pause(); announce('The 30-day simulation is complete. Continue to the comparison slide.'); return; }
      state.index += 1; renderFrame();
      if (state.index >= trace().length - 1) { pause(); announce('The 30-day simulation is complete. Continue to the comparison slide.'); } else tick();
    }, 1600 / state.speed);
  }
  function jumpTo(index) { pause(); state.index = Math.max(0, Math.min(trace().length - 1, index)); renderFrame(); }
  function renderFrame() {
    const frame = currentFrame(); if (!frame) return;
    const config = state.result.config;
    const trueStart = frame.actualBefore || frame.actual;
    const water = sum(frame.actions);
    $('time-label').textContent = 'Day ' + frame.day + ' · ' + String(frame.hour).padStart(2, '0') + ':00';
    $('timeline').value = state.index;
    $('timeline-caption').textContent = 'Interval ' + (state.index + 1) + ' / ' + trace().length;
    $('timeline').setAttribute('aria-valuetext', 'Day ' + frame.day + ', ' + String(frame.hour).padStart(2, '0') + ':00, interval ' + (state.index + 1));
    $('weather-value').textContent = number(frame.temperature, 0);
    const tankCapacity = config.tankCapacity || 1600;
    $('tank-liquid').style.height = (Math.max(0, Math.min(1, frame.tankAfter / tankCapacity)) * 100) + '%';
    $('tank-level').textContent = number(frame.tankAfter);
    $('tank-liquid').parentElement.setAttribute('aria-label', 'Water tank: ' + number(frame.tankAfter) + ' of ' + number(tankCapacity) + ' litres, after this decision');
    $('pump-light').parentElement.classList.toggle('active', water > 0);
    $('refill-label').textContent = frame.refillLitres > 0 ? '+' + number(frame.refillLitres) + ' L supplied' : 'No refill this interval';
    $('action-total').textContent = number(water) + ' L';
    $('explanation').textContent = frame.explanation;
    $('feasible-plans').textContent = number(frame.feasibleCandidates) + ' / ' + number(frame.candidates || 81);
    $('allowance-left').textContent = number(frame.remainingAllowance) + ' L';
    $('water-total').textContent = number(frame.waterTotal) + ' L';
    $('stress-total').textContent = number(frame.stressHoursTotal) + ' zone·h';
    $('step').disabled = state.index >= trace().length - 1;
    const threshold = config.stressThreshold == null ? 0.3 : config.stressThreshold;
    for (let zone = 0; zone < 4; zone++) {
      const dry = trueStart[zone] < threshold;
      $('zone-' + zone).classList.toggle('stressed', dry);
      $('zone-' + zone).classList.toggle('watering', frame.actions[zone] > 0);
      $('soil-status-' + zone).textContent = dry ? 'Soil stress' : 'Adequate soil';
      $('reading-' + zone).textContent = percent(frame.readings[zone]);
      $('reading-' + zone).classList.toggle('reading-missing', frame.readings[zone] == null);
      $('estimate-' + zone).textContent = percent(frame.estimates[zone]);
      $('actual-' + zone).textContent = percent(trueStart[zone]);
      $('dose-' + zone).textContent = '+' + number(frame.actions[zone]) + ' L';
      $('end-moisture-' + zone).textContent = 'End: ' + percent(frame.actual[zone]);
      $('fault-' + zone).textContent = state.controller === 'bayes' ? 'Doubt ' + percent(frame.faultProb[zone]) : '';
      $('zone-' + zone).setAttribute('aria-label', 'Zone ' + (zone + 1) + '. Sensor ' + percent(frame.readings[zone]) + ', estimate ' + percent(frame.estimates[zone]) + ', true start moisture ' + percent(trueStart[zone]) + '. ' + number(frame.actions[zone]) + ' litres delivered, true end moisture ' + percent(frame.actual[zone]) + '. True values are available only to the viewer.');
    }
    renderHistory();
    if (!state.playing) $('simulation-state').textContent = state.index === trace().length - 1 ? 'Complete' : 'Paused';
  }
  function renderHistory() {
    const frames = trace().slice(0, state.index + 1);
    const x = i => 18 + (i / Math.max(1, trace().length - 1)) * 216;
    const y = value => 54 - Math.max(0, Math.min(1, value)) * 44;
    const path = key => frames.map((frame, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(key === 'true' ? (frame.actualBefore || frame.actual)[1] : frame.estimates[1]).toFixed(1)).join(' ');
    const threshold = state.result.config.stressThreshold == null ? 0.3 : state.result.config.stressThreshold;
    const cursor = x(state.index);
    $('trace-chart').innerHTML = '<path d="M18 10H234M18 54H234" stroke="#dce1d2" stroke-width=".7" fill="none"/><path d="M18 ' + y(threshold).toFixed(1) + 'H234" stroke="#c7ad88" stroke-width=".7" stroke-dasharray="3 3"/><text x="0" y="13" font-size="7" fill="#86917e">100</text><text x="7" y="56" font-size="7" fill="#86917e">0</text><text x="18" y="68" font-size="7" fill="#86917e">Day 1</text><text x="211" y="68" font-size="7" fill="#86917e">30</text><path d="' + path('true') + '" stroke="#76974c" stroke-width="1.7" fill="none"/><path d="' + path('estimate') + '" stroke="#4ba6b8" stroke-width="1.4" stroke-dasharray="4 2" fill="none"/><path d="M' + cursor.toFixed(1) + ' 8V56" stroke="#243e2d" stroke-width=".7" opacity=".35"/><circle cx="' + cursor.toFixed(1) + '" cy="' + y((frames[frames.length - 1].actualBefore || frames[frames.length - 1].actual)[1]).toFixed(1) + '" r="2.2" fill="#76974c"/>';
  }
  function renderResults() {
    const metrics = state.result.metrics;
    const maxWater = Math.max(1, ...Object.values(metrics).map(metric => metric.waterLitres));
    const maxStress = Math.max(1, ...Object.values(metrics).map(metric => metric.stressZoneHours));
    $('comparison-scenario').textContent = labels[state.scenario];
    $('comparison-seed').textContent = 'Seed ' + state.seed;
    $('results-body').innerHTML = ['fixed', 'sensor', 'bayes'].map(id => {
      const metric = metrics[id];
      return '<tr class="' + (id === 'bayes' ? 'bayes-row' : '') + '"><td><span class="controller-name">' + controllers[id] + '</span><span class="controller-detail">' + controllerDetails[id] + '</span></td><td><div class="bar-number">' + number(metric.waterLitres) + '</div><div class="result-track" aria-hidden="true"><div class="result-bar" style="--width:' + (metric.waterLitres / maxWater * 100).toFixed(1) + '%"></div></div></td><td><div class="bar-number">' + number(metric.stressZoneHours) + '</div><div class="result-track" aria-hidden="true"><div class="result-bar stress-bar" style="--width:' + (metric.stressZoneHours / maxStress * 100).toFixed(1) + '%"></div></div></td><td>' + number(metric.violations) + '</td></tr>';
    }).join('');
    const stressDifference = metrics.bayes.stressZoneHours - metrics.sensor.stressZoneHours;
    const waterDifference = metrics.bayes.waterLitres - metrics.sensor.waterLitres;
    let finding = 'Compared with trusting the sensor, the Bayesian agent ';
    finding += Math.abs(stressDifference) < .01 ? 'has the same simulated stress' : 'has ' + number(Math.abs(stressDifference)) + ' ' + (stressDifference < 0 ? 'fewer' : 'more') + ' zone-hours of stress';
    finding += Math.abs(waterDifference) < .01 ? ' and uses the same water volume.' : ' and uses ' + number(Math.abs(waterDifference)) + ' L ' + (waterDifference < 0 ? 'less' : 'more') + ' water.';
    $('result-interpretation').textContent = finding;
    const config = state.result.config;
    $('assumptions-list').innerHTML = '<dt>Episode</dt><dd>4 zones · 30 days · ' + number(state.result.stepHours || config.stepHours || 6) + '-hour decisions</dd><dt>Tank / pump</dt><dd>' + number(config.tankCapacity) + ' L / ' + number(config.pumpCapacity) + ' L per interval</dd><dt>Dose choices</dt><dd>0, ' + number(config.doseLitres) + ' or ' + number(config.doseLitres * 2) + ' L per zone</dd><dt>Stress threshold</dt><dd>' + percent(config.stressThreshold) + ' relative soil moisture</dd><dt>Supply</dt><dd>Scenario-dependent refill; illustrative daily allowance</dd>';
  }
  function loadSimulation() {
    pause();
    state.scenario = $('scenario').value;
    const seed = Number($('seed').value);
    state.seed = Number.isInteger(seed) && seed >= 1 && seed <= 99999 ? seed : 7;
    $('seed').value = state.seed;
    state.controller = $('controller').value;
    state.index = 0;
    try {
      if (!window.IrrigationSim || typeof window.IrrigationSim.simulate !== 'function') throw new Error('Keep src/sim-core.js available to this presentation (or use demo/Saudi_Irrigation_Live.html) so the offline simulation can load.');
      state.result = window.IrrigationSim.simulate({ scenario: state.scenario, seed: state.seed, days: 30, config: {} });
      if (!state.result.traces || !trace().length) throw new Error('The simulation did not return a trace.');
      $('simulation-error').hidden = true;
      $('play').disabled = false; $('step').disabled = false;
      $('timeline').max = trace().length - 1;
      $('jump-fault').disabled = state.scenario === 'normal';
      $('jump-fault').textContent = state.scenario === 'shortage' ? 'Jump to shortage →' : 'Jump to challenge →';
      renderFrame(); renderResults();
      announce(labels[state.scenario] + ' simulation ready. Seed ' + state.seed + '.');
    } catch (error) {
      state.result = null;
      $('simulation-error').textContent = 'The live simulation is unavailable. ' + error.message;
      $('simulation-error').hidden = false;
      $('play').disabled = true; $('step').disabled = true;
      $('result-interpretation').textContent = 'Results are unavailable until the simulation loads. Keep the presentation files together.';
      console.error(error);
    }
  }
  $('scenario').addEventListener('change', loadSimulation);
  $('seed').addEventListener('change', loadSimulation);
  $('controller').addEventListener('change', () => { pause(); state.controller = $('controller').value; renderFrame(); announce(controllers[state.controller] + ' selected.'); });
  $('speed').addEventListener('change', () => { state.speed = Number($('speed').value); if (state.playing) tick(); });
  $('play').addEventListener('click', togglePlay);
  $('step').addEventListener('click', () => { if (state.result) { jumpTo(state.index + 1); announce('Day ' + currentFrame().day + ', ' + currentFrame().hour + ':00. ' + currentFrame().explanation); } });
  $('reset').addEventListener('click', () => { if (state.result) { jumpTo(0); announce('Simulation reset to the first interval.'); } });
  $('timeline').addEventListener('input', () => { if (state.result) jumpTo(Number($('timeline').value)); });
  $('jump-fault').addEventListener('click', () => {
    if (!state.result) return;
    const frames = trace();
    let index = frames.findIndex(frame => (frame.faultActive || []).some(Boolean) || frame.readings.some(value => value == null));
    if (state.scenario === 'shortage') index = frames.findIndex(frame => frame.day >= state.result.config.shortageStartDay);
    if (index < 0) index = Math.min(frames.length - 1, 20);
    jumpTo(index);
    toast('Challenge interval selected. Press Play to watch the decisions unfold.');
  });
  $('download-data').addEventListener('click', () => {
    if (!state.result) return;
    const data = { title: 'Saudi Smart Irrigation — synthetic experiment', notes: 'True moisture and injected fault labels are evaluator-only. All numerical inputs are simulation assumptions.', ...state.result };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'irrigation-' + state.scenario + '-seed-' + state.seed + '.json'; document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Downloaded the inputs, controller traces and measured results.');
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  createZones();
  loadSimulation();
  const initial = Number(location.hash.slice(1));
  showSlide(Number.isInteger(initial) && initial >= 1 && initial <= slides.length ? initial - 1 : 0, false);
  /* Read-only hooks support reproducible interface verification without altering the model. */
  window.IrrigationPresentation = Object.freeze({ getState: () => ({ slide: state.slide, scenario: state.scenario, controller: state.controller, seed: state.seed, interval: state.index, playing: state.playing, frames: trace().length }), showSlide });
})();
