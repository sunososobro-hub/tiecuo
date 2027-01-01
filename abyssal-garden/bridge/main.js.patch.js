// What is changed in the author's main.js while the page is put together (#1118). His file in source/ stays as it is.
// None of it changes what is seen, but for the fish at its end: the same work, asked for in small steps or done in a worker, so that the game on the
// same thread and graphics card goes on meanwhile. A place that is not found exactly once breaks the build

/** Between two texts, the first one with it and the last one not */
function cut(text, from, to) {
	const [start, end] = [text.indexOf(from), text.indexOf(to, text.indexOf(from) + from.length)];

	if (start < 0 || end < 0 || text.indexOf(from, start + 1) >= 0) {
		throw new Error(`abyssal-garden: main.js has changed at: ${from}`);
	}

	return text.slice(start, end);
}

function swap(text, from, to) {
	if (text.split(from).length !== 2) {
		throw new Error(`abyssal-garden: main.js has changed at: ${from}`);
	}

	return text.replace(from, () => to);
}

function swapAll(text, from, to, count) {
	const found = text.match(from)?.length;

	if (found !== count) {
		throw new Error(`abyssal-garden: main.js has ${found} instead of ${count} of: ${from}`);
	}

	return text.replace(from, to);
}

// The rock is worked out in 16 slices and read back slice by slice: one after the other they need 10 MB, not 170
const Seabed = `  const SL = 32, size = NX * NY * SL * 4;
  D = new Float32Array(NX * NY * NZ);
  const u = new ArrayBuffer(48), uu = new Uint32Array(u), uf = new Float32Array(u);
  uu[0] = NX; uu[1] = NY; uu[2] = NZ; uf[4] = OX; uf[5] = OY; uf[6] = OZ; uf[7] = VS;
  uu[8] = MESAS.length; uu[9] = ARCHES.length; uu[10] = HOLES.length; uu[11] = CLEARS.length;
  const bu = buf(new Uint8Array(u), BU.UNIFORM), bp = buf(prims, BU.STORAGE);
  const bz = device.createBuffer({ size: 4, usage: BU.UNIFORM | BU.COPY_DST });
  const bd = device.createBuffer({ size, usage: BU.STORAGE | BU.COPY_SRC }), br = device.createBuffer({ size, usage: BU.MAP_READ | BU.COPY_DST });
  const bg = device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: bu } }, { binding: 1, resource: { buffer: bd } }, { binding: 2, resource: { buffer: bp } }, { binding: 3, resource: { buffer: bz } }] });
  for (let z = 0; z < NZ; z += SL) {
    Q.writeBuffer(bz, 0, new Uint32Array([z]));
    const e = device.createCommandEncoder(), c = e.beginComputePass();
    c.setPipeline(p); c.setBindGroup(0, bg); c.dispatchWorkgroups(NX / 4, NY / 4, SL / 4); c.end();
    e.copyBufferToBuffer(bd, 0, br, 0, size);
    Q.submit([e.finish()]);
    await br.mapAsync(GPUMapMode.READ);
    D.set(new Float32Array(br.getMappedRange()), NX * NY * z);
    br.unmap(); tellShare(0.05 + 0.2 * (z + SL) / NZ); await calm();
  }
  br.destroy(); bd.destroy();
}
`;
const inSlices = `W_DENS.replace('@compute', '@group(0) @binding(3) var<uniform> z0: u32;\\n@compute')
    .replace('@builtin(global_invocation_id) id: vec3u) {', '@builtin(global_invocation_id) at: vec3u) { let id = at + vec3u(0u, 0u, z0);')
    .replace('D[id.x + u.n.x * (id.y + u.n.y * id.z)]', 'D[id.x + u.n.x * (id.y + u.n.y * at.z)]')`;

/** Beginnings of what the worker does instead */
const Rock = '  // rock connected to the seabed: each column';
const Near = '// Distance to the rock for collide(), in 1/127 m';
const Carve = "await say('Carving canyons…'";
const Grow = 'const Wd = makeWorld(D, T, flyPts, POSES);';
const Kelp = "\nawait say('Building set pieces…'";
const Meshes = '// mesh ids: 0-3 boulders';
const Uploads = 'const vbMesh = buf(allV, BU.VERTEX)';

module.exports = function patchMain(original) {
	const grower = {
		ROCK: cut(original, Rock, '}\n// Distance to the rock'),
		NEAR: cut(original, Near, Carve),
		MESHES: cut(original, Meshes, Uploads)
	};
	let text = original;

	text = swap(text, "const ctx = canvas.getContext('webgpu')", "onClose(() => device.destroy());\nconst ctx = canvas.getContext('webgpu')");
	text = swap(text, '  loaded = to;\n', '  mark(m, loaded); loaded = to;\n');

	// the shaders are made ready beside the drawing, all at once and while the world grows: the first to need them is the bake
	const pipes = [...text.matchAll(/\b(p\w+) = (?:scene|shadow|blit)Pipe\(/g)].map(([, name]) => name).concat('pWater', 'pRB', 'pRays', 'pPost');
	const waterGroup = cut(text, 'const bgWater = ', 'const waterViews = ');

	text = swapAll(text, /^const (?=p\w+ = (?:scene|shadow|blit)Pipe\()/gm, 'let ', 15);
	text = swapAll(text, /=> device\.createRenderPipeline\(/g, '=> device.createRenderPipelineAsync(', 3);
	text = swapAll(text, /^const (p(?:Water|RB|Rays|Post)) = device\.createRenderPipeline\(/gm, 'let $1 = device.createRenderPipelineAsync(', 4);
	text = swapAll(text, / = device\.create(Render|Compute)Pipeline\(/g, ' = await device.create$1PipelineAsync(', 2);
	text = swap(text, waterGroup, '');
	text = swap(text, '// ---------------------------------------------------------------- sun + shadow matrix', `const piped = Promise.all([${pipes}]);
piped.then(() => mark('shaders ready'), () => 0);
growModels(LV);
readyLife().catch((e) => console.error('life:', e));
// ---------------------------------------------------------------- sun + shadow matrix`);
	text = swap(text, '// ---------------------------------------------------------------- one-time bakes', `mark('Waiting for the shaders…');
[${pipes}] = await piped;
${waterGroup}// ---------------------------------------------------------------- one-time bakes`);

	// what needs much memory waits for the game to ask for it, and the rock is not worked out for a world that is there
	text = swap(text, "await say('Sculpting the seabed…'", "mark('Waiting for the diver…', loaded);\nawait wading;\nconst found = await findWorld(LV);\nawait say('Sculpting the seabed…'");
	text = swap(text, 'let D;\n{', 'let D;\nif (!found) {');
	text = swap(text, 'mod(W_DENS)', `mod(${inSlices})`);
	text = swap(text, cut(text, '  const size = NX * NY * NZ * 4;', Near), Seabed);
	text = swap(text, cut(text, Near, Carve), 'const CO = 52, CN = 102;\n');
	text = swap(text, 'const T = buildTerrain(D);\n', '');
	text = swap(text, cut(text, Grow, Kelp), `const { CI, CG, T, Wd, meshes, allV, allI, floors } = await growWorld(LV, D, flyPts, POSES, found);
POSES.forEach((p, i) => p[1] = floors[i]);
D = null;
`);
	text = swap(text, cut(text, Meshes, Uploads), '');

	text = swap(text, '// the GPU has its own copies now', 'if (!found) keepWorld(LV, CI, CG, T, Wd, floors);\n// the GPU has its own copies now');

	// 200 MB go to the graphics card: 8 at a time
	for (const from of ['new Uint8Array(T.vb)', 'T.ib', 'new Uint8Array(Wd.big.buf)', 'new Uint8Array(Wd.bigF.buf)', 'new Uint8Array(Wd.small.buf)', 'Wd.glints']) {
		text = swap(text, `= buf(${from}, `, `= await send(${from}, `);
	}

	for (const next of ['const vbTerrain = await', 'const nSolid = ', 'const ibChunk = ', 'const ibFish = ', 'Q.writeTexture({ texture: tVol }']) {
		text = swap(text, `\n${next}`, `\nawait calm();\n${next}`);
	}

	text = swap(text, '\nconst tex = (w, h', `
const send = async (data, usage) => {
  const b = device.createBuffer({ size: (data.byteLength + 3) & ~3, usage: usage | BU.COPY_DST });
  for (let at = 0; at < data.byteLength; at += 1 << 23) { await calm(); Q.writeBuffer(b, at, data.buffer, data.byteOffset + at, min(1 << 23, data.byteLength - at)); }
  return b;
};
const tex = (w, h`);

	// the shadows of 35 million triangles: two million at a time
	text = swap(text, "  const e = device.createCommandEncoder();\n  let r = e.beginRenderPass({ colorAttachments: [colorAtt(tDetail", "  let e = device.createCommandEncoder();\n  let r = e.beginRenderPass({ colorAttachments: [colorAtt(tDetail");
	text = swap(text, '  // small rocks, sponges and corals (~35M triangles)', `  const bake = async (mesh, n, vb) => {
    const most = max(1, 6e6 / mesh.ib.length | 0);
    for (let a = 0; a < n; a += most) {
      r.end(); Q.submit([e.finish()]); await Q.onSubmittedWorkDone(); await calm();
      e = device.createCommandEncoder();
      r = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: tShadow.createView(), depthLoadOp: 'load', depthStoreOp: 'store' } });
      r.setBindGroup(0, bg0s); r.setPipeline(pSolidSh); r.setVertexBuffer(0, vbMesh); r.setIndexBuffer(ibMesh, 'uint32');
      r.setVertexBuffer(1, vb); r.drawIndexed(mesh.ib.length, min(most, n - a), mesh.i0, mesh.v0, a);
    }
  };
  // small rocks, sponges and corals (~35M triangles)`);
	text = swap(text, '{ r.setVertexBuffer(1, ibChunk[i]); r.drawIndexed(meshes[14 + i].ib.length, Wd.chunks[i].n, meshes[14 + i].i0, meshes[14 + i].v0, 0); }', 'await bake(meshes[14 + i], Wd.chunks[i].n, ibChunk[i]);');
	text = swap(text, '{ r.setVertexBuffer(1, ibProp[i]); r.drawIndexed(meshes[4 + i].ib.length, Wd.props[i].n, meshes[4 + i].i0, meshes[4 + i].v0, 0); }', 'await bake(meshes[4 + i], Wd.props[i].n, ibProp[i]);');

	// the fish of the game's library in place of his (life.js, #1314): the one change that is seen
	text = swap(text, "await say('Letting the light in…'", "startLife();\nawait say('Letting the light in…'");
	text = swap(text, '  r.setPipeline(pFish); r.setVertexBuffer(1, ibFish); r.drawIndexed(FISH.ib.length, nFish, FISH.i0, FISH.v0, 0);', '  if (!drawLife(r)) { r.setPipeline(pFish); r.setVertexBuffer(1, ibFish); r.drawIndexed(FISH.ib.length, nFish, FISH.i0, FISH.v0, 0); }');

	return {text, grower};
};
