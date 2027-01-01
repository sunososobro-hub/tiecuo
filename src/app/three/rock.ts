import '../../../partmoor/ground.js';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {float, If, mix, renderGroup, smoothstep, uniform, vec3} from 'three/tsl';
import MathUtils from "~/lib/math/MathUtils";
import {getHighGround, HighGround, Regions} from "~/lib/game/highGround";
import {groundNoise, GroundPlace} from "~/app/three/groundNodes";
import {getStretch} from "~/app/three/SnowCover";

/**
 * Above the woods gravel and bare rock show (#722, all over the map since #1292). Partmoor owns the blend, the palette and the
 * scale of the patches are ours. The heights are those of Mount Fuji, in meters: elsewhere a place is asked for at the height
 * that lies as far between `HighGround.rock` of its region. A visual approximation, not surveyed land cover
 */
export const RockProfile: PartmoorAlpineProfile = {
	heightRange: Regions.fuji.rock,
	raggedHeight: 480,
	// Close by as well: always beyond it
	distanceRange: [0, 1],
	slopeRange: [0.24, 0.68],
	patchSize: [220, 420],
	patchOffset: 17,
	usageRange: [0.01, 0.12],
	gentleColors: [[0.29, 0.235, 0.195], [0.40, 0.355, 0.315]],
	steepColors: [[0.24, 0.235, 0.23], [0.37, 0.355, 0.33]],
	brightnessRange: [0.72, 1.28],
	brightnessMix: 0.48
};
const Away = 2;
/** Light and dark of the rock: how large, meters, and how much */
const Rubble = [[41, 0.7], [13, 0.6], [4.3, 0.5]];

/** From stretched meters in that region to the heights of the profile: times the first, plus the second */
function getRise({rock: [from, full]}: HighGround, stretch: number): [number, number] {
	const [profileFrom, profileFull] = RockProfile.heightRange;
	const scale = (profileFull - profileFrom) / (full - from);

	return [scale / stretch, profileFrom - from * scale];
}

const getSummit = ({summit: [lat, lon]}: HighGround): {x: number; y: number} => MathUtils.degrees2meters(lat, lon);

const rise = uniform(new THREE.Vector2(0, 0)).setGroup(renderGroup);
/** From the pivot */
const summit = uniform(new THREE.Vector2()).setGroup(renderGroup);

export function updateRock(pivot: {x: number; y: number}): void {
	const region = getHighGround(pivot.x);
	const {x, y} = getSummit(region);

	rise.value.set(...getRise(region, getStretch(pivot.x)));
	summit.value.set(x - pivot.x, y - pivot.y);
}

/**
 * Inside `Fn`. place: from the pivot, height: stretched meters, slope: rise per meter, coarse: how light the soil is there.
 * Color in sRGB; `bump` is the one of the soil, as far off as it can be seen
 */
export function getRock(
	place: any, {at, pixel}: GroundPlace, height: any, slope: any, usage: any, coarse: any, soilBump: any
): {amount: any; color: any; bump: any} {
	const level = height.mul(rise.x).add(rise.y).toVar();
	const light = float(coarse).toVar();
	const bump = vec3(soilBump).toVar();

	If(level.greaterThan(RockProfile.heightRange[0] - 1.5 * RockProfile.raggedHeight), () => {
		// From the next slope the picture of the soil is a pattern of squares: there rubble and ledges make the light and the dark
		const away = smoothstep(0.25, 1, pixel);
		const rubble = Rubble.map(([size, share], i) =>
			groundNoise(at.div(size).add(i * 23 + 3)).sub(0.5).mul(share).mul(smoothstep(size * 0.25, size * 0.8, pixel).oneMinus())
		).reduce((sum, part) => sum.add(part));

		light.assign(mix(light, rubble.add(1), away));
		bump.assign(mix(bump, vec3(0.5, 0.5, 1), away));
	});

	return {
		...Partmoor.groundAlpine(TSL, {at: place.sub(summit), height: level, slope, distance: float(Away), usage, coarse: light}, RockProfile, groundNoise),
		bump
	};
}

/** The same for single places. x, z: Mercator meters, height: stretched meters */
export function getRockShare(x: number, z: number, height: number, slope: number, usage: number = 0): number {
	const region = getHighGround(x);
	const {x: north, y: east} = getSummit(region);
	const [scale, shift] = getRise(region, getStretch(x));

	return Partmoor.groundAlpineShare({at: [x - north, z - east], height: height * scale + shift, slope, distance: Away, usage}, RockProfile);
}
