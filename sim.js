/* ==========================================================================
   Ripple Tank — sim.js
   A small 2-D wave simulator (finite-difference time-domain) shared by the
   browser toy and the Node.js checks. No dependencies.

   Equation:   u_tt + 2*gamma*u_t = div(c^2 grad u)      (variable speed c)
   Grid:       dx = 1, c = 1 in open water, dt folded in (C = c*dt/dx = 0.5)
   Walls:      c = 0 and u = 0 (rigid, reflecting)
   Medium:     c = speed ratio (a "glass" of slower water bends waves)
   Edges:      Dirichlet u = 0 plus a sponge layer (gamma rises near borders)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ripple = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var W = 240, H = 144;
  var C2 = 0.25;            // (c*dt/dx)^2 in open water  (c=1, dt=0.5, dx=1)

  /* ---- colour palette (deep water, amber crests, cyan troughs) ---- */
  function mix(a, b, t) { return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)]; }
  function pack(rgb) { return ((255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0]) >>> 0; }
  var BG = [5, 13, 21], MID_POS = [32, 52, 62], CREST = [255, 190, 104];
  var MID_NEG = [16, 60, 86], TROUGH = [78, 198, 238];
  var WALL = [228, 217, 196];
  var LUT_N = new Uint32Array(257), LUT_P = new Uint32Array(257), WALL32 = pack(WALL);
  (function () {
    for (var i = 0; i <= 256; i++) {
      var t = i / 256;
      var cp = t < 0.45 ? mix(BG, MID_POS, t / 0.45) : mix(MID_POS, CREST, (t - 0.45) / 0.55);
      var cn = t < 0.45 ? mix(BG, MID_NEG, t / 0.45) : mix(MID_NEG, TROUGH, (t - 0.45) / 0.55);
      LUT_P[i] = pack(cp); LUT_N[i] = pack(cn);
    }
  })();

  var MEDIUM_EDGE = [139, 184, 204];
  /** Paint the current wave field into a grid-resolution ABGR Uint32Array. */
  function paintFrame(tank, out32, gain) {
    gain = gain || 1.7;
    var u = tank.u, wall = tank.wall, edge = tank.edge, n = u.length;
    for (var i = 0; i < n; i++) {
      if (wall[i]) { out32[i] = WALL32; continue; }
      var v = u[i] * gain;
      if (v > 1) v = 1; else if (v < -1) v = -1;
      var a = v < 0 ? -v : v;
      a = Math.pow(a, 0.62);
      var idx = (a * 256 + 0.5) | 0;
      var c = v >= 0 ? LUT_P[idx] : LUT_N[idx];
      if (edge[i]) {
        // faint blue outline where a slower medium (lens, prism) begins
        var r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
        r = (r + (MEDIUM_EDGE[0] - r) * 0.55) | 0;
        g = (g + (MEDIUM_EDGE[1] - g) * 0.55) | 0;
        b = (b + (MEDIUM_EDGE[2] - b) * 0.55) | 0;
        c = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
      }
      out32[i] = c;
    }
  }

  function RippleTank() {
    var n = W * H;
    this.W = W; this.H = H;
    this.u = new Float32Array(n);
    this.uOld = new Float32Array(n);
    this.uNext = new Float32Array(n);
    this.k2 = new Float32Array(n);
    this.speed = new Float32Array(n);
    this.gamma = new Float32Array(n);
    this.wall = new Uint8Array(n);
    this.edge = new Uint8Array(n);           // outline of slower-medium regions (drawn, not physics)
    this.det = new Float32Array(H);          // running mean of u^2 along the detector column
    this.detX = W - 24;
    this.detAlpha = 0.004;
    this.t = 0;
    this.omega = 0.52;
    this.sourceAmp = 0.05;
    this.sources = [];
    this._initGamma();
    this.reset();
  }

  RippleTank.prototype._initGamma = function () {
    var W = this.W, H = this.H, g = this.gamma, edge = 22;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var dx = Math.min(x, W - 1 - x), dy = Math.min(y, H - 1 - y);
      var d = Math.min(dx, dy);
      var e = d >= edge ? 0 : (edge - d) / edge;
      g[y * W + x] = 0.00035 + 0.05 * e * e;   // base damping + sponge at the rim
    }
  };

  /** Wipe walls, media, sources and the wave field. */
  RippleTank.prototype.clearAll = function () {
    this.wall.fill(0);
    this.edge.fill(0);
    this.speed.fill(1);
    for (var i = 0; i < this.k2.length; i++) this.k2[i] = C2;
    this.sources = [];
    this.reset();
  };

  /** Recompute the drawn outline of slow-medium regions (cells whose speed < 1). */
  RippleTank.prototype._markEdges = function () {
    var W = this.W, H = this.H, sp = this.speed, e = this.edge, w = this.wall;
    e.fill(0);
    for (var y = 1; y < H - 1; y++) for (var x = 1; x < W - 1; x++) {
      var i = y * W + x;
      if (w[i] || sp[i] >= 0.999) continue;
      if (sp[i + 1] >= 0.999 || sp[i - 1] >= 0.999 || sp[i + W] >= 0.999 || sp[i - W] >= 0.999) e[i] = 1;
    }
  };

  /** Reset the wave field and the detector, keeping walls / sources. */
  RippleTank.prototype.reset = function () {
    this.u.fill(0); this.uOld.fill(0); this.uNext.fill(0); this.det.fill(0);
    this.t = 0;
  };

  RippleTank.prototype.setWall = function (x, y, on) {
    if (x < 1 || y < 1 || x >= this.W - 1 || y >= this.H - 1) return;
    var i = y * this.W + x;
    this.wall[i] = on ? 1 : 0;
    this.edge[i] = 0;
    this.speed[i] = 1;
    this.k2[i] = on ? 0 : C2;
    this.u[i] = 0; this.uOld[i] = 0;
  };

  /** Fill an axis-aligned ellipse with a medium of relative wave speed `sp` (1 = water). */
  RippleTank.prototype.paintMedium = function (cx, cy, rx, ry, sp) {
    var W = this.W, H = this.H;
    for (var y = Math.max(1, Math.floor(cy - ry)); y <= Math.min(H - 2, Math.ceil(cy + ry)); y++) {
      for (var x = Math.max(1, Math.floor(cx - rx)); x <= Math.min(W - 2, Math.ceil(cx + rx)); x++) {
        var dx = (x - cx) / rx, dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) {
          var i = y * W + x;
          this.wall[i] = 0; this.edge[i] = 0; this.speed[i] = sp; this.k2[i] = C2 * sp * sp;
        }
      }
    }
    this._markEdges();
  };

  /** Add a drop (Gaussian displacement) to the surface — zero initial velocity. */
  RippleTank.prototype.tap = function (cx, cy, amp, sigma) {
    sigma = sigma || 3.2;
    var W = this.W, H = this.H, u = this.u, uo = this.uOld;
    var r = Math.ceil(sigma * 3);
    for (var y = Math.max(1, Math.floor(cy - r)); y <= Math.min(H - 2, Math.ceil(cy + r)); y++) {
      for (var x = Math.max(1, Math.floor(cx - r)); x <= Math.min(W - 2, Math.ceil(cx + r)); x++) {
        var d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        var v = amp * Math.exp(-d2 / (2 * sigma * sigma));
        if (v > 0.0005 || v < -0.0005) { var i = y * W + x; u[i] += v; uo[i] += v; }
      }
    }
  };

  /** Add a straight wall segment (used while dragging). */
  RippleTank.prototype.setWallLine = function (x0, y0, x1, y1, on, radius) {
    radius = radius || 1;
    var steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (var s = 0; s <= steps; s++) {
      var cx = Math.round(x0 + (x1 - x0) * s / steps), cy = Math.round(y0 + (y1 - y0) * s / steps);
      for (var dy = -radius; dy <= radius; dy++) for (var dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= radius * radius + 1) this.setWall(cx + dx, cy + dy, on);
      }
    }
  };

  /* ---------------- presets ---------------- */
  var PRESETS = {
    open:   { label: 'Open water',    omega: 0.52 },
    double: { label: 'Double slit',   omega: 0.52 },
    single: { label: 'Single slit',   omega: 0.52 },
    two:    { label: 'Two sources',   omega: 0.60 },
    lens:   { label: 'Lens',          omega: 0.46 },
    prism:  { label: 'Ripple prism',  omega: 0.50 }
  };

  /** Build one of the built-in tanks. Returns {label, omega}. */
  RippleTank.prototype.applyPreset = function (name) {
    var W = this.W, H = this.H, yc = Math.floor(H / 2);
    this.clearAll();
    var p = PRESETS[name] || PRESETS.open;
    var y, x;
    if (name === 'double' || name === 'single') {
      this.sources.push({ type: 'line', x: 14, y0: 20, y1: H - 20, phase: 0 });
      var wx = 104;
      var gaps = name === 'double' ? [[yc - 21, yc - 15], [yc + 15, yc + 21]] : [[yc - 4, yc + 4]];
      for (y = 6; y <= H - 7; y++) {
        var inGap = false;
        for (var g = 0; g < gaps.length; g++) if (y >= gaps[g][0] && y <= gaps[g][1]) inGap = true;
        if (!inGap) for (x = wx - 1; x <= wx + 1; x++) this.setWall(x, y, true);
      }
    } else if (name === 'two') {
      this.sources.push({ type: 'point', x: 70, y: yc - 22, phase: 0 });
      this.sources.push({ type: 'point', x: 70, y: yc + 22, phase: 0 });
    } else if (name === 'lens') {
      this.sources.push({ type: 'line', x: 14, y0: 26, y1: H - 26, phase: 0 });
      this.paintMedium(118, yc, 22, 60, 0.56);
    } else if (name === 'prism') {
      // a triangular region of slower water (right angle at left) — waves bend twice
      this.sources.push({ type: 'line', x: 14, y0: 30, y1: H - 30, phase: 0 });
      var ax = 128, ay = yc, len = 58;
      for (y = ay - len; y <= ay + len; y++) for (x = ax; x <= ax + len; x++) {
        if (Math.abs(y - ay) <= (x - ax)) {
          var i = y * W + x;
          this.wall[i] = 0; this.speed[i] = 0.58; this.k2[i] = C2 * 0.58 * 0.58;
        }
      }
      this._markEdges();
    }
    this.omega = p.omega;
    return { label: p.label, omega: p.omega };
  };

  /** Advance the simulation by `steps` time steps. */
  RippleTank.prototype.step = function (steps) {
    steps = steps || 1;
    var W = this.W, H = this.H;
    for (var s = 0; s < steps; s++) {
      var u = this.u, uo = this.uOld, un = this.uNext, k2 = this.k2, gamma = this.gamma, wall = this.wall;
      var x, y, i, row, c, kR, kL, kD, kU;
      for (y = 1; y < H - 1; y++) {
        row = y * W;
        for (x = 1; x < W - 1; x++) {
          i = row + x;
          if (wall[i]) { un[i] = 0; continue; }
          c = u[i];
          kR = (k2[i] + k2[i + 1]) * 0.5;
          kL = (k2[i] + k2[i - 1]) * 0.5;
          kD = (k2[i] + k2[i + W]) * 0.5;
          kU = (k2[i] + k2[i - W]) * 0.5;
          var lap = kR * (u[i + 1] - c) + kL * (u[i - 1] - c) + kD * (u[i + W] - c) + kU * (u[i - W] - c);
          un[i] = (2 * c - (1 - gamma[i]) * uo[i] + lap) / (1 + gamma[i]);
        }
      }
      // hard edges
      for (x = 0; x < W; x++) { un[x] = 0; un[(H - 1) * W + x] = 0; }
      for (y = 0; y < H; y++) { un[y * W] = 0; un[y * W + W - 1] = 0; }
      // sources (evaluated at the new time)
      this.t++;
      var ph = this.omega * this.t;
      for (var q = 0; q < this.sources.length; q++) {
        var src = this.sources[q];
        if (src.type === 'point') {
          var a = this.sourceAmp * Math.sin(ph + (src.phase || 0));
          un[src.y * W + src.x] += a;
        } else {
          var s0 = this.sourceAmp * Math.sin(ph + (src.phase || 0));
          var span = src.y1 - src.y0;
          for (y = src.y0; y <= src.y1; y++) {
            var taper = Math.sin(Math.PI * (y - src.y0) / span);
            un[y * W + src.x] += s0 * taper * taper;
          }
        }
      }
      // rotate buffers
      this.uOld = u; this.u = un; this.uNext = uo;
      // detector: running mean of u^2 down the detector column
      if ((this.t & 1) === 0) {
        var dx = this.detX, det = this.det, U = this.u, a2 = this.detAlpha * 2;
        for (y = 0; y < H; y++) { var v = U[y * W + dx]; det[y] += (v * v - det[y]) * a2; }
      }
    }
  };

  return { RippleTank: RippleTank, paintFrame: paintFrame, PRESETS: PRESETS, W: W, H: H, PALETTE: { BG: BG, CREST: CREST, TROUGH: TROUGH, WALL: WALL } };
});
