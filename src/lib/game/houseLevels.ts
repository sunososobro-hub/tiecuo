import * as data from "./island.json";

// How many storeys the houses of a place get that the map says nothing about (#1189). Where the map has levels or a
// height, those are kept; elsewhere in Taiwan mapmoor's own 2 to 4

const GreenIsland = data as unknown as {south: number; north: number; west: number; east: number};

/** `hooks.getHouseLevels` of the map code: of the middle of a tile, nothing outside 綠島 */
export default function getHouseLevels(lat: number, lon: number): {houseLevels?: [number, number]; mostUpperFloors?: number} {
	const {south, north, west, east} = GreenIsland;

	return lat > south && lat < north && lon > west && lon < east ? {houseLevels: [2, 3], mostUpperFloors: 2} : {};
}
