import * as summit from "~/resources/reserved/town/summit.json";
import * as street from "~/resources/reserved/town/street.json";
import * as river from "~/resources/reserved/town/river.json";
import * as harbor from "~/resources/reserved/town/harbor.json";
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

/** Water that stands above the sea */
export interface TownWater {
	/** From its spring down to the sea, each one x, z, half its width, its level and, where no wall holds it, how far its bank slopes */
	line: number[][];
	/** Sheets of water: `wide` at the top and at the bottom, `turn` 0 falls towards the south */
	falls: {x: number; z: number; top: number; bottom: number; wide: number[]; turn: number}[];
	/** Where a road crosses it: the land goes on under the deck, sloping from `y0` at `z0` to `y1` */
	dams?: {x0: number; x1: number; z0: number; z1: number; y0: number; y1: number}[];
}

export interface Area {
	/** What it takes up: x0, z0, x1, z1 */
	box: number[];
	/** `far`: what is seen from afar. `near`: what is small or inside */
	files: {far: string; near: string};
	/**
	 * Things of the library by their name in `modelSlots.json`, each one x, y, z, turn, scale and, if they are others, the scale of
	 * its width and of its depth
	 */
	props: Record<string, number[][]>;
	/** Those of them which are as big as a house: they are seen from afar, with `files.far` */
	big?: string[];
	/** Trees: a file of their places (`readWood`), so many of each kind */
	wood?: {file: string; kinds: Record<string, number>};
	water?: TownWater;
	/** The land keeps below its paving only as it is drawn, not in each number of its file: a path may run right above another */
	isExact?: boolean;
	/** Parts of a model which are not drawn: by its name, a pattern for the names of its nodes */
	leaveOut?: Record<string, string>;
	floors: Floor[];
	/** Where the ground is paved unevenly: a file of heights in centimeters (int16), rows from north to south */
	paved?: {file: string; x0: number; z0: number; step: number; columns: number; rows: number};
	/**
	 * What is in the way, upright, each one from a height (second to last) to another (last): x0, z0, x1, z1; or for a round one
	 * x, z, radius; or for a turned one its four corners
	 */
	solids: number[][];
}

export const Areas: Area[] = [summit, street, river, harbor] as unknown as Area[];

const Corners = 8;
/** Mercator meters around the world */
const World = 40075016.68;
/** In a file of heights: nothing is paved there */
const Nowhere = -32768;

const paving: WeakMap<Area, Int16Array> = new WeakMap();

/** From the file of `area.paved`. Without it the paving cannot be stood on */
export function setPaving(area: Area, file: ArrayBuffer): void {
	const heights = new Int16Array(file);
	const {columns, rows} = area.paved;

	if (heights.length !== columns * rows) {
		throw new Error(`The paving has ${heights.length} heights instead of ${columns * rows}`);
	}

	paving.set(area, heights);
}

/** Of the corners of the square a place is in, as far as they are paved; null if the nearest one is not */
function getPaved(area: Area, x: number, z: number): number | null {
	const heights = paving.get(area);

	if (!heights) {
		return null;
	}

	const {x0, z0, step, columns, rows} = area.paved;
	const [column, row] = [(x - x0) / step, (z - z0) / step];
	const [i, j] = [Math.floor(column), Math.floor(row)];
	const [u, v] = [column - i, row - j];
	const [nearColumn, nearRow] = [Math.round(column), Math.round(row)];

	if (nearColumn < 0 || nearRow < 0 || nearColumn >= columns || nearRow >= rows || heights[nearRow * columns + nearColumn] === Nowhere) {
		return null;
	}

	let sum = 0;
	let weights = 0;

	for (const [a, b, weight] of [[i, j, (1 - u) * (1 - v)], [i + 1, j, u * (1 - v)], [i, j + 1, (1 - u) * v], [i + 1, j + 1, u * v]]) {
		const height = a < 0 || b < 0 || a >= columns || b >= rows ? Nowhere : heights[b * columns + a];

		if (height !== Nowhere) {
			sum += height * weight;
			weights += weight;
		}
	}

	return sum / weights / 100;
}

/** From the file of `area.wood`: the places of each kind, as in `props` */
export function readWood({wood: {kinds}}: Area, file: ArrayBuffer): Record<string, number[][]> {
	const numbers = new Int16Array(file);
	const found: Record<string, number[][]> = {};
	let at = 0;

	for (const [slot, count] of Object.entries(kinds)) {
		found[slot] = Array.from({length: count}, () => {
			const [x, y, z, turn, wide, tall] = numbers.subarray(at, at += 6);

			return [x / 100, y / 100, z / 100, turn / 10000, tall / 1000, wide / 1000];
		});
	}

	if (at !== numbers.length) {
		throw new Error(`There are ${numbers.length / 6} trees instead of ${at / 6}`);
	}

	return found;
}

/** How far a place is from the box of an area, along the ground. Meters, 0 in it */
export const getDistance = ({box: [x0, z0, x1, z1]}: Area, x: number, z: number): number => (
	Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1))
);

/** The highest floor at a place, or null */
export function getFloor(area: Area, x: number, z: number): number | null {
	let found = area.paved ? getPaved(area, x, z) : null;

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

/** How far from what can be stood on, and from the middle of a house or a stall, nothing grows. Meters */
const [FloorMargin, HouseReach] = [0.6, 3.5];

/** How far the edge of a river is, below 0 in it. Infinity beyond its ends */
export function getShore({line}: TownWater, x: number, z: number): number {
	let found = Infinity;

	for (let i = 1; i < line.length; i++) {
		const [ax, az, aHalf] = line[i - 1];
		const [bx, bz, bHalf] = line[i];
		const along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2);

		if (along < 0 && i === 1 || along > 1 && i === line.length - 1) {
			continue;
		}

		const share = Math.min(1, Math.max(0, along));

		found = Math.min(found, Math.hypot(x - ax - (bx - ax) * share, z - az - (bz - az) * share) - aHalf - (bHalf - aHalf) * share);
	}

	return found;
}

/** Nothing but reeds grows closer to a river. Meters */
const ShoreMargin = 0.8;

/** Whether something of an area is built at a place, or right beside it: grass and trees would stand in it */
export function isBuilt(area: Area, x: number, z: number): boolean {
	if (area.water && getShore(area.water, x, z) < ShoreMargin) {
		return true;
	}

	if (getDistance(area, x, z) > HouseReach) {
		return false;
	}

	return [[0, 0], [-FloorMargin, 0], [FloorMargin, 0], [0, -FloorMargin], [0, FloorMargin]].some(([dx, dz]) => getFloor(area, x + dx, z + dz) !== null) ||
		!!area.big?.some(slot => area.props[slot].some(([px, , pz]) => Math.hypot(x - px, z - pz) < HouseReach));
}

/** Upright walls around all solids of an area, as triangles in Mercator meters around `center` of the map */
export function getWalls(area: Area, center: {x: number; z: number}): number[] {
	const positions: number[] = [];

	for (const solid of area.solids) {
		const [bottom, top] = solid.slice(-2).map(height => height * IslandScale);
		const [x0, z0, x1, z1] = solid;
		const ring = (solid.length === 10 ? [0, 2, 4, 6].map(i => [solid[i], solid[i + 1]]) : solid.length === 5 ?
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
