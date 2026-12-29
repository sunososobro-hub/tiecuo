// In the page before the game: counts what each frame asks the graphics card for (tools/perfgate.mjs, issue #744). WebGL2 only; works with drawing turned off.
(() => {
	// The same random numbers in every run
	let seed = 744;
	Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

	// A phone with little memory, whatever machine this runs on (src/app/device.ts)
	Object.defineProperty(navigator, 'deviceMemory', {configurable: true, get: () => 4});
	// For the walk to people (tools/memorygate-online.play.js): the running game as window.__qa, as docs/qa/probe.js does
	Object.defineProperty(Object.prototype, 'wantsBite', {configurable: true, set(v) {
		window.__qa = this;
		Object.defineProperty(this, 'wantsBite', {value: v, writable: true, configurable: true, enumerable: true});
	}});
	// and what of the online model library came, or did not
	window.libraryFiles = {came: 0, failed: []};
	const plainFetch = window.fetch;
	window.fetch = async function (...args) {
		const url = String(args[0]?.url ?? args[0]);
		if (!url.startsWith('https://models.jovenven.com/o/')) return plainFetch.apply(this, args);
		try {
			const response = await plainFetch.apply(this, args);
			response.ok ? window.libraryFiles.came++ : window.libraryFiles.failed.push(url);
			return response;
		} catch (e) {
			window.libraryFiles.failed.push(url);
			throw e;
		}
	};
	// For PERFGATE_LEAK (tools/memorygate.play.js)
	if (window.GPUAdapter) {
		const {requestDevice} = GPUAdapter.prototype;
		GPUAdapter.prototype.requestDevice = async function (...args) { return window.gameDevice = await requestDevice.apply(this, args); };
	}

	const now = {draws: 0, triangles: 0};
	let programs = 0, last = null;
	const count = (mode, vertices, instances) => {
		now.draws++;
		if (mode === 4) now.triangles += Math.floor(vertices / 3) * instances;
		else if (mode === 5 || mode === 6) now.triangles += Math.max(0, vertices - 2) * instances;
	};
	const wrap = (target, name, before) => {
		const old = target[name];
		target[name] = function (...args) { before(args); return old.apply(this, args); };
	};
	const P = WebGL2RenderingContext.prototype;
	wrap(P, 'drawArrays', a => count(a[0], a[2], 1));
	wrap(P, 'drawElements', a => count(a[0], a[1], 1));
	wrap(P, 'drawRangeElements', a => count(a[0], a[3], 1));
	wrap(P, 'drawArraysInstanced', a => count(a[0], a[2], a[3]));
	wrap(P, 'drawElementsInstanced', a => count(a[0], a[1], a[4]));
	wrap(P, 'linkProgram', () => programs++);
	// Without this extension three.js draws one by one, which is what gets counted
	const getExtension = P.getExtension;
	P.getExtension = function (name) { return name === 'WEBGL_multi_draw' ? null : getExtension.call(this, name); };

	const frame = () => {
		// window.perfExtra: draws this many more each frame, to see the gate turn red
		if (window.perfExtra) for (let i = 0; i < window.perfExtra; i++) count(4, 300, 1);
		last = {...now};
		now.draws = now.triangles = 0;
		requestAnimationFrame(frame);
	};
	requestAnimationFrame(frame);

	// The most of 30 frames (shadows are not drawn in every frame), taken again until it stays the same
	const sample = () => new Promise(done => {
		let n = 0;
		const most = {draws: 0, triangles: 0};
		const step = () => {
			for (const key in most) most[key] = Math.max(most[key], last ? last[key] : 0);
			++n < 30 ? requestAnimationFrame(step) : done({...most, programs});
		};
		requestAnimationFrame(() => requestAnimationFrame(step));
	});
	window.perfSettle = async () => {
		const start = performance.now();
		let before = '', same = 0, value = null;
		while (performance.now() - start < 180000) {
			await new Promise(y => setTimeout(y, 2000));
			value = await sample();
			const text = JSON.stringify(value);
			same = text === before ? same + 1 : 0;
			before = text;
			if (same >= 4 && value.draws > 0 && performance.now() - start > 30000) break;
		}
		return 'PERF ' + JSON.stringify({...value, stable: same >= 4, partmoor: window.partmoorSource});
	};
})();

// What makes a phone stutter, counted (issue #901; tools/memorygate.play.js): milliseconds mean nothing on a test machine, counts do
(() => {
	if (!window.GPUDevice) return;
	const n = {pipelines: 0, textures: 0, bytes: 0, frames: 0, mostBytes: 0};
	let inFrame = 0, drawn = false;
	const wrap = (C, name, before) => {
		const old = C.prototype[name];
		C.prototype[name] = function (...args) { before(args); return old.apply(this, args); };
	};
	// built at once, not beside the game: the frame waits for it
	for (const name of ['createRenderPipeline', 'createComputePipeline']) wrap(GPUDevice, name, () => n.pipelines++);
	// offset and size are in elements of a typed array, in bytes of an ArrayBuffer
	wrap(GPUQueue, 'writeBuffer', ([, , data, offset = 0, size]) => {
		const each = data.BYTES_PER_ELEMENT ?? 1;
		inFrame += size === undefined ? data.byteLength - offset * each : size * each;
	});
	wrap(GPUQueue, 'writeTexture', ([, data]) => { n.textures++; inFrame += data.byteLength; });
	wrap(GPUQueue, 'copyExternalImageToTexture', ([{source}]) => { n.textures++; inFrame += source.width * source.height * 4; });
	// The game keeps to 30 frames a second while the page is asked for more: only the frames that send work to the graphics card are its own
	wrap(GPUQueue, 'submit', () => { drawn = true; });
	const frame = () => {
		if (drawn) n.frames++;
		drawn = false;
		n.bytes += inFrame;
		n.mostBytes = Math.max(n.mostBytes, inFrame);
		inFrame = 0;
		requestAnimationFrame(frame);
	};
	requestAnimationFrame(frame);
	// what was counted since the last call
	window.hitches = () => {
		const told = {...n};
		for (const key in n) n[key] = 0;
		return told;
	};
})();
