# Meshmoor A4 #412 — local Tin Preview (2026-12-30)

**Do not merge this draft.** Tin dev/main were both `bd6d170c569c8208d0a74cad4eabeff7f12fde92` at test start. See [dev line](dev-line.md): dev pushes deploy the test site and a successful pipeline promotes to main. Meshmoor's public R2 deploy is main-only. A4 is unmerged. The existing local preview intercepts model requests from two exact checkouts; it uses the real Tin code, mock map tiles and a fixed clock. No deployed Preview URL, main/dev write, workflow changes, Partmoor or version changes.

- Before Meshmoor: `90190a20656ce360d989a7fe03c02fe71d27c891`
- Candidate Meshmoor: `fdddefc5fe6b6877c2c6c6874c7592db0db191db`
- Original assets of all ten controlled samples are byte-identical.
- Optional localhost-only `a4lod=1` exercises eight static model types with Tin's existing per-instance range selector (80m/240m, original draw limit). Defaults to off and cannot be enabled on public hostnames. Missing or non-reducing candidates retain the existing level. No hysteresis yet; both lower levels are loaded at first visibility, so extra memory and load stalls are possible. Not a production proposal.

## Measured results, not hardware FPS

Chromium 143, three-webgpu r188; no /dev/dri. WebGPU reports Google SwiftShader fallback adapter; WebGL2 reports ANGLE SwiftShader. Software rendering only.

Controlled Tin renderer A/B: 10 assets (advertising column, transmission tower, utility pole, traffic light, hydrant, tower crane, wind turbine, street lamp, gas station, fridge), fixed light/camera, 960 × 432 MSAA4. Eight alternating paired runs per distance layout, 12 completed offscreen frames per variant; per-frame readback and WebGPU queue completion. FPS is 1000/mean complete-frame time, table shows median run FPS. Not game rAF FPS. Both variants have 10 draw calls.

| layout | tris Original → LOD | WebGPU FPS | WebGL2 FPS |
|---|---:|---:|---:|
| near (control) | 15708 → 15708 | 45.73 → 47.70 | 27.34 → 26.27 |
| mid | 15708 → 11368 | 52.50 → 64.43 | 30.08 → 36.04 |
| far | 15708 → 9255 | 90.84 → 119.58 | 40.09 → 53.35 |
| mixed | 15708 → 10924 | 61.33 → 71.31 | 32.80 → 36.09 |

Paired improvement median: mid +17.0%/+23.2%; far +39.1%/+20.6%; mixed +8.0%/+19.0% (WebGPU/WebGL2). Near control -0.7%/-0.9%, demonstrating run variation. Geometry reductions mid 27.6%, far 41.1%, mixed 30.5%; no draw call reduction. Different paired and aggregate medians are intentional.

Warm transitions (six alternating A/B runs, four changes per run, first completed frame after distance change; no network or new geometry decode):

| backend | first frame median ms | p95 ms | max ms |
|---|---:|---:|---:|
| WebGPU | 13.75 → 11.20 | 18.10 → 20.88 | 18.70 → 21.80 |
| WebGL2 | 33.35 → 33.20 | 50.63 → 50.82 | 50.90 → 66.40 |

Two fresh loopback GLB mid fetch+decode samples: WebGPU 6.8/6.7 ms, first draw 16.4/17.7 ms; WebGL2 6.9/10.6 ms, first draw 59.7/23.4 ms. Not mobile network latency. No proof of hitch improvement.

![Identical camera mixed-distance software renders](shots/a4-preview.jpg)

Mixed-layout foreground mask (union of pixels differing from background by >8 in any RGB channel): RGB mean absolute error 0.386/255 (WebGPU), 0.406/255 (WebGL2); foreground pixels with max channel error >10: 1.42%/1.55%. A single view cannot certify silhouettes across all angles, skeletal/transparent assets or all 498 accepted A4 assets.

## Actual map preview

Existing store loader already explicitly requests mid levels: five previously missing A4 GLBs returned HTTP 200 on the candidate, none on the base: metro entrance, police station, gas station, fast food shop, coffee shop. Single map run per combination, 15 rAF intervals at 540×320 phone emulation, quality 3, fixed fake-map scenario. WebGPU 1.67 → 1.57 game FPS; WebGL2 10.59 → 9.47. Streaming/draw counts differed; the sample does not demonstrate a whole-game gain or isolate LOD. Foggy aerial images are not appropriate for detailed visual comparison.

## Reproduce

Install dependencies and build via `npm ci` and `npm run build`. Use both pinned Meshmoor checkouts; `CHROME` should point to Chromium. The scripts deliberately use software backend for reproducibility, not hardware claims.

```sh
MESHMOOR_BEFORE=/path/base MESHMOOR_AFTER=/path/a4 CHROME=/path/chromium node tools/a4-render.mjs /tmp/a4-render
MESHMOOR_BEFORE=/path/base MESHMOOR_AFTER=/path/a4 CHROME=/path/chromium node tools/a4-preview.mjs /tmp/a4-map
```

For a real map runtime pilot, use the same A4 checkout for both `a4lod=0` and `a4lod=1`, and repeat for GPU=webgl and GPU=webgpu:

```sh
MESHMOOR=/path/a4 CHROME=/path/chromium ENGINE=three GPU=webgl SIZE=540x320 PHONE=1 TIME=2026-12-26T04:00Z STORE='{"quality":{"statusValue":"3"}}' STORES=1 QUERY='nostats=1&a4lod=1' WAIT=14000 PROBE=tools/a4-preview-probe.js PLAY=tools/a4-pilot.play.js node tools/preview.mjs /tmp/a4-pilot 'pilot=24.91370,121.14570,28,0,50'
```

Unit tests (ModelLibrary and previewLods, 11 tests), type check, lint and build passed locally. Keep this draft until physical mobile GPU and real network tests cover representative street/walking routes, camera transitions, memory residency and both backends. No performance acceptance based on triangle counts alone.
