// In the page before the game does (tools/promotegate.mjs, issue #993): the clock and the frames of the page can be taken over, so that the live
// version and the new one do exactly the same frames however slow the machine is, and each frame can be timed.
(() => {
	// The same random numbers in every run
	let seed = 993;
	Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	// The running 當殭屍 game as window.__qa, as docs/qa/probe.js does
	Object.defineProperty(Object.prototype, 'wantsBite', {configurable: true, set(v) {
		window.__qa = this;
		Object.defineProperty(this, 'wantsBite', {value: v, writable: true, configurable: true, enumerable: true});
	}});
	// What of the online library came, or did not
	window.libraryFiles = {came: [], failed: []};
	const plainFetch = window.fetch;
	window.fetch = async function (...args) {
		const url = String(args[0]?.url ?? args[0]);
		if (!url.startsWith('https://models.jovenven.com/o/')) return plainFetch.apply(this, args);
		try {
			const response = await plainFetch.apply(this, args);
			window.libraryFiles[response.ok ? 'came' : 'failed'].push(url.slice(30));
			return response;
		} catch (e) {
			window.libraryFiles.failed.push(url.slice(30));
			throw e;
		}
	};

	// `at`: null while the page runs by itself, else the clock it is shown
	let at = null, id = 0, asked = false;
	const now = performance.now.bind(performance), nextFrame = window.requestAnimationFrame.bind(window), waiting = new Map();
	const flush = time => {
		const calls = [...waiting.values()];
		waiting.clear();
		for (const call of calls) try { call(time); } catch (e) { console.error(e); }
	};
	const ask = () => {
		if (asked || at !== null) return;
		asked = true;
		nextFrame(time => { asked = false; if (at === null) flush(time); });
	};
	performance.now = () => at ?? now();
	window.requestAnimationFrame = call => { waiting.set(++id, call); ask(); return id; };
	window.cancelAnimationFrame = one => waiting.delete(one);

	// What is asked of the graphics card, bundles too. Until window.drawNow nothing of the scene is drawn, which loads many times faster on a
	// machine without a card. Only what has a depth picture is left out, not everything as with NODRAW=1 of preview.mjs: the smaller copies of the
	// pictures are drawn as well, once, and without them people stay invisible afterwards
	const count = {draws: 0, triangles: 0}, inBundle = new WeakMap(), isScene = new WeakSet();
	if (window.GPURenderPassEncoder) {
		const mark = (P, name, has) => { const old = P[name]; P[name] = function (what) { const made = old.call(this, what); if (has(what)) isScene.add(made); return made; }; };
		mark(GPUCommandEncoder.prototype, 'beginRenderPass', what => what.depthStencilAttachment);
		for (const {prototype: P} of [GPURenderPassEncoder, GPURenderBundleEncoder]) for (const name of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']) {
			const old = P[name];
			P[name] = function (...a) {
				let sum = count;
				if (P === GPURenderBundleEncoder.prototype) {
					if (!inBundle.has(this)) inBundle.set(this, {draws: 0, triangles: 0});
					sum = inBundle.get(this);
				}
				sum.draws++;
				if (!name.endsWith('Indirect')) sum.triangles += Math.floor(a[0] / 3) * (a[1] ?? 1);
				// a bundle is kept and used again later: it is always complete
				if (window.drawNow || !isScene.has(this)) return old.apply(this, a);
			};
		}
		const {finish} = GPURenderBundleEncoder.prototype, {executeBundles} = GPURenderPassEncoder.prototype;
		GPURenderBundleEncoder.prototype.finish = function (...a) {
			const bundle = finish.apply(this, a);
			inBundle.set(bundle, inBundle.get(this));
			return bundle;
		};
		GPURenderPassEncoder.prototype.executeBundles = function (bundles) {
			for (const bundle of bundles) for (const key in count) count[key] += inBundle.get(bundle)?.[key] ?? 0;
			if (window.drawNow || !isScene.has(this)) executeBundles.call(this, bundles);
		};
	}

	// Holds the page still. From here on it only moves by gateStep
	window.gateHold = () => { at ??= now(); seed = 993; };
	/** So many frames of a thirtieth of a second each. `before` is done ahead of every one, outside the time taken */
	window.gateStep = async (frames, before) => {
		const {queue} = frameTiming.renderer.backend.device, rows = [];
		for (let i = 0; i < frames; i++) {
			await new Promise(nextFrame);
			before?.();
			at += 1000 / 30;
			count.draws = count.triangles = 0;
			const start = now();
			flush(at);
			const script = now() - start;
			await queue.onSubmittedWorkDone();
			rows.push({script, all: now() - start, ...count});
		}
		return rows;
	};
})();
