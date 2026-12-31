import * as THREE from 'three/webgpu';
import {isPhone} from "~/app/three/engineChoice";

/**
 * The land is the most expensive thing to paint, and in a town most of it lies under a road or a pavement: painted, then painted over (#948).
 * Here only its depth is drawn first, roads and fields leave a mark where they are seen, and the land is painted last, where there is no mark.
 * The picture is the same.
 * 自己寫 seenonce：要知道這個遊戲哪些網格是地、哪些貼在地上，partmoor 沒有同類零件
 */

/** `renderOrder` of the painted land: ground layers count from 2 */
const LandLast = 1000;
/** In the stencil buffer: something lies on the land here */
const Covered = 1;
/** The land has to pass the depth it has itself drawn, even if the two shaders round differently. Smallest steps of the depth */
const LandLift = -4;

/** WebGPU on phones, where the town is drawn straight to the screen. Computers have an own target for the dark corners, without marks.
 * Only asked for with `?seenonce=1` until a real phone has shown that it is faster: the marks take 5 MB (#948) */
export function canMark(renderer: any): boolean {
	return !!renderer.backend.isWebGPUBackend && isPhone() && renderer.reversedDepthBuffer && renderer.hasFeature('depth32float-stencil8') &&
		new URLSearchParams(location.search).get('seenonce') === '1';
}

/** What lies on the land leaves a mark. Before the first shader is built */
export function leaveMark(material: any): void {
	material.stencilWrite = true;
	material.stencilRef = Covered;
	material.stencilFunc = THREE.AlwaysStencilFunc;
	material.stencilZPass = THREE.ReplaceStencilOp;
}

/** @param land its mesh is painted last from now on @param position of its corners, without anything for the painting @returns the mesh that draws its depth */
export function paintLandLast(land: any, position: any): any {
	const {material, geometry, renderOrder} = land;
	const depth = new THREE.Mesh(geometry, new THREE.MeshBasicNodeMaterial({colorWrite: false, fog: false}));

	depth.name = 'land depth';
	depth.material.positionNode = position;
	depth.frustumCulled = false;
	depth.renderOrder = renderOrder;

	land.renderOrder = LandLast;
	material.depthWrite = false;
	material.polygonOffset = true;
	material.polygonOffsetFactor = 0;
	material.polygonOffsetUnits = LandLift;
	material.stencilWrite = true;
	material.stencilRef = Covered;
	material.stencilFunc = THREE.NotEqualStencilFunc;

	return depth;
}
