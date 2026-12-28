// PROBE= of preview.mjs with PACE (#598): which pictures go to the graphics card inside a frame, where each one is a hitch, and which beside it
// (compileAsync, of warmup.prepare). EVAL='textureTable()'. A frame with many of them is what a phone feels
(() => {
	const list = [];
	let frame = 0;
	const wait = setInterval(() => {
		const renderer = window.frameTiming?.renderer, backend = renderer?.backend;

		if (!backend?.createTexture || !renderer._renderObjectDirect) {
			return;
		}

		clearInterval(wait);

		const {render, _renderObjectDirect: direct} = renderer, {createTexture, updateTexture} = backend;
		let depth = 0, who = '';

		renderer.render = function (...a) {
			depth++;

			try {
				return render.apply(this, a);
			} finally {
				depth--;
			}
		};
		renderer._renderObjectDirect = function (object, material, ...a) {
			const before = who;

			who = `${object.name || object.parent?.name || object.type} | ${material.name || material.type}`;

			try {
				return direct.call(this, object, material, ...a);
			} finally {
				who = before;
			}
		};
		const add = (kind, texture, ms) => {
			const {width, height, depth: layers} = texture.image ?? {};

			list.push({kind: `${depth ? 'now' : 'beside'} ${kind}`, frame, at: Math.round(performance.now()), ms, what: `${width}x${height}${layers > 1 ? `x${layers}` : ''}`, who: depth ? who : ''});
		};

		backend.createTexture = function (texture, options) {
			const t = performance.now(), made = createTexture.call(this, texture, options);

			if (!texture.isRenderTargetTexture && !texture.isDepthTexture) {
				add('new', texture, performance.now() - t);
			}

			return made;
		};
		backend.updateTexture = function (texture, options) {
			const t = performance.now(), made = updateTexture.call(this, texture, options);

			add('send', texture, performance.now() - t);

			return made;
		};

		const count = () => {
			frame++;
			requestAnimationFrame(count);
		};

		count();
	}, 5);

	window.textureTable = () => {
		const frames = Map.groupBy(list.filter(({kind}) => kind.startsWith('now')), one => one.frame);

		return `beside: ${list.filter(({kind}) => kind === 'beside new').length} new; now: ${list.filter(({kind}) => kind === 'now new').length} new\n` + [...frames.values()]
			.map(all => ({all, ms: all.reduce((sum, {ms}) => sum + ms, 0)})).sort((a, b) => b.all.length - a.all.length).slice(0, 25)
			.map(({all, ms}) => `at ${all[0].at}: ${all.length} in one frame, ${ms.toFixed(0)} ms: ${all.slice(0, 14).map(({kind, what, who}) => `${kind.slice(4)} ${what} ${who}`).join('; ')}`).join('\n');
	};
})();
