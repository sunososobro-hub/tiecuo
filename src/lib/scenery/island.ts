// The made-up island of the scenery mode (#1031), 7 km east of 小琉球: where it lies and whether it is there at all.
// Its files are cut by tools/map/island, where project.mjs has the same numbers. Its heights are extra land of mapmoor
// (app/terrain/islandLand.ts). What is asked for before mapmoor has come is worked out here as it does; island.test.ts compares

const World = 40075016.68;
/** The peak: its own meters (x to the east, z to the south) and its place on the map */
const Origin = {x: 60, z: -950, lat: 22.36, lon: 120.44};
/** Its own meters: the land and 400 m of sea around it. Outside of this everything comes from where it always did */
export const IslandBox = {x0: -1690, x1: 1380, z0: -2380, z1: 652};

/** For `createExtraLand` of mapmoor */
export const Island = {origin: Origin, box: IslandBox};

const Rad = Math.PI / 180;
/** Mercator meters in a meter, the same all over the island to 1 in 10,000 */
export const IslandScale = 1 / Math.cos(Origin.lat * Rad);
const Peak = {x: Math.asinh(Math.tan(Origin.lat * Rad)) / Math.PI * World / 2, z: Origin.lon / 360 * World};

/**
 * The same upwards, for what has to fit the ground as it is drawn: that takes one number for a whole tile of heights, the one of its
 * north edge (`GroundHeights`). 0.35 m on the top of the mountain. All of the mountain lies in one such tile
 */
export const IslandRise = ((): number => {
	const size = World / 2 ** 12;
	const north = Math.ceil(Peak.x / size) * size;

	return Math.cosh(north / World * Math.PI * 2);
})();

/** From its own meters to those of the map: Mercator, x to the north and z to the east */
export const toMap = (x: number, z: number): {x: number; z: number} => (
	{x: Peak.x - (z - Origin.z) * IslandScale, z: Peak.z + (x - Origin.x) * IslandScale}
);

export const toIsland = (x: number, z: number): {x: number; z: number} => (
	{x: (z - Peak.z) / IslandScale + Origin.x, z: (Peak.x - x) / IslandScale + Origin.z}
);

export function toDegrees(x: number, z: number): {lat: number; lon: number} {
	const at = toMap(x, z);

	return {lat: Math.atan(Math.sinh(at.x / World * Math.PI * 2)) / Rad, lon: at.z / World * 360};
}

/** What the cover says instead of the name of the game: whoever comes by a link to the island sees nothing of the dead */
export const IslandName = '綠島';

/** On the quay at its south end, looking out over the harbor */
export const IslandStart = {...toDegrees(72.5, 108), yaw: 90};

const [NorthWest, SouthEast] = [toMap(IslandBox.x0, IslandBox.z0), toMap(IslandBox.x1, IslandBox.z1)];

/** Whether a tile touches the box. The files have those tiles whole */
export function isOnIslandTile(x: number, y: number, zoom: number): boolean {
	const size = World / 2 ** zoom;
	const [west, north] = [x * size - World / 2, World / 2 - y * size];

	return west + size > NorthWest.z && west < SouthEast.z && north > SouthEast.x && north - size < NorthWest.x;
}

/** The map has it from this zoom on; farther away a tile holds the coast of Taiwan too, and that one stays */
const LeastMapZoom = 13;

export const hasIslandMap = (x: number, y: number, zoom: number): boolean => shown && zoom >= LeastMapZoom && isOnIslandTile(x, y, zoom);

let shown = false;

/** Only the scenery mode has the island. Once for a page (and for each of its workers), before the first tile is asked for */
export function showIsland(value: boolean): void {
	shown = value;
}

export const isIslandShown = (): boolean => shown;

/**
 * `?mode=relax` in the address: straight to the scenery, past the home page. `?mode=dive` is the old address of the
 * beach of 綠島 (#1208), which is where the scenery begins now (#1248): links and kept tabs with it lead there too
 */
export const wantsIsland = (search: string): boolean => ['relax', 'dive'].includes(new URLSearchParams(search).get('mode'));

/** The address of the island, with whatever else was asked for in this one */
export function islandSearch(search: string): string {
	const query = new URLSearchParams(search);

	query.set('mode', 'relax');
	return `?${query}`;
}

/** The address of the other games. One that asks for no scenery is left letter for letter */
export function offIslandSearch(search: string): string {
	if (!wantsIsland(search)) {
		return search;
	}

	const query = new URLSearchParams(search);

	query.delete('mode');
	return String(query) && `?${query}`;
}
