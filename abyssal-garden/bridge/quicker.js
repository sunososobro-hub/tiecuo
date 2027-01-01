// What is changed in the author's math.js and world.js, and in the part of his main.js that runs beside them in the worker
// (#1118, #1281). Only how long it takes: the world comes out the same, byte for byte. A place that is not found exactly once
// breaks the build

function swap(text, from, to) {
	if (text.split(from).length !== 2) {
		throw new Error(`abyssal-garden: the world has changed at: ${from}`);
	}

	return text.replace(from, () => to);
}

/** `Math.hypot` guards against numbers no garden has and takes half of the time */
const quickMath = math => swap(math, 'atan2, hypot, exp, round } = Math;',
	'atan2, exp, round } = Math;\nconst hypot = (a, b, c = 0, d = 0) => sqrt(a * a + b * b + c * c + d * d);');

/** Millions of points of the rock are drawn by lot until enough lie in one of the 16 sponge gardens. Which do is found out once for
 * each point, and the lots look that up: the same lots, the same points */
function quickWorld(world) {
	const gardens = world.slice(world.indexOf('  for (const g of [[-68, -6, 9, 260]'), world.indexOf('    let made = 0;'));
	const list = gardens.slice(gardens.indexOf('[['), gardens.lastIndexOf(') {'));
	let text = swap(world, gardens, `  const GARDENS = ${list}, inGarden = new Uint16Array(T.nv);
  for (let g = 0; g < GARDENS.length; g++) {
    const [gx, gz, gr] = GARDENS[g], far = (gr + 0.01) * (gr + 0.01);
    for (let v = 0, k = 0; v < T.nv; v++, k += 3) {
      const dx = T.wp[k] - gx, dz = T.wp[k + 2] - gz;
      if (dx * dx + dz * dz < far && T.wp[k + 1] <= -14 && T.wn[k + 1] >= -0.1) inGarden[v] |= 1 << g;
    }
  }
  for (const [nthGarden, g] of GARDENS.entries()) {
`);

	text = swap(text, `made < g[3]; i++) {
      const k = pickV(), `, `made < g[3]; i++) {
      const v = (rnd() * T.nv) | 0;
      if (!(inGarden[v] >> nthGarden & 1)) continue;
      const k = v * 3, `);

	return text;
}

/** Most of the rock is more than a meter from the water: that needs no root and no division */
const quickNear = near => swap(near, `l = sqrt(gx * gx + g * g + gz * gz) / 1.5;
      const q = round(clamp(D[i] / max(l, 0.05), -1, 1) * 127);`, `s = gx * gx + g * g + gz * gz, d = D[i];
      const q = d * d * 2.25 > s && abs(d) > 0.05 ? (d > 0 ? 127 : -127) : round(clamp(d / max(sqrt(s) / 1.5, 0.05), -1, 1) * 127);`);

module.exports = {quickMath, quickWorld, quickNear};
