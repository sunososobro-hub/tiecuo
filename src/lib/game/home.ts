// Where the player's home is (#259). The home is kept with the game, a reload wakes up there, and a home
// that cannot be one (outside Taiwan and the part around Mount Fuji, where there is no map) is put back to where the game starts.

import MathUtils from "../math/MathUtils";
import {isInFuji} from "../tile-processing/vector/providers/fuji";

export interface Place {
	/** Map units */
	x: number;
	z: number;
}

/** A box around Taiwan and its islands, from Dongsha to Matsu */
export function isInTaiwan({x, z}: Place): boolean {
	const {lat, lon} = MathUtils.meters2degrees(x, z);

	return lat >= 20.5 && lat <= 26.5 && lon >= 116.5 && lon <= 122.5;
}

/** `place` when it can be a home, the start of the game otherwise */
export function asHome(place: Place, start: {lat: number; lon: number}): Place {
	const {lat, lon} = MathUtils.meters2degrees(place.x, place.z);

	if (isInTaiwan(place) || isInFuji(lat, lon)) {
		return {x: place.x, z: place.z};
	}

	const {x, y} = MathUtils.degrees2meters(start.lat, start.lon);

	return {x, z: y};
}
