import * as TSL from 'three/tsl';
import {groundNoise} from './groundNodes';
import {fujiRegion} from './snow';
import {FujiAlpine} from './fujiGroundRules';

/** Forest gives way to volcanic gravel and exposed lava only on distant Fuji terrain.
 * Reuse the terrain shader's own named groundNoise so it never defines it twice.
 */
export function getFujiGround(place: any, height: any, slope: any, distance: any, usage: any, coarse: any): {amount: any; color: any} {
	const {near, offset} = fujiRegion(place);

	return Partmoor.groundAlpine(TSL, {at: offset, height, slope, distance, usage, coarse, enabled: near}, FujiAlpine, groundNoise);
}
