import * as summit from "~/resources/reserved/town/summit.json";
import * as land from "~/resources/reserved/town/land.json";
import {IslandScale, toIsland, toMap} from "~/lib/scenery/island";

// The town of the island (#1194), one area after another: what stands in it, what of it can be stood on and what is in the
// way. All numbers are in src/resources/reserved/town, in the island's own meters: x to the east, y above the sea, z to the south

/** Something that can be stood on. `y1`: it slopes, from `y` at the lesser z (or x, `along`) to that at the greater */
export interface Floor {
	x0: number;
	x1: number;
	z0: number;
	z1: number;
	y: number;
	y1?: number;
	along?: string;
}

export interface Area {
	/** What it takes up: x0, z0, x1, z1 */
	box: number[];
	/** `far`: what is seen from afar. `near`: what is small or inside */
	files: {far: string; near: string};
	/** Things of the library by their name in `modelSlots.json`, each one x, y, z, turn, scale and, if it is another, the scale of its width */
	props: Record<string, number[][]>;
	floors: Floor[];
	/** What is in the way, upright: x0, z0, x1, z1, from what height and to what; or for a round one x, z, radius and those two */
	solids: number[][];
}

export const Areas: Area[] = [summit as unknown as Area];

const Corners = 8;
/** Mercator meters around the world */
const World = 40075016.68;

/** How far a place is from the box of an area, along the ground. Meters, 0 in it */
export const getDistance = ({box: [x0, z0, x1, z1]}: Area, x: number, z: number): number => (
	Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1))
);

/** The highest floor at a place, or null */
export function getFloor(area: Area, x: number, z: number): number | null {
	let found: number = null;

	for (const floor of area.floors) {
		const {x0, x1, z0, z1, y, y1, along} = floor;

		if (x < x0 || x > x1 || z < z0 || z > z1) {
			continue;
		}

		const share = along === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0);
		const height = y1 === undefined ? y : y + (y1 - y) * share;

		found = found === null ? height : Math.max(found, height);
	}

	return found;
}

/** Upright walls around all solids of an area, as triangles in Mercator meters around `center` of the map */
export function getWalls(area: Area, center: {x: number; z: number}): number[] {
	const positions: number[] = [];

	for (const solid of area.solids) {
		const [bottom, top] = solid.slice(-2).map(height => height * IslandScale);
		const [x0, z0, x1, z1] = solid;
		const ring = (solid.length === 5 ?
			Array.from({length: Corners}, (_, i) => [
				x0 + Math.cos(i / Corners * Math.PI * 2) * x1, z0 + Math.sin(i / Corners * Math.PI * 2) * x1
			]) :
			[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]).map(([x, z]) => toMap(x, z));

		ring.forEach(({x, z}, i) => {
			const next = ring[(i + 1) % ring.length];
			const [ax, az, bx, bz] = [x - center.x, z - center.z, next.x - center.x, next.z - center.z];

			positions.push(ax, bottom, az, bx, bottom, bz, bx, top, bz, ax, bottom, az, bx, top, bz, ax, top, az);
		});
	}

	return positions;
}

export const LandFile = land.file;

/** Whether a tile of zoom 16 has some of the land */
export function isLandOnTile(x: number, y: number): boolean {
	const size = World / 2 ** 16;
	const [west, north] = [x * size - World / 2, World / 2 - y * size];
	const first = toMap(land.x0, land.z0);
	const last = toMap(land.x0 + (land.columns - 1) * land.step, land.z0 + (land.rows - 1) * land.step);

	return west + size > first.z && west < last.z && north > last.x && north - size < first.x;
}

/** From the file of the land: centimeters, rows from north to south. Gives the height under a place of the map, or null beyond it */
export function readLand(file: ArrayBuffer): (x: number, z: number) => number | null {
	const heights = new Int16Array(file);
	const {x0, z0, step, columns, rows} = land;

	if (heights.length !== columns * rows) {
		throw new Error(`The land has ${heights.length} heights instead of ${columns * rows}`);
	}

	return (mapX, mapZ) => {
		const at = toIsland(mapX, mapZ);
		const [column, row] = [(at.x - x0) / step, (at.z - z0) / step];

		if (!(column >= 0 && row >= 0 && column < columns - 1 && row < rows - 1)) {
			return null;
		}

		const [i, j] = [Math.floor(column), Math.floor(row)];
		const [u, v] = [column - i, row - j];
		const first = j * columns + i;
		const north = heights[first] * (1 - u) + heights[first + 1] * u;
		const south = heights[first + columns] * (1 - u) + heights[first + columns + 1] * u;

		return (north * (1 - v) + south * v) / 100;
	};
}
