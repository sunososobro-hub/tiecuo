import * as THREE from 'three/webgpu';
import {float, If, max, mix, renderGroup, select, smoothstep, step, uniform, vec2, vec3} from 'three/tsl';
import {getGroundPlace, groundNoise, groundTexture} from './groundNodes';
import {IslandGrass} from './islandGrass';
import {Island, isIslandShown, IslandScale, toIsland, toMap} from "~/lib/scenery/island";

// The slopes of the island of the scenery mode (#1194): green where the land is as steep as a stair, up to where rock begins for
// good, and no concrete holds them beside its roads. Their grass and earth are those of the whole map (#1455); what grows on them: islandGrass.ts. Everywhere else the ground stays as it is, and so do its shaders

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
/** Leaves seen from the side are greener than the grass of a plain from above: what its color is multiplied with */
const Turf = [0.97, 1.05, 0.68];

/** From the pivot */
const middle = uniform(new THREE.Vector2(1e7, 1e7)).setGroup(renderGroup);
const middleX = (Island.box.x0 + Island.box.x1) / 2;
const middleZ = (Island.box.z0 + Island.box.z1) / 2;

/** With every frame: the pivot moves with the camera */
export function placeIslandGround(pivot: {x: number; y: number}): void {
	const {x, z} = toMap(middleX, middleZ);

	middle.value.set(x - pivot.x, z - pivot.y);
}

/** What the shader of the ground is told about the island. Null in `meadow`: everywhere else, where the shader stays what it is letter for letter */
export interface IslandLook {
	/** What a slope counts for, how much of it the road beside it has changed, and how much of its rock can be seen */
	firm: any;
	wild: any;
	bare: any;
	meadow: null | {
		/** How much greener it is than the land of the map, for `getCloseLand`. 0 to 1 */
		lush: any;
		/** How much of the floor of a wood without trees yet is under grass */
		open: any;
		draw(land: any, soil: PartmoorSoilProfile, cover: any): {tint: any; aside: any; color: any};
	};
}

/** `place`: meters from the pivot, `at`: of the pattern; `slope`: rise per meter towards x and z */
export function getIslandGround(place: any, at: any, slope: any, height: any): IslandLook {
	if (!isIslandShown()) {
		return {firm: float(1), wild: float(1), bare: float(1), meadow: null};
	}

	const {lush, lushFrom, bare, aside} = IslandGrass;
	const isOn = step(place.distance(middle), Reach * IslandScale).toVar();
	const steep = slope.length().toVar();

	return {
		firm: isOn.mul(1 - Firm).oneMinus(),
		wild: isOn.oneMinus(),
		bare: isOn.mul(smoothstep(Overgrown[0], Overgrown[1], height).oneMinus()).mul(0.92).oneMinus(),
		meadow: {
			lush: isOn.mul(smoothstep(lushFrom[0], lushFrom[1], steep)).mul(lush).toVar(),
			open: isOn.mul(smoothstep(0.05, 0.22, steep)).mul(0.9),
			draw: (land, soil, cover) => drawSlope({land, soil, cover, at, slope, steep, height, isOn, bare, aside})
		}
	};
}

/**
 * The grass and the earth of partmoor's `groundSoil` lie on a slope as they do on the level, and that is right as long as it is no wall. `tint`: the light
 * and dark of tufts seen from the side. `aside`: how much it is a wall, where a picture laid from above would be pulled into stripes: `color` is there the
 * same grass and earth laid from the side, and the steeper, the more earth. sRGB
 */
function drawSlope({land, soil, cover, at, slope, steep, height, isOn, bare, aside}: Record<string, any>): {tint: any; aside: any; color: any} {
	// before any `If()`: how places change from pixel to pixel
	const sides = [getGroundPlace(vec2(at.y, height).toVar()), getGroundPlace(vec2(at.x, height).toVar())];
	const ragged = groundNoise(at.div(2.3).add(21)).toVar();
	const tufts = ragged.mul(0.45).add(groundNoise(at.div(0.7).add(13)).mul(0.55));
	const tint = mix(vec3(1), vec3(...Turf).mul(tufts.mul(0.6).add(0.7)), cover.mul(isOn));
	const amount = isOn.mul(smoothstep(aside[0], aside[1], steep.add(ragged.sub(0.5).mul(0.3)))).toVar();
	const color = vec3(0).toVar();

	If(amount.greaterThan(0), () => {
		// only one of the two is read, and the line between them is ragged: between blades nobody finds it
		const isX = slope.x.abs().greaterThan(slope.y.abs().mul(ragged.mul(0.6).add(0.7))).toVar();
		const pick = (name: 'at' | 'dx' | 'dy' | 'pixel'): any => select(isX, sides[0][name], sides[1][name]).toVar();
		const place = {at: pick('at'), dx: pick('dx'), dy: pick('dy'), pixel: pick('pixel')};
		const near = smoothstep(0.08, 0.6, place.pixel).oneMinus();
		const light = (layer: number, size: number, average: number): any =>
			mix(1, groundTexture(land, layer, place, size).rgb.dot(vec3(0.3, 0.6, 0.1)).div(average), near.mul(0.7));
		const clumps = groundNoise(place.at.div(0.9).add(5)).mul(0.6).add(ragged.mul(0.4));
		const open = smoothstep(bare[0], bare[1], steep.add(clumps.sub(0.5).mul(0.9)));
		const earth = mix(vec3(...soil.damp as number[]), vec3(...soil.dry as number[]), clumps).mul(light(soil.soilLayer, soil.soilSize, 0.35));
		const grass = mix(vec3(...soil.leaf as number[]), vec3(...soil.straw as number[]), ragged.mul(0.5)).mul(light(soil.bladeLayer, soil.bladeSize, 0.3)).mul(tint);

		color.assign(mix(earth, grass, max(cover, 0.6).mul(open.oneMinus())));
	});

	return {tint, aside: amount, color};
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
