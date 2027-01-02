import * as lands from "~/resources/reserved/town/land.json";
import {IslandRise, toIsland, toMap} from "~/lib/scenery/island";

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
	/** It is the circle that fits in there, not all of it */
	round?: boolean;
}

/** A long path: its middle, each point x, z and its height, and half its width */
export interface Way {
	half: number;
	line: number[][];
}

/** Water that stands above the sea */
export interface TownWater {
	/** From its spring down to the sea, each one x, z, half its width, its level and, where no wall holds it, how far its bank slopes */
	line: number[][];
	/** Sheets of water: `wide` at the top and at the bottom, `turn` 0 falls towards the south */
	falls: {x: number; z: number; top: number; bottom: number; wide: number[]; turn: number}[];
	/** Where a road crosses it: the land goes on under the deck, sloping from `y0` at `z0` to `y1` */
	dams?: {x0: number; x1: number; z0: number; z1: number; y0: number; y1: number}[];
	/** A basin: it does not run */
	still?: boolean;
}

/** A sign that is lit, a shutter, chairs that are put out: a small file of its own for the hours it is there */
export interface Timed {
	file: string;
	/** As those of people: from and to, and maybe from and to again */
	hours: number[];
	solids?: number[][];
	/** Nobody is shut in: whoever is in this room (x, z of its four corners) as it comes is taken out to x, z */
	room?: number[];
	out?: number[];
}

export interface Area {
	/** What it takes up: x0, z0, x1, z1 */
	box: number[];
	/** `far`: what is seen from afar. `near`: what is small or inside */
	files: {far?: string; near?: string};
	/** How high above the sea it reaches, if that is above the town. Meters */
	top?: number;
	/** Ground without trees: x0, z0, x1, z1 each */
	open?: number[][];
	/** Ground on which nothing grows, the same */
	bare?: number[][];
	/** From how far what is in `files.far` is seen, if it is more than a house. Meters */
	seen?: number;
	/**
	 * Things of the library by their name in `modelSlots.json`, each one x, y, z, turn, scale and, if they are others, the scale of
	 * its width and of its depth
	 */
	props: Record<string, number[][]>;
	/** Those of them which are as big as a house: they are seen from afar, with `files.far` */
	big?: string[];
	/** Trees: a file of their places (`readWood`), so many of each kind */
	wood?: {
		file: string;
		kinds: Record<string, number>;
		/** Those of them which are seen from close by only */
		low?: string[];
		/** Where the places in the file are measured from: x, y, z */
		middle?: number[];
	};
	water?: TownWater;
	/** A band of clouds around the mountain, each x, y, z, half its width and how thick it is, 0 to 1 */
	clouds?: number[][];
	/** Where one walks through them: between two heights, over `ease` meters at both, and in `box` (x0, z0, x1, z1) */
	mist?: {box: number[]; low: number; high: number; ease: number};
	/** Parts of a model which are not drawn: by its name, a pattern for the names of its nodes */
	leaveOut?: Record<string, string>;
	floors: Floor[];
	/** Where the ground is paved unevenly: a file of heights in centimeters (int16), rows from north to south */
	paved?: {file: string; x0: number; z0: number; step: number; columns: number; rows: number; /** Meters */ base?: number};
	ways?: Way[];
	/** Its ways lie on the ground as it is: nothing grows on them, and the ground itself is what is stood on */
	laid?: boolean;
	/** They run through the mountain: the land over them is higher than they are */
	under?: boolean;
	/** What is there at some hours only: a file each, and what is in the way then, as `solids` */
	timed?: Timed[];
	/**
	 * What is in the way, upright, each one from a height (second to last) to another (last): x0, z0, x1, z1; or for a round one
	 * x, z, radius; or for a turned one its four corners
	 */
	solids: number[][];
}

/** Their files lie beside the models, `<name>.json`: only who is near the town asks for them */
export const AreaNames = [
	'summit', 'street', 'river', 'harbor', 'altars', 'night',
	// the trail up the mountain, and the two great figures in its cliffs
	'south', 'creek', 'ridge', 'zen', 'mist', 'dawn', 'cave', 'top', 'descent', 'cliffs',
	// the road round the island by the sea, a stretch after another
	...Array.from({length: 15}, (_, i) => `coast${i + 1}`),
	// the park by the sea, north of the ring road
	'park',
	// the sports park, and all that stands along the roads
	'sports', 'roadside',
	// the country lanes
	'lanes'
];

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

	const {x0, z0, step, columns, rows, base = 0} = area.paved;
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

	return sum / weights / 100 + base;
}

/** Meters: the ways are looked up by squares this wide */
const WayCell = 8;

/** From a place on the ground to the nearest way */
interface NearWay {
	/** Beyond its edge, below 0 on it. Meters */
	edge: number;
	y: number;
}

type WayPiece = [from: number[], to: number[], half: number];

const wayCells: WeakMap<Area, Map<string, WayPiece[]>> = new WeakMap();

/** The pieces of the ways of an area within a square's width of each square */
function getWayCells(area: Area): Map<string, WayPiece[]> {
	let cells = wayCells.get(area);

	if (!cells) {
		cells = new Map();

		for (const {half, line} of area.ways) {
			line.slice(1).forEach((to, i) => {
				const from = line[i];
				const [x0, x1, z0, z1] = [0, 1].flatMap(k => [Math.min(from[k], to[k]) - WayCell / 2, Math.max(from[k], to[k]) + WayCell / 2].map(v => Math.floor(v / WayCell)));

				for (let x = x0; x <= x1; x++) {
					for (let z = z0; z <= z1; z++) {
						const key = `${x},${z}`;

						cells.set(key, [...cells.get(key) ?? [], [from, to, half]]);
					}
				}
			});
		}

		wayCells.set(area, cells);
	}

	return cells;
}

/** Null where none is near (`WayCell` / 2) */
function getNearWay(area: Area, x: number, z: number): NearWay | null {
	let found: NearWay = null;

	for (const [[ax, az, ay], [bx, bz, by], half] of getWayCells(area).get(`${Math.floor(x / WayCell)},${Math.floor(z / WayCell)}`) ?? []) {
		const [dx, dz] = [bx - ax, bz - az];
		const along = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
		const edge = Math.hypot(x - ax - dx * along, z - az - dz * along) - half;

		if (!found || edge < found.edge) {
			found = {edge, y: ay + (by - ay) * along};
		}
	}

	return found;
}

/** From the file of `area.wood`: the places of each kind, as in `props` */
export function readWood({wood: {kinds, middle: [x0, y0, z0] = [0, 0, 0]}}: Area, file: ArrayBuffer): Record<string, number[][]> {
	const numbers = new Int16Array(file);
	const found: Record<string, number[][]> = {};
	let at = 0;

	for (const [slot, count] of Object.entries(kinds)) {
		found[slot] = Array.from({length: count}, () => {
			const [x, y, z, turn, wide, tall] = numbers.subarray(at, at += 6);

			return [x / 100 + x0, y / 100 + y0, z / 100 + z0, turn / 10000, tall / 1000, wide / 1000];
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

const ease = (from: number, to: number, value: number): number => {
	const t = Math.min(1, Math.max(0, (value - from) / (to - from)));

	return t * t * (3 - 2 * t);
};

/** How far somebody is into the clouds of an area, 0 to 1 */
export function getMistAt({mist}: Area, x: number, z: number, height: number): number {
	if (!mist) {
		return 0;
	}

	const {box: [x0, z0, x1, z1], low, high, ease: wide} = mist;
	const away = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));

	return ease(low - wide, low + wide, height) * (1 - ease(high - wide, high + wide, height)) * (1 - ease(0, wide * 3, away));
}

/** The highest floor at a place, or null */
export function getFloor(area: Area, x: number, z: number): number | null {
	let found = area.paved ? getPaved(area, x, z) : null;
	const way = area.ways && !area.laid ? getNearWay(area, x, z) : null;

	if (way && way.edge <= 0) {
		found = Math.max(found ?? -Infinity, way.y);
	}

	for (const floor of area.floors) {
		const {x0, x1, z0, z1, y, y1, along, round} = floor;

		if (x < x0 || x > x1 || z < z0 || z > z1 || round && Math.hypot(x - (x0 + x1) / 2, z - (z0 + z1) / 2) > (x1 - x0) / 2) {
			continue;
		}

		const share = along === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0);
		const height = y1 === undefined ? y : y + (y1 - y) * share;

		found = found === null ? height : Math.max(found, height);
	}

	return found;
}

/** How far from what can be stood on, and from the middle of a house or a stall, nothing grows; and no tree from a wall. Meters */
const [FloorMargin, HouseReach, WallMargin] = [0.6, 3.5, 1.2];

const walledCells: WeakMap<Area, Set<string>> = new WeakMap();

/** The squares of a meter in which a wall, a pedestal or a figure stands, or beside it. The turned ones line the ways, which keep trees away by themselves */
function getWalled(area: Area): Set<string> {
	let cells = walledCells.get(area);

	if (!cells) {
		cells = new Set();

		// a round one is a trunk or a post
		for (const solid of area.solids.filter(({length}) => length === 6)) {
			const [x0, z0, x1, z1] = solid.slice(0, 4).map((v, i) => Math.floor(v + (i < 2 ? -WallMargin : WallMargin)));

			for (let x = x0; x <= x1; x++) {
				for (let z = z0; z <= z1; z++) {
					cells.add(`${x},${z}`);
				}
			}
		}

		walledCells.set(area, cells);
	}

	return cells;
}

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

/**
 * Whether something of an area is built at a place, or right beside it: grass and trees would stand in it. `room`: a tree needs so
 * much more beside a path, whose view it would fill. Meters
 */
export function isBuilt(area: Area, x: number, z: number, room: number = 0): boolean {
	if (area.water && getShore(area.water, x, z) < ShoreMargin) {
		return true;
	}

	if (getDistance(area, x, z) > HouseReach) {
		return false;
	}

	if (room && (
		getWalled(area).has(`${Math.floor(x)},${Math.floor(z)}`) ||
		area.ways && getNearWay(area, x, z)?.edge < room || area.open?.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1)
	)) {
		return true;
	}

	if (area.bare?.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1)) {
		return true;
	}

	return [[0, 0], [-FloorMargin, 0], [FloorMargin, 0], [0, -FloorMargin], [0, FloorMargin]].some(([dx, dz]) => getFloor(area, x + dx, z + dz) !== null) ||
		!!area.big?.some(slot => area.props[slot].some(([px, , pz]) => Math.hypot(x - px, z - pz) < HouseReach));
}

/** Whether a place is between four corners, x and z one after another */
export function isWithin(corners: number[], x: number, z: number): boolean {
	const sides = [0, 2, 4, 6].map(i => {
		const [ax, az, bx, bz] = [0, 1, 2, 3].map(k => corners[(i + k) % 8]);

		return (bx - ax) * (z - az) - (bz - az) * (x - ax);
	});

	return sides.every(side => side >= 0) || sides.every(side => side <= 0);
}

/** Upright walls around all solids of an area, as triangles in Mercator meters around `center` of the map */
export function getWalls(area: Pick<Area, 'solids'>, center: {x: number; z: number}): number[] {
	const positions: number[] = [];

	for (const solid of area.solids) {
		const [bottom, top] = solid.slice(-2).map(height => height * IslandRise);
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

/** What lies over the heights of the island, finer than they are: the town and the mountain. Where both are, the first one */
const Lands = lands.lands;

export const LandFiles = Lands.map(({file}) => file);

/** Whether a tile of zoom 16 has some of a land */
function isLandOnTile(land: typeof Lands[0], x: number, y: number): boolean {
	const size = World / 2 ** 16;
	const [west, north] = [x * size - World / 2, World / 2 - y * size];
	const first = toMap(land.x0, land.z0);
	const last = toMap(land.x0 + (land.columns - 1) * land.step, land.z0 + (land.rows - 1) * land.step);

	return west + size > first.z && west < last.z && north > last.x && north - size < first.x;
}

/** Of the files of the lands those a tile of zoom 16 needs, null in the place of the others. Undefined if it needs none */
export function pickLands(files: ArrayBuffer[], x: number, y: number): (ArrayBuffer | null)[] | undefined {
	const picked = files.map((file, i) => isLandOnTile(Lands[i], x, y) ? file : null);

	return picked.some(Boolean) ? picked : undefined;
}

/** From the files of the lands, null for one that is not wanted. Gives the height under a place of the map in meters, or null beyond them */
export function readLands(files: (ArrayBuffer | null)[]): (x: number, z: number) => number | null {
	const read = Lands.map((land, i) => {
		const heights = files[i] && new Int16Array(files[i]);

		if (heights && heights.length !== land.columns * land.rows) {
			throw new Error(`${land.file} has ${heights.length} heights instead of ${land.columns * land.rows}`);
		}

		return {...land, heights};
	}).filter(({heights}) => heights);

	return (mapX, mapZ) => {
		const at = toIsland(mapX, mapZ);

		for (const {x0, z0, step, columns, rows, unit, heights} of read) {
			const [column, row] = [(at.x - x0) / step, (at.z - z0) / step];

			if (!(column >= 0 && row >= 0 && column < columns - 1 && row < rows - 1)) {
				continue;
			}

			const [i, j] = [Math.floor(column), Math.floor(row)];
			const [u, v] = [column - i, row - j];
			const first = j * columns + i;
			const north = heights[first] * (1 - u) + heights[first + 1] * u;
			const south = heights[first + columns] * (1 - u) + heights[first + columns + 1] * u;

			return (north * (1 - v) + south * v) * unit;
		}

		return null;
	};
}
