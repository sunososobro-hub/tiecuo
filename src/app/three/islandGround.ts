import * as THREE from 'three/webgpu';
import {float, mix, renderGroup, smoothstep, step, uniform, vec3} from 'three/tsl';
import {groundNoise} from './groundNodes';
import {Island, isIslandShown, IslandScale, toIsland, toMap} from "~/lib/scenery/island";

// The slopes of the island of the scenery mode (#1194): green where the land is as steep as a stair, up to where rock begins for
// good, and no concrete holds them beside its roads. Everywhere else the ground stays as it is, and so do its shaders

/** From its middle to its farthest shore. Meters */
const Reach = 1800;
/** A slope there counts as so much of one in Taiwan: bare rock begins at 1.3 meters of rise per meter in the place of 0.75 */
const Firm = 0.58;
/** For the rocks that stand out of it, see bankFaces.ts. Rise per meter */
const IslandSteep = [1.7, 2.2];

/** From the pivot */
const middle = uniform(new THREE.Vector2(1e7, 1e7)).setGroup(renderGroup);
const middleX = (Island.box.x0 + Island.box.x1) / 2;
const middleZ = (Island.box.z0 + Island.box.z1) / 2;

/** With every frame: the pivot moves with the camera */
export function placeIslandGround(pivot: {x: number; y: number}): void {
	const {x, z} = toMap(middleX, middleZ);

	middle.value.set(x - pivot.x, z - pivot.y);
}

/**
 * For the shader of the ground: what a slope counts for, how much of it the road beside it has changed, and the grass on it, in the
 * place of the dark earth of Taiwan's banks. `place`: meters from the pivot, `at`: of the pattern; `slope`: rise per meter. Color in sRGB
 */
export function getIslandGround(place: any, at: any, slope: any): {firm: any; wild: any; meadow: {color: any; amount: any}} {
	if (!isIslandShown()) {
		return {firm: float(1), wild: float(1), meadow: null};
	}

	const isOn = step(place.distance(middle), Reach * IslandScale).toVar();

	const light = groundNoise(at.div(23).add(7)).mul(0.5).add(groundNoise(at.div(3.1).add(21)).mul(0.3)).add(groundNoise(at.div(0.7).add(13)).mul(0.2));

	return {
		firm: isOn.mul(1 - Firm).oneMinus(),
		wild: isOn.oneMinus(),
		meadow: {color: mix(vec3(0.27, 0.36, 0.14), vec3(0.47, 0.53, 0.25), light), amount: isOn.mul(smoothstep(0.05, 0.22, slope)).mul(0.85)}
	};
}

/** From which slope on rocks stand out of the ground, and from which there is nothing else. Undefined: as everywhere. Mercator meters */
export function getIslandSteep(x: number, z: number): number[] | undefined {
	if (!isIslandShown()) {
		return undefined;
	}

	const at = toIsland(x, z);

	return Math.hypot(at.x - middleX, at.z - middleZ) < Reach ? IslandSteep : undefined;
}
