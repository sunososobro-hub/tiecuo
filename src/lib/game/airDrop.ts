// A tap on the big map of 綠島 drops the player there from the air (#904): where was tapped, and the fall. Pure numbers
// 自己寫 air drop：partmoor 沒有大地圖點選和空降的零件
import {Island} from "./island";

export const Drop = {
	/** Metres above the ground where the fall begins */
	height: 40,
	/** Metres per second at the start, and gained each second: about 1.4 s in all */
	speed: 8,
	gravity: 25,
	/** How far the knees give on landing, metres */
	dip: 0.55,
	/** A tap this many squares of `Island.land` out at sea still counts as the coast */
	reach: 3
};


export interface Falling {
	height: number;
	speed: number;
}

export const startFall = (): Falling => ({height: Drop.height, speed: Drop.speed});

/** One step down. True on the ground */
export function stepFall(fall: Falling, seconds: number): boolean {
	fall.height = Math.max(0, fall.height - (fall.speed + Drop.gravity * seconds / 2) * seconds);
	fall.speed += Drop.gravity * seconds;

	return fall.height === 0;
}

/** The place on the island of a point of the map, as shares of its width and height, or null out at sea and off it */
export function placeOfTap(u: number, v: number, land: string[] = Island.land): {lat: number; lon: number} | null {
	if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) {
		return null;
	}

	const lat = Island.north - v * (Island.north - Island.south);
	const lon = Island.west + u * (Island.east - Island.west);
	const [c, r] = [u * land[0].length, v * land.length];
	const isLand = (col: number, row: number): boolean => (land[row]?.[col] ?? ' ') !== ' ';

	if (isLand(Math.floor(c), Math.floor(r))) {
		return {lat, lon};
	}

	// the nearest land square around
	let best: [number, number] = null;
	let far: number = Drop.reach;

	for (let row = Math.floor(r) - Drop.reach; row <= r + Drop.reach; row++) {
		for (let col = Math.floor(c) - Drop.reach; col <= c + Drop.reach; col++) {
			const distance = Math.hypot(col + 0.5 - c, row + 0.5 - r);

			if (distance <= far && isLand(col, row)) {
				far = distance;
				best = [col, row];
			}
		}
	}

	return best && {
		lat: Island.north - (best[1] + 0.5) / land.length * (Island.north - Island.south),
		lon: Island.west + (best[0] + 0.5) / land[0].length * (Island.east - Island.west)
	};
}

/**
 * Where on the picture a finger is, as shares of it, when it is shown with `object-fit: contain` in `box`: the picture of
 * `width` x `height` is scaled to fit and centred. Shares outside 0..1 are the empty bands. On a turned phone both the
 * finger and the box are given as the turned picture has them (`app/sideways/turn`)
 */
export function shareOfTap(
	x: number, y: number, box: {left: number; top: number; width: number; height: number}, width: number, height: number
): [number, number] {
	const scale = Math.min(box.width / width, box.height / height);

	return [
		(x - box.left - (box.width - width * scale) / 2) / (width * scale),
		(y - box.top - (box.height - height * scale) / 2) / (height * scale)
	];
}

