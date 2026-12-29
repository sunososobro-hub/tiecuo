/**
 * Things that differ only in their vertices are drawn after the first of them without asking anew what they look like (#598). For each mesh three.js
 * works out its numbers, compares its pictures and looks for its shader: 0.1 to 0.2 ms on a slow phone, for two hundred of them in every frame.
 * Signs, poles, houses across the street and the pages of the ground have all of that in common; what is left is to name their vertices and draw.
 * They stay meshes of their own, in the same order, so the picture is the same.
 * 自己寫 drawalike：partmoor 還沒有，別的 three.js WebGPU 遊戲也用得到，拿得到 partmoor 時搬過去
 */

interface Leader {
	renderObject: any;
	object: any;
	lightsNode: any;
	clippingContext: any;
	passId: string | null;
	layout: string;
}

/** What has been drawn in one pass so far */
interface Pass {
	renderId: number;
	leaders: Map<any, Leader[]>;
}

/** Stands for a RenderObject of three.js: its own vertices, everything else from the leader */
class Follower {
	public leader: any = null;
	public object: any = null;
	public drawRange: any = null;
	public group: any = null;
	public attributes: any = null;
	public attributesId: any = null;
	public vertexBuffers: any = null;
	public drawParams: any = null;

	public constructor(public readonly geometry: any, private readonly state: any) {
	}

	public get context(): any {
		return this.leader.context;
	}

	public get material(): any {
		return this.leader.material;
	}

	public get camera(): any {
		return this.leader.camera;
	}

	public get pipeline(): any {
		return this.leader.pipeline;
	}

	public getNodeBuilderState(): any {
		return this.state;
	}

	public getBindings(): any {
		return this.leader.getBindings();
	}

	public getAttributes(): any {
		return this.leader.getAttributes.call(this);
	}

	public getVertexBuffers(): any {
		return this.leader.getVertexBuffers.call(this);
	}

	public getDrawParameters(): any {
		return this.leader.getDrawParameters.call(this);
	}

	public getIndex(): any {
		return this.geometry.index;
	}

	public getIndirect(): any {
		return null;
	}
}

/** What meshes bring along in `userData` for their material: by these names they may look different */
const names: Set<string> = new Set();

export function tellApart(name: string): void {
	names.add(name);
}

function hasSamePictures(a: any, b: any): boolean {
	for (const name of names) {
		if (a.userData[name] !== b.userData[name]) {
			return false;
		}
	}

	return true;
}

/** This mesh may be drawn like another one of the same material. Its vertices never get other attributes, only other numbers */
export function allowAlike(mesh: any): void {
	mesh.userData.isAlike = true;
}

const layouts: WeakMap<any, string> = new WeakMap();

/** How the vertices lie in the memory: a part of the pipeline */
export function getLayout(geometry: any): string {
	if (!layouts.has(geometry)) {
		const attributes: [string, any][] = Object.entries(geometry.attributes);

		layouts.set(geometry, attributes.map(([name, {itemSize, normalized, offset = 0, data, array}]) => [
			name, itemSize, normalized, offset, data?.stride ?? 0,
			!!(geometry.attributes[name].isInstancedBufferAttribute || data?.isInstancedInterleavedBuffer),
			(data?.array ?? array).constructor.name
		].join()).sort().join(';'));
	}

	return layouts.get(geometry);
}

function isLike(leader: Leader, object: any, lightsNode: any, clippingContext: any, passId: string | null): boolean {
	return leader.lightsNode === lightsNode && leader.clippingContext === clippingContext && leader.passId === passId &&
		leader.object.receiveShadow === object.receiveShadow && hasSamePictures(leader.object, object) &&
		leader.layout === getLayout(object.geometry) && leader.object.matrixWorld.equals(object.matrixWorld);
}

/** Call once, after `await renderer.init()`. @returns false on WebGL2, or if three.js has changed inside (seen with r188) */
export function installDrawAlike(renderer: any): boolean {
	const {backend, _objects: objects, _nodes: nodes, _pipelines: pipelines, _geometries: geometries, _renderObjectDirect: drawOne} = renderer;

	if (
		!backend.isWebGPUBackend || typeof drawOne !== 'function' || typeof objects?.get !== 'function' ||
		typeof pipelines?.isReady !== 'function' || typeof geometries?.updateForRender !== 'function' || !nodes?.nodeFrame
	) {
		return false;
	}

	const passes: WeakMap<any, Pass> = new WeakMap();
	const followers: WeakMap<any, Map<any, Follower>> = new WeakMap();

	const getFollower = (geometry: any, state: any): Follower => {
		const known = followers.get(geometry) ?? new Map();

		followers.set(geometry, known);

		if (!known.has(state)) {
			known.set(state, new Follower(geometry, state));
		}

		return known.get(state);
	};

	renderer._renderObjectDirect = function (
		object: any, material: any, scene: any, camera: any, lightsNode: any, group: any, clippingContext: any, passId: string | null
	): void {
		const context = this._currentRenderContext;

		if (!object.userData.isAlike || group || this._currentRenderBundle || camera.isArrayCamera) {
			drawOne.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId);

			return;
		}

		const {renderId} = nodes.nodeFrame;
		let pass = passes.get(context);

		if (pass?.renderId !== renderId) {
			pass = {renderId, leaders: new Map()};
			passes.set(context, pass);
		}

		// in a shadow map everything has the material of the shadow, which borrows from this one
		const own = this._currentSourceMaterial ?? material;
		const leaders = pass.leaders.get(own) ?? [];
		const leader = leaders.find(one => isLike(one, object, lightsNode, clippingContext, passId));

		if (leader) {
			const {renderObject} = leader;
			const follower = getFollower(object.geometry, renderObject.getNodeBuilderState());

			follower.leader = renderObject;
			follower.object = object;
			follower.drawRange = object.geometry.drawRange;
			geometries.updateForRender(follower);
			backend.draw(follower, this.info);

			return;
		}

		drawOne.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId);

		const renderObject = objects.get(object, material, scene, camera, lightsNode, context, clippingContext, passId);

		if (pipelines.isReady(renderObject)) {
			leaders.push({renderObject, object, lightsNode, clippingContext, passId, layout: getLayout(object.geometry)});
			pass.leaders.set(own, leaders);
		}
	};

	return true;
}
