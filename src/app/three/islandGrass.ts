import {smooth} from "~/app/three/grassLand";
import config from "~/resources/config.json";

// Grass on the slopes of the island of the scenery mode (#1455): `scenery.grass` of config.json. Elsewhere a slope belongs to the plants of the banks
// (grass.ts ends there), here both sides of the old street and of the temple are one. The ground under it is drawn by the same numbers in islandGround.ts

/**
 * slope: from here on it gets less, shorter and sparser, and there it ends. Rise per meter. short: how much of its height is left there.
 * lush: a slope is so much greener than level land, where people walk, and from which to which slope that comes. 0 to 1
 * bare: from here to there earth shows between it, on what is nearly a wall. aside: from here to there its picture is laid from the side, not from above
 */
export interface SlopeGrass {
	slope: number[];
	short: number;
	lush: number;
	lushFrom: number[];
	bare: number[];
	aside: number[];
}

export const IslandGrass: SlopeGrass = config.scenery.grass;

/** How much greener the ground is there than on level land: `getGrowth` and the shader are told the same */
export const getLush = (slope: number, {lush, lushFrom: [from, to]}: SlopeGrass = IslandGrass): number => lush * smooth(from, to, slope);

/** What is left of it on a slope: how much, and how tall. 0 to 1 each */
export function getSlopeShare(slope: number, {slope: [from, to], short}: SlopeGrass = IslandGrass): {density: number; scale: number} {
	const less = smooth(from, to, slope);

	return {density: 1 - less, scale: 1 - (1 - short) * less};
}
