import * as THREE from 'three/webgpu';
import {float, mix, renderGroup, smoothstep, step, uniform, vec2, vec3} from 'three/tsl';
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
/** Around the town and the river at the foot of the mountain even what is as steep as a wall is overgrown, up to this height. Map units */
const Overgrown = [45, 75];
/** South of this the town lies. Meters of the island */
const TownFrom = -100;
const NoRock = [90, 100];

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
 * For the shader of the ground: what a slope counts for, how much of it the road beside it has changed, how much of its rock can be
 * seen, and the grass on it, in the place of the dark earth of Taiwan's banks. `place`: meters from the pivot, `at`: of the pattern;
 * `slope`: rise per meter. Color in sRGB. `smooth`: where the bumps of a picture laid from above would be stripes
 */
export function getIslandGround(place: any, at: any, slope: any, height: any): {firm: any; wild: any; bare: any; meadow: {color: any; amount: any; smooth: any}} {
	if (!isIslandShown()) {
		return {firm: float(1), wild: float(1), bare: float(1), meadow: null};
	}

	const isOn = step(place.distance(middle), Reach * IslandScale).toVar();

	// slanted with the height: laid from above only it would be pulled into stripes on a wall
	const on = at.add(vec2(height, height.mul(-0.7))).toVar();
	const light = groundNoise(at.div(23).add(7)).mul(0.5).add(groundNoise(on.div(3.1).add(21)).mul(0.3)).add(groundNoise(on.div(0.7).add(13)).mul(0.2));

	return {
		firm: isOn.mul(1 - Firm).oneMinus(),
		wild: isOn.oneMinus(),
		bare: isOn.mul(smoothstep(Overgrown[0], Overgrown[1], height).oneMinus()).mul(0.92).oneMinus(),
		meadow: {
			color: mix(vec3(0.22, 0.34, 0.12), vec3(0.41, 0.5, 0.22), light),
			amount: isOn.mul(smoothstep(0.05, 0.22, slope)).mul(0.9),
			smooth: isOn.mul(smoothstep(0.6, 1.1, slope))
		}
	};
}

const isNear = ({x, z}: {x: number; z: number}): boolean => Math.hypot(x - middleX, z - middleZ) < Reach;

/** Whether a place is on the island, whose land is known finer than any other. Mercator meters */
export const isIslandGround = (x: number, z: number): boolean => isIslandShown() && isNear(toIsland(x, z));

/** From which slope on rocks stand out of the ground, and from which there is nothing else. Undefined: as everywhere. Mercator meters */
export function getIslandSteep(x: number, z: number): number[] | undefined {
	if (!isIslandShown()) {
		return undefined;
	}

	const at = toIsland(x, z);

	return !isNear(at) ? undefined : at.z > TownFrom ? NoRock : IslandSteep;
}
