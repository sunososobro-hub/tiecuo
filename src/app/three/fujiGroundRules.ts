import MathUtils from "~/lib/math/MathUtils";
import {FujiBounds, FujiSummit} from "~/lib/tile-processing/vector/providers/fuji";
import {noise} from "./groundSample";

/** Stretched meters, as in GroundHeights and snow.ts. The tree line is a visual approximation, not surveyed land cover. */
const stretch = MathUtils.getMercatorScaleFactor(FujiSummit.lat);
export const AlpineFrom = 1550 * stretch;
export const AlpineFull = 2600 * stretch;
export const AlpineRagged = 480 * stretch;
export const AlpineDistance = [340, 800] as const;
export const AlpineSlope = [0.24, 0.68] as const;
export const AlpinePatch = [220, 420] as const;
const summit = MathUtils.degrees2meters(FujiSummit.lat, FujiSummit.lon);
const sw = MathUtils.degrees2meters(FujiBounds.south, FujiBounds.west);
const ne = MathUtils.degrees2meters(FujiBounds.north, FujiBounds.east);
export const AlpineBounds = {south: sw.x - summit.x, west: sw.y - summit.y, north: ne.x - summit.x, east: ne.y - summit.y};

const smooth = (a: number, b: number, x: number): number => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** CPU match for ?debug. x/z absolute Mercator meters; distance from the camera horizontally. */
export function fujiAlpineShare(x: number, z: number, height: number, slope: number, distance: number, usage: number): number {
	const dx = x - summit.x;
	const dz = z - summit.y;
	if (dx <= AlpineBounds.south || dx >= AlpineBounds.north || dz <= AlpineBounds.west || dz >= AlpineBounds.east ||
		height <= AlpineFrom - 1.5 * AlpineRagged || distance <= AlpineDistance[0] || usage >= 0.12) {
		return 0;
	}

	const patch = noise(dx / AlpinePatch[0] + 17, dz / AlpinePatch[1] + 17);
	const roughHeight = height + (patch - 0.5) * AlpineRagged + smooth(...AlpineSlope, slope) * AlpineRagged;
	return smooth(AlpineFrom, AlpineFull, roughHeight) * smooth(...AlpineDistance, distance) * (1 - smooth(0.01, 0.12, usage));
}
