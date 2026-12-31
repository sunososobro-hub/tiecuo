import * as TSL from 'three/tsl';
import '../../../partmoor/water.js';
import {groundNoise} from "~/app/three/groundNodes";

// The drawing is partmoor's (`flowWaterNodes`, #1086): here only what the map's mesh carries is handed to it
const {attribute, varying} = TSL;

let nodes: ReturnType<typeof Partmoor.flowWaterNodes>;
const water = (): typeof nodes => nodes ??= Partmoor.flowWaterNodes(TSL, {groundNoise});

/** `getWaterSurface` far from any shore, where nothing flows: goes on without a seam where that ends */
export function getOpenSea(picture: any, at: any, time: any, strength: any): {color: any; roughness: any; normal: any} {
	return water().openSea({picture, at, time, strength});
}

/** All water of the map: still ripples, and the current of a river. The bank is still grass */
export function getWaterSurface(picture: any, at: any, shore: any, time: any, strength: any): {color: any; roughness: any; normal: any} {
	// Bytes, 128 for 0: see packGround. xy the way it runs, z how steeply
	const flow = varying(attribute('flow', 'vec4').mul(255).sub(128).div(127)).toVar();
	const {color, roughness, normal} = water().surface({picture, at, time, strength, shore, flow: flow.xy, slope: flow.z});

	return {color, roughness, normal};
}
