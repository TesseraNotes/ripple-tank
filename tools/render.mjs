// tools/render.mjs — run the Ripple Tank presets headlessly, verify basic physics, render PNG previews.
// usage: node tools/render.mjs [--steps 2600]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Raster } from '../../turmite-bestiary/tools/png.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const Ripple = require('../sim.js');
const W = Ripple.W, H = Ripple.H;

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const steps = parseInt(arg('steps', '2600'), 10);
const outDir = path.join(root, 'previews');
fs.mkdirSync(outDir, { recursive: true });

function rmsProfile(tank) {
  const r = new Float64Array(H);
  for (let y = 0; y < H; y++) r[y] = Math.sqrt(Math.max(0, tank.det[y]));
  return r;
}
function peaks(profile, lo = 14, hi = H - 14) {
  let mx = 0; for (let y = lo; y <= hi; y++) mx = Math.max(mx, profile[y]);
  let mn = Infinity; for (let y = lo; y <= hi; y++) mn = Math.min(mn, profile[y]);
  const out = [];
  for (let y = lo + 1; y < hi; y++) {
    if (profile[y] >= profile[y - 1] && profile[y] > profile[y + 1] && profile[y] > 0.32 * mx) {
      // keep the highest point in a +-6 window
      let best = y; for (let k = -6; k <= 6; k++) if (profile[y + k] > profile[best]) best = y + k;
      if (best === y && !out.some((p) => Math.abs(p.y - y) <= 6)) out.push({ y, v: +profile[y].toFixed(4) });
    }
  }
  return { peaks: out, max: +mx.toFixed(4), min: +mn.toFixed(4), contrast: +((mx - mn) / (mx + mn)).toFixed(3) };
}
function render(tank, file, gain = 1.7, scale = 3) {
  const buf = new Uint32Array(W * H);
  Ripple.paintFrame(tank, buf, gain);
  const raster = new Raster(W * scale, H * scale, [5, 13, 21, 255]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = buf[y * W + x];
    const col = [v & 255, (v >> 8) & 255, (v >> 16) & 255, 255];
    for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
      const i = ((y * scale + sy) * raster.w + x * scale + sx) * 4;
      raster.data[i] = col[0]; raster.data[i + 1] = col[1]; raster.data[i + 2] = col[2]; raster.data[i + 3] = 255;
    }
  }
  fs.writeFileSync(file, raster.png());
}

const report = { steps, presets: {} };
for (const name of ['open', 'double', 'single', 'two', 'lens', 'prism']) {
  const tank = new Ripple.RippleTank();
  tank.applyPreset(name);
  if (name === 'open') {
    // a few taps at the centre and one off-centre
    tank.tap(80, 72, 1.4, 3.2); tank.tap(160, 52, 1.0, 3.0);
    for (let s = 0; s < 600; s++) tank.step(1);
  } else {
    tank.step(steps);
  }
  let maxAbs = 0, sumAbs = 0;
  for (let i = 0; i < tank.u.length; i++) { const a = Math.abs(tank.u[i]); if (a > maxAbs) maxAbs = a; sumAbs += a; }
  const prof = rmsProfile(tank);
  const pk = peaks(prof);
  const info = { maxAbs: +maxAbs.toFixed(3), meanAbs: +(sumAbs / tank.u.length).toFixed(4), detector: pk };
  const gain = Math.max(2.2, Math.min(26, 0.72 / Math.max(maxAbs, 0.01)));
  if (name === 'lens' || name === 'prism') {
    // how concentrated is the beam at the detector column? centre third vs outer thirds
    const yc = Math.floor(H / 2), band = 22;
    let centre = 0, outer = 0;
    for (let y = 14; y <= H - 15; y++) { const v = prof[y] * prof[y]; if (Math.abs(y - yc) <= band) centre += v; else outer += v / 2; }
    info.centreToOuter = +(centre / Math.max(1e-9, outer)).toFixed(2);
  }
  info.gain = +gain.toFixed(2);
  report.presets[name] = info;
  render(tank, path.join(outDir, name + '.png'), gain);
  console.log(name.padEnd(7), JSON.stringify(info));
}
fs.mkdirSync(path.join(root, 'research'), { recursive: true });
fs.writeFileSync(path.join(root, 'research', 'report.json'), JSON.stringify(report, null, 2));
console.log('wrote research/report.json and previews/*.png');
