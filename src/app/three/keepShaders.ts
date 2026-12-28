/** Shaders whose text is kept although nobody uses them just now. There are some eighty in the game; more would be a mistake somewhere */
const MostKept = 300;

/**
 * three.js throws a shader away with the last mesh that used it, and builds it again for the next one, in the middle of a frame: every door
 * that opened and every shop that came near did that (#598). Here a shader that has been built stays.
 * @returns how many are kept without anybody using them; null if three.js has changed inside, then all is as it comes
 */
export function keepShaders(renderer: any): (() => number) | null {
	const {_pipelines: pipelines, _nodes: nodes} = renderer;

	if (typeof pipelines?._releasePipeline !== 'function' || typeof pipelines._releaseProgram !== 'function' || !nodes?.nodeBuilderCache) {
		return null;
	}

	// they stay in the tables of three.js, which finds them there for the next mesh
	pipelines._releasePipeline = (): void => { /* kept */ };
	pipelines._releaseProgram = (): void => { /* kept */ };

	const kept: Set<object> = new Set();
	const forget = nodes.delete;

	nodes.delete = function (object: any): unknown {
		const state = object.isRenderObject ? this.get(object).nodeBuilderState : null;

		// One more user that never goes. What is not in the table was made for this one mesh, nobody can use it again;
		// that of a shadow is short, and there is one for nearly every piece of furniture
		if (state?.usedTimes === 1 && !object.material.isShadowPassMaterial && !kept.has(state) && kept.size < MostKept &&
			this.nodeBuilderCache.get(this.getForRenderCacheKey(object)) === state) {
			state.usedTimes++;
			kept.add(state);
		}

		return forget.call(this, object);
	};

	return () => kept.size;
}

/**
 * A mesh whose shader is not there yet is left out of the picture until it is, a few frames, instead of holding up everything (WebGPU).
 * Not those that cover the whole picture: without them there is none.
 * @returns whether it could be done
 */
export function buildShadersBeside(renderer: any): boolean {
	const {backend, _pipelines: pipelines} = renderer;

	if (!backend.isWebGPUBackend || typeof backend.createRenderPipeline !== 'function' || typeof pipelines?.isReady !== 'function') {
		return false;
	}

	const create = backend.createRenderPipeline;

	backend.createRenderPipeline = function (renderObject: any, promises: Promise<void>[] | null): void {
		create.call(this, renderObject, promises ?? (renderObject.object.isQuadMesh ? null : []));
	};

	return true;
}
