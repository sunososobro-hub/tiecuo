// Which kinds of things the draws and triangles of a frame are, the picture and the shadow maps apart (#948). WebGPU, with PACE:
//   PHONE=1 SIZE=932x381 DPR=2.6 WALK=link REAL=1 FLAT_LAND=1 NODRAW=1 PACE=stand PACEMS=3000 ENGINE=three PROBE=tools/draw-cost.js EVAL='drawCost()' node tools/preview.mjs <folder> town=25.0805,121.4801,4.9,306,20
window.drawCost = async (frames = 24) => {
	const {renderer} = window.frameTiming, {backend} = renderer, {draw} = backend, rows = new Map();
	const kindOf = one => (one.object.name || `${one.object.parent?.name || one.material.name || one.material.type} without a name, ${one.geometry.type} ${Object.keys(one.geometry.attributes).join()}`)
		.replace(/^(?!ground)(.*)$/, name => name.replace(/\d+/g, '#'));
	backend.draw = function (one, info) {
		const {drawCalls, triangles} = info.render;
		draw.call(this, one, info);
		const name = `${one.camera?.isOrthographicCamera ? 'shadow ' : 'picture'} ${kindOf(one)}`;
		const row = rows.get(name) ?? {draws: 0, triangles: 0};
		row.draws += info.render.drawCalls - drawCalls;
		row.triangles += info.render.triangles - triangles;
		rows.set(name, row);
	};
	for (let i = 0; i < frames; i++) await new Promise(requestAnimationFrame);
	const last = renderer.info.render.frame ?? 0;
	backend.draw = draw;
	const list = [...rows].sort((a, b) => b[1].triangles - a[1].triangles);
	const sum = what => ['picture', 'shadow '].map(who => Math.round(list.filter(([n]) => n.startsWith(who)).reduce((s, [, r]) => s + r[what], 0) / frames));
	return `per animation frame (${frames}): draws picture/shadow ${sum('draws')}, triangles ${sum('triangles')}, quality ${document.getElementById('frame-meter')?.textContent}\n` +
		list.map(([name, r]) => `${String(Math.round(r.triangles / frames)).padStart(9)} ${(r.draws / frames).toFixed(1).padStart(6)}  ${name}`).join('\n');
};

// How far away the triangles of the meshes that hold many tiles are: `ground` and `houses` by name
window.drawReach = async (test = /^ground|^houses$/, ends = [50, 100, 200, 300, 500, 800, 1200, 2000, Infinity]) => {
	const {renderer} = window.frameTiming, {backend} = renderer, {draw} = backend, rows = new Map();
	backend.draw = function (one, info) {
		draw.call(this, one, info);
		const {object, geometry, camera} = one, who = object ?? one.leader?.object;
		if (camera.isOrthographicCamera || !test.test(who.name) || rows.has(who)) return;
		const {array} = geometry.attributes.position, {elements: m} = who.matrixWorld, {elements: c} = camera.matrixWorld, ranges = geometry.userData.parts?.ranges ?? [0, array.length / 3];
		const row = ends.map(() => [0, 0]);
		for (let r = 0; r < ranges.length; r += 2) for (let i = ranges[r]; i < ranges[r] + ranges[r + 1]; i += 3) {
			const p = k => [array[(i + k) * 3] + m[12] - c[12], array[(i + k) * 3 + 2] + m[14] - c[14]];
			const [a, b, d] = [p(0), p(1), p(2)], far = Math.hypot(a[0] + b[0] + d[0], a[1] + b[1] + d[1]) / 3;
			const bin = row[ends.findIndex(end => far < end)];
			bin[0]++; bin[1] += Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])) / 2;
		}
		rows.set(who, row);
	};
	for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
	backend.draw = draw;
	const kinds = new Map();
	for (const [{name}, row] of rows) kinds.set(name, (kinds.get(name) ?? ends.map(() => [0, 0])).map((bin, i) => bin.map((v, k) => v + row[i][k])));
	return `triangles (mean square meters) within ${ends.join(' / ')} m\n` + [...kinds].sort().map(([name, row]) => `${name}: ${row.map(([n, area]) => `${n} (${n ? (area / n).toFixed(1) : '-'})`).join('  ')}`).join('\n');
};

// For tools/perfgate.mjs: the ground in the picture alone, once it stays the same. The rest of a frame differs from run to run (who walks by)
window.groundCost = async () => {
	const {backend} = window.frameTiming.renderer, {draw} = backend, frames = 8;
	// What each mesh took the last time it was drawn, summed: the game may draw more than once between two animation frames
	// on a slow machine, and a sum over frames then counts the same meshes again (#981)
	const count = async () => {
		const drawn = new Map();
		backend.draw = function (one, info) {
			const {drawCalls, triangles} = info.render;
			draw.call(this, one, info);
			if (!one.camera?.isOrthographicCamera && /^ground/.test(one.object.name)) drawn.set(one.object, {draws: info.render.drawCalls - drawCalls, triangles: info.render.triangles - triangles});
		};
		for (let i = 0; i < frames; i++) await new Promise(requestAnimationFrame);
		backend.draw = draw;
		const all = [...drawn.values()];
		return JSON.stringify({draws: all.reduce((s, r) => s + r.draws, 0), triangles: all.reduce((s, r) => s + r.triangles, 0)});
	};
	let last = '', same = 0;
	for (let i = 0; i < 90 && same < 4; i++) {
		const now = await count();
		same = now === last && !now.includes('"triangles":0') ? same + 1 : 0;
		last = now;
		await new Promise(done => setTimeout(done, 3000));
	}
	return `GROUND ${JSON.stringify({...JSON.parse(last), stable: same >= 4, webgpu: !!backend.isWebGPUBackend})}`;
};

// How much of the picture each kind of thing really paints, 1 = every pixel once: what passes depth and marks, counted by the graphics card (#948).
// Triangles and draws do not tell what a pixel costs. Works with software drawing too, unlike milliseconds: SwiftShader also paints what is hidden.
// Needs the frames to be drawn (no NODRAW). On a phone ?seenonce=1 against nothing shows what is saved on the land. EVAL='paintedShare()'
window.paintedShare = async () => {
	const {renderer} = window.frameTiming, {backend} = renderer, {device, draw} = backend, {beginRenderPass} = GPUCommandEncoder.prototype;
	const most = 4000, occlusionQuerySet = device.createQuerySet({type: 'occlusion', count: most}), names = [];
	let pass = null, last = null;
	GPUCommandEncoder.prototype.beginRenderPass = function (what) {
		// a shadow map has no color
		const isPicture = what.depthStencilAttachment && [...what.colorAttachments].length > 0;
		const made = beginRenderPass.call(this, isPicture ? {...what, occlusionQuerySet} : what);
		if (isPicture) pass = made;
		return made;
	};
	backend.draw = function (one, info) {
		if (one.camera?.isOrthographicCamera || !pass || names.length >= most) return draw.call(this, one, info);
		const {object, material} = one;
		pass.beginOcclusionQuery(names.length);
		names.push((object.name || object.parent?.name || material.name || material.type).replace(/\d+/g, '#'));
		draw.call(this, one, info);
		pass.endOcclusionQuery();
		last = one.context;
	};
	while (!names.length) await new Promise(requestAnimationFrame);
	backend.draw = draw;
	GPUCommandEncoder.prototype.beginRenderPass = beginRenderPass;
	const size = names.length * 8, {QUERY_RESOLVE, COPY_SRC, COPY_DST, MAP_READ} = GPUBufferUsage;
	const [found, read] = [QUERY_RESOLVE | COPY_SRC, COPY_DST | MAP_READ].map(usage => device.createBuffer({size, usage}));
	const encoder = device.createCommandEncoder();
	encoder.resolveQuerySet(occlusionQuerySet, 0, names.length, found, 0);
	encoder.copyBufferToBuffer(found, 0, read, 0, size);
	device.queue.submit([encoder.finish()]);
	await read.mapAsync(GPUMapMode.READ);
	const all = last.width * last.height * (last.sampleCount || 1), sums = new Map();
	new BigUint64Array(read.getMappedRange()).forEach((n, i) => sums.set(names[i], (sums.get(names[i]) ?? 0) + Number(n) / all));
	return [...sums].sort((a, b) => b[1] - a[1]).map(([name, share]) => `${share.toFixed(3)}  ${name}`).join('\n');
};
