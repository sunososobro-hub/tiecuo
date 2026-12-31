// Where the island of the scenery mode lies (#1031). Its own meters, x to the east and z to the south, against Web Mercator.
// The site has the same numbers in src/lib/scenery/island.ts; change both.
export const Origin = {x: 60, z: -950, lat: 22.36, lon: 120.44};      // the peak, 7 km east of 小琉球
export const World = 40075016.68;
/** Its own meters: the land and 400 m of sea around it */
export const Box = {x0: -1690, x1: 1380, z0: -2380, z1: 652};
/** 0 in the island's own heights is not the sea */
export const SeaLevel = -4;

const rad = Math.PI / 180;
/** Mercator meters in a meter. The island is 2 km long: the same everywhere on it to 1 in 10,000 */
export const Scale = 1 / Math.cos(Origin.lat * rad);
const Peak = [Origin.lon / 360 * World, Math.asinh(Math.tan(Origin.lat * rad)) / Math.PI * World / 2];

/** To places in the world from 0 to 1, y to the south as in tiles */
export const toWorld = (x, z) => [
	0.5 + (Peak[0] + (x - Origin.x) * Scale) / World,
	0.5 - (Peak[1] - (z - Origin.z) * Scale) / World
];
export const toLocal = (u, v) => [
	((u - 0.5) * World - Peak[0]) / Scale + Origin.x,
	((v - 0.5) * World + Peak[1]) / Scale + Origin.z
];

/** All tiles of a zoom that touch the box */
export function* tilesOf(zoom) {
	const [west, north] = toWorld(Box.x0, Box.z0).map(v => Math.floor(v * 2 ** zoom));
	const [east, south] = toWorld(Box.x1, Box.z1).map(v => Math.floor(v * 2 ** zoom));

	for (let y = north; y <= south; y++) {
		for (let x = west; x <= east; x++) yield [zoom, x, y];
	}
}
