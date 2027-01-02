import {float, mix, smoothstep, step, vec3} from 'three/tsl';
import {getGroundPlace, groundNoise, groundTexture} from './groundNodes';

// The land side of rivers, streams and ponds (#1085): wet mud, pebbles, weeds; a concrete wall in town.
// With the pictures of LandPictures

/** Layers of LandPictures */
const Concrete = 0;
const Soil = 2;
const Weeds = 4;
const Gravel = 6;
/** Meters of land along the water that the bank covers at most: LandReach of mapmoor's shores.ts */
const Reach = 6;
const WallWidth = 1.6;

export interface WaterBank {
	/** Meters to the water's edge as it is drawn, positive on water. Nature draws no straight lines, a wall does */
	line: any;
	/** In sRGB */
	color: any;
	roughness: any;
	/** Under 0.5 the ground below shows */
	cover: any;
	/** The concrete bed of a ditch, seen through its water. In sRGB */
	bed: any;
	/** 0 to 1: how much of the bed shows. Only in a ditch */
	bare: any;
}

/** @param narrow 0: a river, near 1: a rill. Its bank wanders less, or it would be a string of puddles (#1508) */
export function getWaterBank(land: any, at: any, shore: any, town: any, narrow: any): WaterBank {
	const place = getGroundPlace(at);
	const isTown = step(0.5, town);
	// `DitchFlag` of shoreNumbers.ts. A ditch has narrow walls and hardly any water (mapmoor#43)
	const isDitch = step(1.5, town).toVar();
	// `TrenchFlag`: the water at the bottom of one with a depth (#1156). It lies in the shade of real walls and reaches them
	const isTrench = step(2.5, town);
	const wobble = groundNoise(at.div(6.1).add(5)).sub(0.5).mul(1.4).add(groundNoise(at.div(1.7).add(21)).sub(0.5).mul(0.35));
	const line = shore.add(wobble.mul(isTown.oneMinus()).mul(narrow.mul(0.85).oneMinus())).toVar();
	const dry = line.negate().toVar();
	const fine = groundNoise(at.div(0.9).add(9)).mul(0.6).add(groundNoise(at.div(0.27).add(70)).mul(0.4)).toVar();
	const big = groundNoise(at.div(7.3).add(14)).mul(0.6).add(groundNoise(at.div(2.3).add(51)).mul(0.4)).toVar();

	// Stained and mossy up to the high water mark, then the bare top of the wall
	const concrete = groundTexture(land, Concrete, place, 3).rgb.toVar();
	const stain = smoothstep(0.1, 0.8, dry.add(fine.sub(0.5).mul(0.5))).oneMinus();
	const top = smoothstep(1.15, 1.25, dry);
	const wall = mix(mix(
		concrete.mul(mix(vec3(0.72), vec3(0.34, 0.37, 0.28), stain)).mul(smoothstep(0.95, 1.12, dry).mul(0.45).oneMinus()),
		concrete.mul(1.08), top
	), concrete.mul(mix(0.8, 1.04, fine)), isDitch);
	// The wall throws its shadow on the bed, moss grows below the water line, and the water runs down the middle
	const trickle = smoothstep(0.22, 0.36, line.add(fine.sub(0.5).mul(0.2)).add(big.sub(0.5).mul(0.12)));
	const bed = concrete.mul(mix(vec3(0.5, 0.5, 0.46), vec3(0.3, 0.34, 0.25), fine)).mul(mix(smoothstep(-0.02, 0.2, line).mul(0.65).add(0.35), 0.8, isTrench));

	// River mud is greyer than field soil
	const field = groundTexture(land, Soil, place, 2.7).rgb.toVar();
	const mud = mix(field, vec3(field.dot(vec3(0.35, 0.5, 0.15))).mul(vec3(1.12, 1.03, 0.86)), 0.7);
	const gravel = groundTexture(land, Gravel, place, 1.6).rgb;
	const weeds = groundTexture(land, Weeds, place, 2).rgb.mul(mix(vec3(0.85, 0.85, 0.7), vec3(1.5, 1.3, 1.05), fine.mul(0.6).add(big.mul(0.4))));
	const wet = smoothstep(0.2, 1.5, dry.add(fine.sub(0.5).mul(0.8))).oneMinus().toVar();
	const stones = smoothstep(0.32, 0.55, big).mul(smoothstep(2, 4, dry).oneMinus());
	const growth = smoothstep(0.9, 3.4, dry.add(big.sub(0.5).mul(3.5)));
	const natural = mix(mix(mud, gravel, stones), weeds, growth).mul(mix(vec3(1), vec3(0.72, 0.72, 0.68), wet));

	// Breaks up into tufts and crumbs instead of ending at a line
	const tufts = smoothstep(1.6, Reach - 1, dry.add(big.sub(0.5).mul(2.2))).oneMinus().add(fine.sub(0.5).mul(0.6));

	return {
		line,
		color: mix(natural, wall, isTown),
		roughness: mix(mix(float(0.92), 0.55, wet), mix(mix(float(0.8), 0.35, stain), 0.85, top), isTown),
		cover: mix(tufts, step(dry, WallWidth), isTown),
		bed,
		// Over a meter from the walls of a channel one sees no bed: the water there is deep (mapmoor#171)
		bare: isDitch.mul(mix(trickle.mul(0.45).oneMinus(), trickle.mul(0.15).add(0.4), isTrench)).mul(smoothstep(0.7, 1.3, line).oneMinus())
	};
}

/**
 * The walls and the bed of a ditch (#1156): bare at the rim, streaked and mossy down to the water. Color in sRGB
 * @param depth meters below the land; the mouth of a pipe has far more (`ShoreMarks.pipe` of mapmoor) and is black
 */
export function getTrenchConcrete(concrete: any, at: any, depth: any): any {
	const fine = groundNoise(at.div(0.5).add(9)).mul(0.6).add(groundNoise(at.div(0.13).add(70)).mul(0.4)).toVar();
	const damp = smoothstep(0.12, 0.6, depth.add(fine.sub(0.5).mul(0.5)));

	// Old concrete is grey, and little of the sky is seen from down there
	const grey = mix(concrete, vec3(concrete.dot(vec3(0.3, 0.6, 0.1))), 0.6);
	const shade = mix(1, 0.62, smoothstep(0, 0.7, depth)).mul(step(50, depth).mul(0.95).oneMinus());

	return grey.mul(shade).mul(mix(vec3(fine.mul(0.2).add(0.86)), mix(vec3(0.6, 0.61, 0.55), vec3(0.42, 0.5, 0.34), fine), damp));
}
