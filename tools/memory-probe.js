// What the page asks memory for, by kind: run by preview.mjs with MEMORY=1 before anything else. memoryTable() gives MB, largest first.
// Counts what is asked for, not what the browser really takes: good for before and after and for finding the large ones, not as the limit of a phone.
(() => {
	window.myScenes = new Set();
	Object.defineProperty(Object.prototype, 'isScene', {configurable: true, set(v) { if (v === true) window.myScenes.add(this); Object.defineProperty(this, 'isScene', {value: v, writable: true, configurable: true, enumerable: true}); }});
	const items = new Map(); // object → {kind, name, bytes}
	const live = new Set();
	const gone = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry(item => live.delete(item)) : null;
	const MB = 1048576;
	const add = (object, kind, name, bytes) => { let item = items.get(object); if (!item) items.set(object, item = {}); Object.assign(item, {kind, name, bytes}); live.add(item); return object; };
	const drop = object => { live.delete(items.get(object)); items.delete(object); };
	// pictures and sounds go when nobody holds them: they are held weakly
	const addWeak = (object, kind, name, bytes) => { const item = {kind, name, bytes}; live.add(item); gone?.register(object, item, object); weak.set(object, item); return object; };
	const weak = new WeakMap();
	const formats = [[/^bc7|^astc-4x4|^bc[35]|^etc2-rgba8|^eac-rg/, 1], [/^bc[14]|^etc2|^eac-r11/, 0.5], [/rgba32/, 16], [/rgba16|rg32/, 8], [/depth32float-stencil8/, 8], [/^rg8|^r16|depth16/, 2], [/^r8|stencil8$/, 1]];
	const texel = format => (/depth24plus-stencil8/.test(format) ? 4 : formats.find(([test]) => test.test(format))?.[1] ?? 4);
	const size = (w, h, layers, mips, each, samples) => { let sum = 0; for (let i = 0; i < mips; i++) sum += Math.max(1, w >> i) * Math.max(1, h >> i); return sum * layers * each * samples; };

	if (window.GPUDevice) {
		const P = GPUDevice.prototype, {createTexture, createBuffer} = P;
		P.createTexture = function (d) {
			const s = d.size, [w, h, l] = Array.isArray(s) ? [s[0], s[1] ?? 1, s[2] ?? 1] : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1], mips = d.mipLevelCount ?? 1, n = d.sampleCount ?? 1;
			return add(createTexture.call(this, d), n > 1 || /depth/.test(d.format) || (mips === 1 && d.usage & 16 && !(d.usage & 2)) ? '離屏圖' : '貼圖', `${w}x${h}${l > 1 ? 'x' + l : ''} ${d.format}${n > 1 ? ' MSAA' + n : ''}${d.label ? ' ' + d.label : ''}`, size(w, h, l, mips, texel(d.format), n));
		};
		P.createBuffer = function (d) { const from = (new Error().stack || '').split('\n').slice(2, 10).map(l => l.trim().replace(/^at (async )?/, '').replace(/https?:\/\/[^/]+\//, '')).join(' < '); return add(createBuffer.call(this, d), '幾何和緩衝', `u${d.usage} ${d.label || ''} ${from}`, d.size); };
		for (const C of [GPUTexture, GPUBuffer]) { const {destroy} = C.prototype; C.prototype.destroy = function () { drop(this); return destroy.call(this); }; }
		const {configure} = GPUCanvasContext.prototype;
		GPUCanvasContext.prototype.configure = function (d) { const c = this.canvas; add(c, '離屏圖', `畫布 ${c.width}x${c.height} x3`, c.width * c.height * 4 * 3); return configure.call(this, d); };
	}

	const G = WebGL2RenderingContext.prototype, bound = new WeakMap();
	const state = gl => { if (!bound.has(gl)) bound.set(gl, {tex: {}, buf: {}, unit: 0, rb: null}); return bound.get(gl); };
	const wrap = (name, before) => { const old = G[name]; G[name] = function (...a) { before.call(this, state(this), ...a); return old.apply(this, a); }; };
	const glNames = {0x8058: ['rgba8', 4], 0x8c43: ['srgb8a8', 4], 0x881a: ['rgba16f', 8], 0x8814: ['rgba32f', 16], 0x8229: ['r8', 1], 0x822b: ['rg8', 2], 0x822d: ['r16f', 2], 0x822e: ['r32f', 4], 0x81a5: ['depth16', 2], 0x81a6: ['depth24', 4], 0x8cac: ['depth32f', 4], 0x88f0: ['depth24s8', 4]};
	const glFormat = f => glNames[f] ?? ['0x' + (f ?? 0).toString(16), 4];
	const target = t => (t >= 0x8515 && t <= 0x851a ? 0x8513 : t);
	wrap('activeTexture', (s, u) => { s.unit = u; });
	wrap('bindTexture', (s, t, x) => { s.tex[s.unit + ':' + t] = x; });
	wrap('bindBuffer', (s, t, x) => { s.buf[t] = x; });
	wrap('bindRenderbuffer', (s, t, x) => { s.rb = x; });
	const tex = (s, t) => s.tex[s.unit + ':' + target(t)];
	wrap('texStorage2D', (s, t, mips, f, w, h) => { const [n, e] = glFormat(f); add(tex(s, t), /depth/.test(n) ? '離屏圖' : '貼圖', `${w}x${h} ${n}`, size(w, h, t === 0x8513 ? 6 : 1, mips, e, 1)); });
	wrap('texStorage3D', (s, t, mips, f, w, h, d) => { const [n, e] = glFormat(f); add(tex(s, t), '貼圖', `${w}x${h}x${d} ${n}`, size(w, h, d, mips, e, 1)); });
	wrap('texImage2D', (s, t, level, f, w, h) => { if (level === 0 && typeof h === 'number' && w) { const [n, e] = glFormat(f); add(tex(s, t), /depth/.test(n) ? '離屏圖' : '貼圖', `${w}x${h} ${n}`, w * h * e); } });
	wrap('renderbufferStorage', (s, t, f, w, h) => { const [n, e] = glFormat(f); add(s.rb, '離屏圖', `rb ${w}x${h} ${n}`, w * h * e); });
	wrap('renderbufferStorageMultisample', (s, t, m, f, w, h) => { const [n, e] = glFormat(f); add(s.rb, '離屏圖', `rb ${w}x${h} ${n} MSAA${m}`, w * h * e * Math.max(1, m)); });
	wrap('bufferData', (s, t, d) => { if (s.buf[t]) add(s.buf[t], '幾何和緩衝', 'buffer', typeof d === 'number' ? d : d?.byteLength ?? 0); });
	for (const n of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) wrap(n, (s, x) => drop(x));

	const {createImageBitmap: make} = window;
	const caller = () => (new Error().stack || '').split('\n').slice(3, 7).map(l => l.trim().replace(/^at (async )?/, '').replace(/ ?\(.*/, '')).join(' < ');
	window.createImageBitmap = async (...a) => { const from = caller(); const b = await make(...a); return addWeak(b, '解碼圖片', `ImageBitmap ${b.width}x${b.height}${b.width >= 1024 ? ' ' + from : ''}`, b.width * b.height * 4); };
	const {close} = ImageBitmap.prototype; ImageBitmap.prototype.close = function () { live.delete(weak.get(this)); return close.call(this); };
	// a picture the page keeps may stay decoded: the browser decides, so this is the most it can be
	const {decode} = HTMLImageElement.prototype;
	HTMLImageElement.prototype.decode = async function () { await decode.call(this); if (!weak.has(this)) addWeak(this, '網頁圖片（最多）', `img ${this.naturalWidth}x${this.naturalHeight}`, this.naturalWidth * this.naturalHeight * 4); };
	const {decodeAudioData, createBuffer: sound} = BaseAudioContext.prototype, bytes = b => b.length * b.numberOfChannels * 4;
	BaseAudioContext.prototype.decodeAudioData = async function (...a) { const b = await decodeAudioData.apply(this, a); return addWeak(b, '聲音', `解碼 ${b.duration.toFixed(1)}s`, bytes(b)); };
	BaseAudioContext.prototype.createBuffer = function (...a) { const b = sound.apply(this, a); return addWeak(b, '聲音', `緩衝 ${b.duration.toFixed(1)}s`, bytes(b)); };
	// arrays of half a megabyte and more on the main thread
	for (const name of ['Uint8Array', 'Float32Array', 'Uint16Array', 'Uint32Array', 'Int16Array', 'Uint8ClampedArray', 'ArrayBuffer']) {
		const plain = window[name];
		window[name] = new Proxy(plain, {construct(T, a, N) {
			const x = Reflect.construct(T, a, N === window[name] ? plain : N);
			if (x.byteLength >= MB / 2 && !(a[0] instanceof ArrayBuffer)) {
				const from = (new Error().stack || '').split('\n').slice(2, 5).map(l => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]*\/js\//, '').replace(/\)$/, '')).join(' < ');
				addWeak(x, '大陣列', `${name} ${from}`, x.byteLength);
			}
			return x;
		}});
		// three.js and others look a kind of array up by its constructor
		window[name].prototype.constructor = window[name];
	}

	window.memoryTable = (count = 10) => {
		window.gc?.();
		const kinds = {}, rows = new Map();
		for (const {kind, name, bytes: b} of live) { kinds[kind] = (kinds[kind] ?? 0) + b; const k = kind + ' ' + name, r = rows.get(k) ?? {n: 0, b: 0}; r.n++; r.b += b; rows.set(k, r); }
		const mb = b => +(b / MB).toFixed(1);
		return {
			kinds: Object.fromEntries(Object.entries(kinds).map(([k, b]) => [k, mb(b)])),
			heap: mb(performance.memory?.usedJSHeapSize ?? 0),
			top: [...rows].sort((a, b) => b[1].b - a[1].b).slice(0, count).map(([k, {n, b}]) => `${mb(b)} MB  ${k}${n > 1 ? ' ×' + n : ''}`)
		};
	};
	window.meshTable = () => {
		const {backend} = frameTiming.renderer, rows = new Map(), seen = new Set();
		for (const scene of window.myScenes) scene.traverse(o => {
			const g = o.geometry;
			if (!g?.attributes) return;
			let bytes = 0;
			for (let a of [...Object.values(g.attributes), g.index, o.instanceMatrix, o.instanceColor]) {
				a = a?.isInterleavedBufferAttribute ? a.data : a;
				if (a && !seen.has(a) && backend.get(a).buffer) { seen.add(a); bytes += backend.get(a).buffer.size; }
			}
			if (!bytes) return;
			const key = [o.name, o.parent?.name, o.parent?.parent?.name, o.material?.name, Object.keys(g.attributes).join(','), Object.keys(o.userData).join(','), o.visible && o.parent?.visible ? '' : 'hidden', o.isInstancedMesh ? 'instanced' : ''].join('|');
			const r = rows.get(key) ?? {n: 0, b: 0};
			r.n++; r.b += bytes; rows.set(key, r);
		});
		const all = [...rows].sort((a, b) => b[1].b - a[1].b);
		return [`TOTAL ${(all.reduce((s, r) => s + r[1].b, 0) / 1048576).toFixed(2)} MB in ${window.myScenes.size} scenes`, ...all.slice(0, 70).map(([k, {n, b}]) => `${(b / 1048576).toFixed(2)} MB x${n} ${k}`)];
	};
})();
