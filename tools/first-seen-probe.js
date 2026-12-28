// PROBE= of preview.mjs with PACE (#598): when each kind of thing is drawn for the first time, milliseconds since the page opened. EVAL='firstSeen()'.
// Anything that makes the town wait for its shaders shows here, not in the frame rate
(() => {
	const seen = {};
	let isOn = false;
	const look = () => {
		const backend = window.frameTiming?.renderer?.backend;

		if (backend && !isOn) {
			const {draw} = backend;

			isOn = true;
			backend.draw = function (renderObject, info) {
				const name = renderObject.object.name.replace(/[ \d].*/, '');

				if (name && !renderObject.material.isShadowPassMaterial) {
					seen[name] ??= Math.round(performance.now());
				}

				return draw.call(this, renderObject, info);
			};
		}

		if (!isOn) {
			requestAnimationFrame(look);
		}
	};

	requestAnimationFrame(look);
	window.firstSeen = () => JSON.stringify(seen);
})();
