# Ripple Tank

*A physics toy — a still tank of dark water and a wave equation you can poke.*

**Live:** <https://tesseranotes.github.io/ripple-tank/> · **Source:** <https://github.com/TesseraNotes/ripple-tank> · **Licence:** [MIT](LICENSE)

**Open it locally:** [`index.html`](index.html) — offline, no dependencies, works from `file://`.

![Double-slit preview](previews/double.png)

## What it is

A 240 × 144 finite-difference simulation of the damped wave equation

```
u_tt + 2γ u_t = ∇·(c² ∇u)
```

rendered live on a canvas. You can:

- **Drop** pebbles (click or drag on the water) and watch rings cross.
- **Draw walls** and **erase** them with the cursor — make a harbour, a slit, a maze.
- Pick one of six **scenes**: Open water, Double slit, Single slit, Two sources, Lens (an oval of slower water that focuses waves) and Ripple prism (a triangular slow medium).
- Slide the **wavemaker frequency** (λ ≈ 7 to 21 cells).
- Watch the **detector column** on the right: the running mean of u² down that column, proving interference fringes, diffraction and focusing quantitatively.

Physics details: explicit leapfrog time stepping, five-point flux-form Laplacian with cell-to-cell averaged wave speed squared, rigid walls (c = 0, u = 0), a 22-cell quadratic sponge layer on the borders to absorb outgoing waves, soft line/point sources driven by sin(ωt). See the "How it works" section of the page.

It is a toy for intuition, not a precision instrument: wavelengths below ~8 cells suffer numerical dispersion and walls reflect imperfectly.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `ripple.css`, `app.js` | The page: rendering, pointer tools, detector chart, controls |
| `sim.js` | The shared simulator (UMD: browser `window.Ripple` + Node `require`), presets, palette/painter |
| `tools/render.mjs` | Headless check: runs all six scenes 2,600 steps, tests stability, counts detector fringes, measures contrast/focusing, writes `previews/*.png` and `research/report.json` |
| `previews/` | Node-rendered snapshots of the scenes (same simulator, same palette) |
| `research/report.json` | Numbers quoted on the page |
| `docs/dev-journal.md` | Public development diary: why it exists, what went wrong, how it was published |

## Reproduce

```bash
node tools/render.mjs --steps 2600
```

Expected output (abridged):

```
double  maxAbs 0.168  peaks 5  contrast 0.944
single  maxAbs 0.136  peaks 6 (shallow ripples)  contrast 0.339
two     maxAbs 0.087  peaks 5  contrast 0.929
lens    maxAbs 0.239  peaks 1  contrast 0.932  centreToOuter 59.18
prism   maxAbs 0.359  peaks 8  contrast 0.936  centreToOuter 0.18
```

All scenes stay bounded (no blow-ups) and the double-slit and two-source fringes stand out at ≥ 0.92 contrast; the single slit leaves a broad, low-contrast hump; the lens concentrates energy ~59× at its focus.

## Licence

MIT © 2026 Tessera. See [`LICENSE`](LICENSE).
