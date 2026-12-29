import '../../../partmoor/ground.js';
import MathUtils from "~/lib/math/MathUtils";
import {FujiBounds, FujiSummit} from "~/lib/tile-processing/vector/providers/fuji";

/** Stretched meters, as in GroundHeights and snow.ts. The tree line is a visual approximation, not surveyed land cover. */
const stretch = MathUtils.getMercatorScaleFactor(FujiSummit.lat);
const summit = MathUtils.degrees2meters(FujiSummit.lat, FujiSummit.lon);
const sw = MathUtils.degrees2meters(FujiBounds.south, FujiBounds.west);
const ne = MathUtils.degrees2meters(FujiBounds.north, FujiBounds.east);

/** Only this map's geography, palette and scale. Partmoor owns the blend. */
export const FujiAlpine: PartmoorAlpineProfile = {
	heightRange: [1550 * stretch, 2600 * stretch],
	raggedHeight: 480 * stretch,
	distanceRange: [340, 800],
	slopeRange: [0.24, 0.68],
	patchSize: [220, 420],
	patchOffset: 17,
	usageRange: [0.01, 0.12],
	bounds: [sw.x - summit.x, sw.y - summit.y, ne.x - summit.x, ne.y - summit.y],
	gentleColors: [[0.29, 0.235, 0.195], [0.40, 0.355, 0.315]],
	steepColors: [[0.24, 0.235, 0.23], [0.37, 0.355, 0.33]],
	brightnessRange: [0.72, 1.28],
	brightnessMix: 0.48
};

/** CPU match for ?debug. x/z absolute Mercator meters; distance from the camera horizontally. */
export function fujiAlpineShare(x: number, z: number, height: number, slope: number, distance: number, usage: number): number {
	return Partmoor.groundAlpineShare({at: [x - summit.x, z - summit.y], height, slope, distance, usage}, FujiAlpine);
}
