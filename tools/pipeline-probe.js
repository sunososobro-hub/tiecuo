// PROBE= of preview.mjs (#598): which pipelines (shaders with all they are drawn with) the game builds, and when. One built at once, inside a frame, is a
// hitch; one built beside the game is not. EVAL='pipelineTable()' tells; `pipelines.length=0` first forgets those so far
(() => {
	const list = window.pipelines = [];

	if (!window.GPUDevice) {
		return;
	}

	const {createRenderPipeline, createRenderPipelineAsync, createShaderModule} = GPUDevice.prototype;
	const describe = ({label, vertex, fragment, multisample, depthStencil}) => [
		label, `${fragment?.targets?.map(t => t?.format).join('+') || 'depth'} ${depthStencil?.format ?? 'no depth'} x${multisample?.count ?? 1}`,
		`${vertex.buffers?.length ?? 0} buffers`
	].join(' | ');
	const add = (kind, name, ms) => list.push({kind, at: Math.round(performance.now()), ms: +ms.toFixed(1), name});

	GPUDevice.prototype.createRenderPipeline = function (d) {
		const name = describe(d), t = performance.now(), made = createRenderPipeline.call(this, d);

		add('now', name, performance.now() - t);

		return made;
	};
	GPUDevice.prototype.createRenderPipelineAsync = function (d) {
		// three.js empties the description once it has asked
		const name = describe(d), t = performance.now(), made = createRenderPipelineAsync.call(this, d);

		made.then(() => add('beside', name, performance.now() - t), () => {});

		return made;
	};
	GPUDevice.prototype.createShaderModule = function (d) {
		const t = performance.now(), made = createShaderModule.call(this, d);

		add('module', `${d.label} ${d.code.length} letters`, performance.now() - t);

		return made;
	};

	// writing the text of a shader is work of the page itself, and in a slow processor the longest part. PACE sets frameTiming
	const wait = setInterval(() => {
		const renderer = window.frameTiming?.renderer, nodes = renderer?._nodes;

		if (!nodes?._createNodeBuilder) {
			return;
		}

		clearInterval(wait);

		const {render} = renderer, create = nodes._createNodeBuilder;
		let depth = 0;

		renderer.render = function (...a) {
			depth++;

			try {
				return render.apply(this, a);
			} finally {
				depth--;
			}
		};
		nodes._createNodeBuilder = function (object, material) {
			const builder = create.call(this, object, material), {build} = builder;

			builder.build = function (...a) {
				const t = performance.now(), made = build.apply(this, a);

				add(depth ? 'text-now' : 'text-beside', `${object.object.name || object.object.type} | ${material.name || material.type}_${material.id}`, performance.now() - t);

				return made;
			};

			return builder;
		};
	}, 5);

	/** Shaders built inside a frame since the start: how many, how long the text of them took */
	window.pipelineSum = () => ['now', 'beside', 'text-now', 'text-beside'].map(kind => {
		const all = list.filter(one => one.kind === kind);

		return `${kind}: ${all.length}, ${Math.round(all.reduce((sum, {ms}) => sum + ms, 0))} ms, longest ${Math.max(0, ...all.map(({ms}) => ms))}`;
	}).join('; ');
	window.pipelineTable = () => list.map(({kind, at, ms, name}) => `${at} ${kind} ${ms} ms ${name}`).join('\n');
})();
