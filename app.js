/* ==========================================================================
   Ripple Tank — app.js
   Rendering, pointer tools, scenes, detector chart and controls.
   (Physics lives in sim.js; window.Ripple provides RippleTank + paintFrame.)
   ========================================================================== */
(function () {
  'use strict';

  var R = window.Ripple;
  if (!R) { console.error('sim.js did not load'); return; }
  var W = R.W, H = R.H;
  var $ = function (id) { return document.getElementById(id); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var fmt = function (n, d) { return Number(n).toFixed(d === undefined ? 1 : d); };

  var sim = new R.RippleTank();

  var SCENES = [
    { id: 'double', title: 'Double slit', tag: 'Two gaps, one wave',
      desc: 'A flat wave meets two narrow gaps. Each gap becomes a new source; the two sets of ripples add into bright and dark fringes.',
      explain: 'A smooth wavefront arrives from the left and meets a wall with two narrow gaps. Each gap acts as a new source of circular ripples. Where the two ripple sets arrive in step, crest rides on crest (bright); where they arrive out of step, crest meets trough and cancels (the dark bands fanning out to the right). The detector column on the far right plots the average wave energy down the tank: that is the row of bright fringes in the strip chart.' },
    { id: 'single', title: 'Single slit', tag: 'One gap spreads',
      desc: 'One narrow gap turns a flat wave into a broad fan — diffraction. The stripes are mostly gone.',
      explain: 'With only one gap open, the wave still spreads out in a wide fan — diffraction. The detector sees one broad hump with shallow ripples rather than the double-slit pattern: contrast drops from about 0.94 to about 0.34 in the headless check. Narrow the gap by drawing walls and the fan spreads even wider.' },
    { id: 'two', title: 'Two sources', tag: 'Point against point',
      desc: 'Two tiny wavemakers, rising and falling together, paint the classic interference lobes.',
      explain: 'Two small wavemakers sit side by side and oscillate in phase. Along rays where the path difference from the two sources is a whole number of wavelengths, waves reinforce; along half-wavelength rays they cancel. The lobes radiate like petals, and the detector shows about five bright bands.' },
    { id: 'lens', title: 'Lens', tag: 'Slower water bends waves',
      desc: 'An oval of “slower water” refracts the flat wave and brings it to a bright focus.',
      explain: 'The outlined oval is not a wall — inside it the wave speed is 0.56 of the water outside. Wavefronts slow down and bend at the curved boundary, just as light does in glass. Beyond the lens, ripples converge on a single bright point (the focus), then spread again. The headless check found the energy at the focus to be about 59 times the off-axis level.' },
    { id: 'prism', title: 'Ripple prism', tag: 'A triangle of slow water',
      desc: 'A triangular medium bends a wave at its slanted face and makes a bright rim.',
      explain: 'A triangular region of slower water turns out to behave like a prism: the flat wave bends at the slanted face, and strong crests pile up along the triangle’s edges (fast oscillations below the resolution of the smoothed picture). Try drawing your own shapes with “Draw wall” or “Erase” and switching back to “Drop”.' },
    { id: 'open', title: 'Open water', tag: 'Just you and the tank',
      desc: 'No wavemaker, no walls: tap the water to drop pebbles (drag to scatter a trail) and watch rings cross.',
      explain: 'There is no wavemaker here — click or drag on the water to drop one or a trail of ripples. Rings from different drops pass straight through one another and add up where they meet. Use “Draw wall” to build a breakwater, or “Erase” to clear one away.' }
  ];
  var sceneMap = {};
  SCENES.forEach(function (s) { sceneMap[s.id] = s; });

  /* ---------------- DOM refs ---------------- */
  var canvas = $('tank'), ctx = canvas.getContext('2d');
  var detCanvas = $('detector'), dctx = detCanvas.getContext('2d');
  var off = document.createElement('canvas'); off.width = W; off.height = H;
  var octx = off.getContext('2d');
  var img = octx.createImageData(W, H);
  var buf32 = new Uint32Array(img.data.buffer);

  /* ---------------- state ---------------- */
  var state = {
    scene: 'double', tool: 'drop', playing: true,
    dpr: 1, cw: 0, ch: 0, dcw: 0, dch: 0,
    emaMax: 0.05, gain: 4, chartMax: 0.004,
    acc: 0, last: performance.now(), frames: 0, t0: performance.now()
  };
  var STEPS_PER_SEC = 140;

  /* ---------------- canvas sizing ---------------- */
  function sizeCanvas(cv, c) {
    var rect = cv.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
    if (w === cv.width && h === cv.height) return false;
    cv.width = w; cv.height = h;
    c._dpr = dpr;
    return true;
  }
  function resizeAll() {
    var a = sizeCanvas(canvas, ctx);
    var b = sizeCanvas(detCanvas, dctx);
    if (a || b) { state.cw = canvas.width; state.ch = canvas.height; state.dcw = detCanvas.width; state.dch = detCanvas.height; }
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(function () { state.cw = 0; resizeAll(); draw(); }).observe($('tank-row'));
  } else {
    window.addEventListener('resize', function () { state.cw = 0; resizeAll(); draw(); });
  }

  /* ---------------- rendering ---------------- */
  function drawTank() {
    if (!state.cw) { resizeAll(); if (!state.cw) return; }
    R.paintFrame(sim, buf32, state.gain);
    octx.putImageData(img, 0, 0);
    var cw = state.cw, ch = state.ch, dpr = ctx._dpr || 1;
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(off, 0, 0, cw, ch);
    // detector column marker
    var dx = (sim.detX + 0.5) / W * cw;
    ctx.save();
    ctx.strokeStyle = 'rgba(230,238,244,0.38)';
    ctx.lineWidth = Math.max(1, dpr);
    ctx.setLineDash([5 * dpr, 5 * dpr]);
    ctx.beginPath(); ctx.moveTo(dx, 0); ctx.lineTo(dx, ch); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(230,238,244,0.62)';
    ctx.font = (10.5 * dpr) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('detector', dx - 6 * dpr, ch - 7 * dpr);
    ctx.restore();
  }

  function drawDetector() {
    if (!state.dcw) { resizeAll(); if (!state.dcw) return; }
    var cw = state.dcw, ch = state.dch, dpr = dctx._dpr || 1;
    dctx.clearRect(0, 0, cw, ch);
    dctx.fillStyle = '#06121c';
    dctx.fillRect(0, 0, cw, ch);
    var padX = 10 * dpr, padY = 12 * dpr;
    // baseline
    dctx.strokeStyle = 'rgba(230,238,244,0.14)';
    dctx.lineWidth = 1;
    dctx.beginPath(); dctx.moveTo(padX, padY * 0.5); dctx.lineTo(padX, ch - padY * 0.5); dctx.stroke();
    // running maximum for the chart scale
    var det = sim.det, maxRms = 0, y, rms;
    for (y = 0; y < H; y++) { rms = Math.sqrt(det[y] > 0 ? det[y] : 0); if (rms > maxRms) maxRms = rms; }
    state.chartMax = Math.max(maxRms, state.chartMax * 0.993, 0.0015);
    var scale = state.chartMax;
    var ys = function (yy) { return padY + (yy / (H - 1)) * (ch - 2 * padY); };
    var xs = function (v) { return padX + clamp(v / scale, 0, 1) * (cw - padX - 6 * dpr); };
    // filled area
    dctx.beginPath();
    dctx.moveTo(padX, ys(0));
    for (y = 0; y < H; y++) { rms = Math.sqrt(det[y] > 0 ? det[y] : 0); dctx.lineTo(xs(rms), ys(y)); }
    dctx.lineTo(padX, ys(H - 1));
    dctx.closePath();
    var grad = dctx.createLinearGradient(padX, 0, cw, 0);
    grad.addColorStop(0, 'rgba(87,201,234,0.05)');
    grad.addColorStop(1, 'rgba(255,190,104,0.34)');
    dctx.fillStyle = grad; dctx.fill();
    // curve
    dctx.beginPath();
    for (y = 0; y < H; y++) { rms = Math.sqrt(det[y] > 0 ? det[y] : 0); var X = xs(rms), Y = ys(y); if (y === 0) dctx.moveTo(X, Y); else dctx.lineTo(X, Y); }
    dctx.strokeStyle = '#ffcf8a';
    dctx.lineWidth = 1.6 * dpr;
    dctx.lineJoin = 'round';
    dctx.stroke();
    // tiny captions
    dctx.fillStyle = 'rgba(230,238,244,0.55)';
    dctx.font = (9.5 * dpr) + 'px "Segoe UI", system-ui, sans-serif';
    dctx.textAlign = 'left'; dctx.textBaseline = 'top';
    dctx.fillText('DETECTOR', padX, 3 * dpr);
    dctx.textAlign = 'right'; dctx.textBaseline = 'bottom';
    dctx.fillText('RMS amplitude →', cw - 6 * dpr, ch - 4 * dpr);
  }

  function draw() { drawTank(); drawDetector(); }

  /* ---------------- auto gain ---------------- */
  function updateGain() {
    var u = sim.u, mx = 0;
    for (var i = 0; i < u.length; i += 3) { var a = u[i] < 0 ? -u[i] : u[i]; if (a > mx) mx = a; }
    if (mx > state.emaMax) state.emaMax += (mx - state.emaMax) * 0.45;
    else state.emaMax += (mx - state.emaMax) * 0.035;
    if (state.emaMax < 0.004) state.emaMax = 0.004;
    state.gain = clamp(0.78 / state.emaMax, 2.4, 28);
  }

  /* ---------------- controls: scenes, tools, play ---------------- */
  function syncFreqSlider() {
    var fmin = 0.30, fmax = 0.85, om = sim.omega;
    var v = clamp(100 * Math.log(om / fmin) / Math.log(fmax / fmin), 0, 100);
    $('freq').value = Math.round(v);
    $('freq-out').textContent = 'λ ≈ ' + fmt(2 * Math.PI / om, 1) + ' cells';
  }
  function applyScene(id) {
    if (!sceneMap[id]) id = 'double';
    state.scene = id;
    var info = sim.applyPreset(id);
    syncFreqSlider();
    Array.prototype.forEach.call(document.querySelectorAll('#scenes button'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.scene === id ? 'true' : 'false');
    });
    $('scene-badge').textContent = info.label;
    $('scene-tag').textContent = sceneMap[id].tag;
    $('explain').textContent = sceneMap[id].explain;
    state.emaMax = 0.05; state.gain = 4; state.chartMax = 0.004; state.acc = 0;
    updateGain();
    draw();
  }
  function buildScenes() {
    $('scenes').innerHTML = SCENES.map(function (s) {
      return '<button type="button" data-scene="' + s.id + '" aria-pressed="false">' +
        '<span class="sc-title">' + s.title + '</span><span class="sc-desc">' + s.desc + '</span></button>';
    }).join('');
    $('scenes').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-scene]'); if (b) applyScene(b.dataset.scene);
    });
  }
  function setTool(tool) {
    state.tool = tool;
    Array.prototype.forEach.call(document.querySelectorAll('#tools button'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.tool === tool ? 'true' : 'false');
    });
    canvas.style.cursor = tool === 'drop' ? 'crosshair' : (tool === 'wall' ? 'cell' : 'copy');
  }
  function setPlaying(on) {
    state.playing = on;
    var b = $('play');
    b.textContent = on ? 'Pause' : 'Play';
    b.setAttribute('aria-label', on ? 'Pause simulation' : 'Play simulation');
    if (on) { state.last = performance.now(); state.acc = 0; }
  }

  /* ---------------- pointer tools ---------------- */
  var drag = null;
  function gridPos(e) {
    var rect = canvas.getBoundingClientRect();
    var gx = Math.floor((e.clientX - rect.left) / rect.width * W);
    var gy = Math.floor((e.clientY - rect.top) / rect.height * H);
    return { x: clamp(gx, 1, W - 2), y: clamp(gy, 1, H - 2) };
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    var p = gridPos(e);
    drag = { id: e.pointerId, x: p.x, y: p.y };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (state.tool === 'drop') sim.tap(p.x, p.y, 1.05, 3.1);
    else sim.setWallLine(p.x, p.y, p.x, p.y, state.tool === 'wall', 1);
    draw();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var p = gridPos(e);
    if (p.x === drag.x && p.y === drag.y) return;
    if (state.tool === 'drop') {
      var moved = Math.hypot(p.x - drag.x, p.y - drag.y);
      if (moved >= 2.5) { sim.tap(p.x, p.y, 0.45, 2.4); drag.x = p.x; drag.y = p.y; }
    } else {
      sim.setWallLine(drag.x, drag.y, p.x, p.y, state.tool === 'wall', 1);
      drag.x = p.x; drag.y = p.y;
    }
    draw();
  });
  function endDrag(e) { if (drag && (e === undefined || e.pointerId === drag.id)) drag = null; }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', function () { /* keep capture; drag continues */ });

  /* ---------------- wiring ---------------- */
  function wire() {
    buildScenes();
    $('tools').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tool]'); if (b) setTool(b.dataset.tool);
    });
    $('play').addEventListener('click', function () { setPlaying(!state.playing); });
    $('reset').addEventListener('click', function () {
      sim.reset(); state.emaMax = 0.05; state.gain = 4; state.chartMax = 0.004; state.acc = 0;
      updateGain(); draw();
    });
    $('snap').addEventListener('click', function () {
      draw();
      canvas.toBlob(function (blob) {
        if (!blob) return;
        var a = document.createElement('a');
        var url = URL.createObjectURL(blob);
        a.href = url; a.download = 'ripple-tank-' + state.scene + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      }, 'image/png');
    });
    $('freq').addEventListener('input', function () {
      var v = parseFloat(this.value) / 100, fmin = 0.30, fmax = 0.85;
      sim.omega = fmin * Math.pow(fmax / fmin, v);
      $('freq-out').textContent = 'λ ≈ ' + fmt(2 * Math.PI / sim.omega, 1) + ' cells';
    });
    window.addEventListener('keydown', function (e) {
      if (e.code !== 'Space' && e.key !== ' ') return;
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault(); setPlaying(!state.playing);
    });
  }

  /* ---------------- main loop ---------------- */
  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min(0.08, (now - state.last) / 1000); state.last = now;
    if (state.playing) {
      state.acc += dt * STEPS_PER_SEC;
      var n = Math.floor(state.acc);
      if (n > 0) { n = Math.min(n, 8); state.acc -= n; sim.step(n); }
    }
    if ((state.frames++ & 1) === 0) updateGain();
    if (state.playing || state.frames < 3) draw();
    if (state.frames % 12 === 0) {
      $('status').textContent = 't = ' + fmt(sim.t / STEPS_PER_SEC, 1) + ' s (sim) · ' + W + ' × ' + H + ' grid · gain ×' + fmt(state.gain, 1);
    }
  }

  function boot() {
    wire();
    resizeAll();
    applyScene('double');
    setTool('drop');
    setPlaying(true);
    requestAnimationFrame(tick);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
