// Paste into the console of the game once it has loaded, with the page in the foreground (a hidden page draws no frames).
// Counts draw calls and triangles and times frames for 10 s; frameMeter.report is the game's own record.
(async () => {
  const n = {draws: 0, tris: 0, indirect: 0}; let on = false;
  const wrap = (P, k, f) => {if (!P || !P[k]) return; const o = P[k]; P[k] = function (...a) {if (on) f(...a); return o.apply(this, a)}};
  const W = WebGL2RenderingContext.prototype;
  wrap(W, 'drawArrays', (m, f, c) => {n.draws++; if (m === 4) n.tris += c / 3});
  wrap(W, 'drawElements', (m, c) => {n.draws++; if (m === 4) n.tris += c / 3});
  wrap(W, 'drawArraysInstanced', (m, f, c, i) => {n.draws++; if (m === 4) n.tris += c / 3 * i});
  wrap(W, 'drawElementsInstanced', (m, c, t, o, i) => {n.draws++; if (m === 4) n.tris += c / 3 * i});
  // WebGPU. Bundles are counted when recorded and indirect draws have no size here: both make the numbers low
  for (const P of [window.GPURenderPassEncoder?.prototype, window.GPURenderBundleEncoder?.prototype]) {
    for (const k of ['draw', 'drawIndexed']) wrap(P, k, (c, i = 1) => {n.draws++; n.tris += c / 3 * i});
    for (const k of ['drawIndirect', 'drawIndexedIndirect']) wrap(P, k, () => {n.indirect++});
  }
  frameTiming.reset();
  const t = []; on = true; const end = performance.now() + 10000;
  await new Promise(y => {const f = now => {t.push(now); now < end ? requestAnimationFrame(f) : y()}; requestAnimationFrame(f)});
  on = false;
  const d = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b), F = d.length;
  const q = p => +d[Math.min(F - 1, Math.floor(F * p))].toFixed(1);
  console.log(JSON.stringify({url: location.href, fps: +(F * 1000 / (t[F] - t[0])).toFixed(1), p95: q(.95), p99: q(.99), max: q(1),
    over50: d.filter(x => x > 50).length, over250: d.filter(x => x > 250).length,
    draws: Math.round(n.draws / F), tris: Math.round(n.tris / F), indirect: Math.round(n.indirect / F)}));
  console.log(frameMeter.report);
})();
