import type {GLBGeometry} from "~/app/objects/models/parseGLB";

/** Which of a model's materials take a shared surface, and what a vertex needs for that. No renderer in here */

export interface SurfaceAttributes {
	/** In metres, a pair per vertex: not the pair of the palette */
	uv: Float32Array;
	/** 1 where the surface is, 0 where the model stays as it was */
	mask: Float32Array;
}

type Routes = Record<string, {materials: string[]; surface: string}>;

/** What has passed review. Empty until the pictures and the meaning of each slot are approved (meshmoor#438) */
export const ApprovedRoutes: Routes = {};

/** Candidates, only drawn with made-up pictures behind `?pbr=test` */
export const PreviewRoutes: Routes = {
	water_tank: {materials: ['metal'], surface: 'test-steel'},
	water_tank_flat: {materials: ['metal'], surface: 'test-steel'},
	steelFloorFrame: {materials: ['paint'], surface: 'test-steel'},
	steelTop: {materials: ['paint'], surface: 'test-steel'}
};

/** `?pbr=test` draws the candidates, `?pbr=off` nothing; only the three.js engine has the shader */
export function getRoutes(search: string): Routes {
	const query = new URLSearchParams(search);

	return query.get('pbr') === 'test' && query.get('engine') !== 'old' ? PreviewRoutes : ApprovedRoutes;
}

/** For models without a UV of their own (a release list pinned before meshmoor#451 has two): flat from the side that a face looks to, a unit a metre. For previews only */
export function getBoxUV(position: Float32Array, normal: Float32Array): Float32Array {
	const uv = new Float32Array(position.length / 3 * 2);

	for (let i = 0; i < position.length / 3; i++) {
		const [x, y, z] = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
		const [nx, ny, nz] = [0, 1, 2].map(k => Math.abs(normal[i * 3 + k]));

		uv[i * 2] = nx > ny && nx > nz ? z : x;
		uv[i * 2 + 1] = ny >= nx && ny > nz ? z : -y;
	}

	return uv;
}

/** Undefined for a model with no route, or without any of the named materials: it is then drawn as before */
export function getSurfaceAttributes(name: string, model: GLBGeometry, routes: Routes): SurfaceAttributes | undefined {
	const route = routes[name];

	if (!route) {
		return undefined;
	}

	const mask = new Float32Array(model.position.length / 3);
	let found = false;

	for (const part of model.parts) {
		if (route.materials.includes(part.material.name)) {
			for (let i = part.start; i < part.start + part.count; i++) {
				mask[model.indices[i]] = 1;
				found = true;
			}
		}
	}

	if (!found) {
		return undefined;
	}

	const hasUV = model.uv.some(value => value !== 0);

	return {uv: hasUV ? model.uv : getBoxUV(model.position, model.normal), mask};
}
