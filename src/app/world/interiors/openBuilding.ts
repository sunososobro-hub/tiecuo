import {Tile3DBuffersExtruded} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import {Colors} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";
import {finish} from "~/lib/steps";
import getMapmoor from "~/lib/mapmoor";
import type {Furniture} from "./furnish";
import {addGap, chainSides, coverFloor, FloorShape, getCorners, House, planHouseInSteps, Side} from "./housePlan";
import type {Opening, RoomShell} from "./roomShell";
import planBlockInSteps, {isBlock, planTowerInSteps} from "./blockPlan";

// Turns one solid building of the map into one with a hollow ground floor and a door: the outside stays as it was,
// apart from the doorway (its door is in doors.ts). Inside are walls, a floor and a ceiling. Furniture is put in by furnish.ts,
// the rooms, the stairs and the floors above are planned by housePlan.ts and drawn by three/upstairs.ts

export const WallThickness = 0.2;
export const RoomHeight = 3.4;
export const DoorWidth = 1.4;
export const DoorHeight = 2.4;
/** The frame around the doorway (`door_frame` of the library, #988) covers so much of the wall beside and above it */
export const FrameWidth = 0.09;
const FloorLift = 0.06;
/** A door whose bottom is no higher than this over the street needs no step */
const FlushGap = 0.1;
const StepRise = 0.2;
const StepDepth = 0.25;
const GroundSamples = 6;
/** Land no more than this above the floor stays under it, hidden by the floor's own thickness */
const LandAboveFloor = 0.1;
/** From a ceiling to the floor above it, and from floor to floor above the ground floor */
const SlabThickness = 0.2;
const UpperStorey = 3.2;
/** Rooms lower than this are not worth climbing to */
const LeastStorey = 2.4;
/** All floors of a house are worked out when its door opens: no more than these. Higher blocks of flats get theirs one by one (#1189) */
const MaxStoreys = 4;
/** Only against mistakes in the map: no house with flats in Taiwan is this high. What a floor costs does not depend on their number */
const MostStoreys = 80;
/** Townhouses made of parts are lower than this, map units */
const PartHouseHeight = 20;
/** Free room wanted before a door, and the least that lets a person squeeze in behind something small */
const DoorRooms = [1.6, 0.9];
/** Along the wall, from one place tried for the door to the next */
const DoorShift = 0.45;
/** So many corners of the tile are looked at in one step */
const CornersAtOnce = 6144;
/** And so many where each may be cut by the doorway */
const VerticesAtOnce = 192;
const rgb = (color: number): number[] => [color >> 16, (color >> 8) & 0xff, color & 0xff];
const TempleRidge = rgb(Colors.templeRidge);
const Pillar = rgb(Colors.arcadePillar);
const RoomCeiling = rgb(Colors.arcadeCeiling);
const Cement = rgb(Colors.shutterWall);
const Shutters = Colors.shutter.map(rgb);
const isShutter = (v: Vertex): boolean => v.textureId === ExtrudedTextures.RoofMetal && Shutters.some(c => hasColor(v, c));
const hasColor = (v: {color: number[]}, color: number[]): boolean => v.color.every((c, i) => c === color[i]);

export interface Vertex {
	position: number[];
	uv: number[];
	normal: number[];
	color: number[];
	textureId: number;
	localId: number;
}

export interface RoomWall {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	/** The way into the house */
	inX: number;
	inZ: number;
}

export interface OpenedBuilding {
	/** The outline of the ground floor */
	walls: RoomWall[];
	ceilingHeight: number;
	/** Filled by whoever furnishes the room */
	furniture?: Furniture[];
	/** Rectangles of the floor where something stands already */
	taken?: number[][][];
	/** And where something may stand only if there is no other place for it */
	avoided?: number[][][];
	/** Three vertices per triangle */
	vertices: Vertex[];
	shell?: RoomShell;
	/** Floor triangles seen from above, to stand on */
	floor: number[][][];
	floorHeight: number;
	/** How far below or above the feet the floor may be and still be stood on, if not the usual */
	floorReach?: number;
	/** The middle of the doorway and the way into the house. An inside room has none */
	door: {x: number; z: number; inX: number; inZ: number} | null;
	/** The rooms and floors, for an engine that can draw them */
	house?: House;
	/** The land comes up higher than the floor somewhere inside: it is not to be drawn over `floor` (mapmoor#69) */
	landAbove?: boolean;
}

/** A step before a door (#1169): only to be seen, the way up is walked as before */
export const isStep = ({color, textureId}: Vertex): boolean => (
	textureId === ExtrudedTextures.RoofConcrete && hasColor({color}, Cement)
);

/** Something that stands on the ground outside: a flower pot, a pole, a scooter */
export interface Obstacle {
	x: number;
	z: number;
	radius: number;
}

export function readVertex(b: Tile3DBuffersExtruded, i: number): Vertex {
	return {
		position: [b.positionBuffer[i * 3], b.positionBuffer[i * 3 + 1], b.positionBuffer[i * 3 + 2]],
		uv: [b.uvBuffer[i * 2], b.uvBuffer[i * 2 + 1]],
		normal: [b.normalBuffer[i * 3], b.normalBuffer[i * 3 + 1], b.normalBuffer[i * 3 + 2]],
		color: [b.colorBuffer[i * 3], b.colorBuffer[i * 3 + 1], b.colorBuffer[i * 3 + 2]],
		textureId: b.textureIdBuffer[i],
		localId: b.localIdBuffer[i]
	};
}

function cross(a: number[], b: number[], c: number[]): number[] {
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];

	return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

const isUpright = (n: number[]): boolean => Math.abs(n[1]) / (Math.hypot(n[0], n[1], n[2]) || 1) <= 0.2;

function mix(a: Vertex, b: Vertex, t: number): Vertex {
	const lerp = (p: number[], q: number[]): number[] => p.map((v, i) => v + (q[i] - v) * t);

	return {...a, position: lerp(a.position, b.position), uv: lerp(a.uv, b.uv)};
}

/** The part of a convex polygon where side() is not negative */
function clip(polygon: Vertex[], side: (v: Vertex) => number): Vertex[] {
	const result: Vertex[] = [];

	polygon.forEach((a, i) => {
		const b = polygon[(i + 1) % polygon.length];
		const sa = side(a);
		const sb = side(b);

		if (sa >= 0) {
			result.push(a);
		}

		if (sa * sb < 0) {
			result.push(mix(a, b, sa / (sa - sb)));
		}
	});

	return result;
}

const fan = (polygon: Vertex[]): Vertex[] => (
	polygon.slice(2).flatMap((v, i) => [polygon[0], polygon[i + 1], v])
);

function isOnTriangle(x: number, z: number, [[ax, az], [bx, bz], [cx, cz]]: number[][]): boolean {
	const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
	const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
	const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;

	return u >= 0 && v >= 0 && u + v <= 1;
}

export const isOnFloor = (x: number, z: number, floor: number[][][]): boolean => floor.some(t => isOnTriangle(x, z, t));

/** The outline of the building at this height: where its upright triangles cross it, pieces of one wall put together */
function getOutline(source: Vertex[], y: number): number[][] {
	const lines: {dx: number; dz: number; off: number; from: number; to: number}[] = [];

	for (let i = 0; i + 3 <= source.length; i += 3) {
		const triangle = source.slice(i, i + 3).map(v => v.position);

		if (hasColor(source[i], Pillar) || !isUpright(cross(triangle[0], triangle[1], triangle[2]))) {
			continue;
		}

		const points = triangle.flatMap((a, k) => {
			const b = triangle[(k + 1) % 3];

			if (a[1] > y === b[1] > y) {
				return [];
			}

			const t = (y - a[1]) / (b[1] - a[1]);

			return [[a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t]];
		});

		if (points.length !== 2 || Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]) < 0.01) {
			continue;
		}

		const [[ax, az], [bx, bz]] = points;
		const l = Math.hypot(bx - ax, bz - az);
		const sign = bx - ax > 1e-4 || Math.abs(bx - ax) <= 1e-4 && bz > az ? 1 : -1;
		const [dx, dz] = [(bx - ax) / l * sign, (bz - az) / l * sign];
		const [from, to] = [ax * dx + az * dz, bx * dx + bz * dz].sort((p, q) => p - q);

		lines.push({dx, dz, off: ax * dz - az * dx, from, to});
	}

	const merged: typeof lines = [];

	for (const line of lines.sort((a, b) => a.from - b.from)) {
		const same = merged.find(o => Math.abs(o.dx - line.dx) < 0.002 && Math.abs(o.dz - line.dz) < 0.002 &&
			Math.abs(o.off - line.off) < 0.03 && line.from < o.to + 0.03);

		if (same) {
			same.to = Math.max(same.to, line.to);
		} else {
			merged.push({...line});
		}
	}

	return merged.map(({dx, dz, off, from, to}) => [dx * from + dz * off, dz * from - dx * off, dx * to + dz * off, dz * to - dx * off]);
}

/** The lowest edge of the roof, or 0 if a part of the house is lower than the first floor above the ground: no stairs then */
function getEaves(source: Vertex[], level: number, ceiling: number, isArcade: boolean): number {
	let eaves = Infinity;

	for (let i = 0; i + 3 <= source.length; i += 3) {
		const triangle = source.slice(i, i + 3);
		const low = Math.min(...triangle.map(v => v.position[1]));

		if (hasColor(triangle[0], Pillar) || hasColor(triangle[0], RoomCeiling) || low < level + 0.5 ||
			isUpright(cross(triangle[0].position, triangle[1].position, triangle[2].position)) ||
			// the ceiling over the walkway
			isArcade && low < ceiling + 0.1) {
			continue;
		}

		eaves = Math.min(eaves, low);
	}

	return Number.isFinite(eaves) && eaves > ceiling + SlabThickness ? eaves : 0;
}

type WindowPlace = Omit<Opening, 'wall' | 'kind'>;

const WindowTextures: number[] = [
	ExtrudedTextures.FacadeGlass, ExtrudedTextures.FacadeBrickWindow, ExtrudedTextures.FacadePlasterWindow,
	ExtrudedTextures.FacadeWoodWindow, ExtrudedTextures.FacadeBlockWindow, ExtrudedTextures.FacadeTileWindow,
	ExtrudedTextures.FacadePebbleWindow, ExtrudedTextures.FacadeStoneWindow
];
/** The window in its picture, as a part of one repetition of it, the same both ways */
const PaneFrom = 0.26;
const PaneTo = 0.74;
/** The window with its lintel and sill, as parts of one repetition of the picture: the widest of the pictures (#943) */
const FrameAcross = [0.22, 0.78];
const FrameUp = [0.19, 0.81];

/** One triangle of a wall with windows: where it is along the edge and in height, and its uv as straight lines of those */
interface WindowWall {
	s: number[];
	y: number[];
	across: [number, number];
	up: [number, number];
}

function readWindowWalls(source: Vertex[], edge: number[], textures: number[]): WindowWall[] {
	const [x0, z0, x1, z1] = edge;
	const l = Math.hypot(x1 - x0, z1 - z0);
	const [dx, dz] = [(x1 - x0) / l, (z1 - z0) / l];
	const found: WindowWall[] = [];

	for (let i = 0; i + 3 <= source.length; i += 3) {
		const triangle = source.slice(i, i + 3);

		if (!textures.includes(triangle[0].textureId) ||
			triangle.some(v => Math.abs((v.position[0] - x0) * dz - (v.position[2] - z0) * dx) > 0.08)) {
			continue;
		}

		const s = triangle.map(v => (v.position[0] - x0) * dx + (v.position[2] - z0) * dz);
		const y = triangle.map(v => v.position[1]);
		/** uv as a straight line of the position: a vertex far from the first one in that direction tells its slope */
		const line = (at: number[], uv: number[]): [number, number] | null => {
			const far = at[1] !== at[0] && Math.abs(at[1] - at[0]) > Math.abs(at[2] - at[0]) ? 1 : 2;
			const slope = (uv[far] - uv[0]) / (at[far] - at[0]);

			return Number.isFinite(slope) && Math.abs(slope) > 1e-4 ? [uv[0] - slope * at[0], slope] : null;
		};
		const across = line(s, triangle.map(v => v.uv[0]));
		const up = line(y, triangle.map(v => v.uv[1]));

		if (across && up) {
			found.push({s, y, across, up});
		}
	}

	return found;
}

/** This part of every repetition of the picture that a stretch of the wall runs over, in the units of the stretch */
function cells(at: number[], [zero, slope]: [number, number], [start, end]: number[]): number[][] {
	const [a, b] = [zero + slope * Math.min(...at), zero + slope * Math.max(...at)].sort((p, q) => p - q);
	const result: number[][] = [];

	for (let n = Math.floor(a); n < b && result.length < 40; n++) {
		result.push([(n + start - zero) / slope, (n + end - zero) / slope].sort((p, q) => p - q));
	}

	return result;
}

/** A rectangle on a wall: from the first end of the wall, and in height */
interface Pane {
	from: number;
	to: number;
	bottom: number;
	top: number;
}

/** The pictures with a window painted on them. Glass fronts are left out: a door belongs in them */
const PaintedWindows = WindowTextures.filter(t => t !== ExtrudedTextures.FacadeGlass);
/** Of a picture with windows, the plain wall that goes before it */
const plainOf = (textureId: number): number | undefined => PaintedWindows.includes(textureId) ? textureId - 1 : undefined;

/** Does this window reach under a door there, or under the frame around it */
const isUnderDoor = (window: Pane, from: number): boolean => (
	window.from < from + DoorWidth + FrameWidth && window.to > from - FrameWidth
);
const coversDoor = (frames: Pane[], from: number): boolean => (
	frames.some(w => w.from < from + DoorWidth && w.to > from)
);

/** A door found clear of the windows steps aside a little where its frame would reach over one. `last`: the furthest place on the wall */
function makeRoomForFrame(frames: Pane[], from: number, last: number): number {
	const clear = FrameWidth + 0.005;

	return frames.flatMap(w => [w.from - DoorWidth - clear, w.to + clear])
		.find(p => Math.abs(p - from) <= 2 * FrameWidth && p >= FrameWidth && p <= last - FrameWidth &&
			!frames.some(w => isUnderDoor(w, p))) ?? from;
}

/**
 * The windows that the outside shows on this wall between floor and ceiling, one row of them: in meters from the
 * first end of the wall and in height. Taken from the uv of the outer walls, so inside and outside agree
 */
function findWindows(source: Vertex[], edge: number[], floor: number, ceiling: number): WindowPlace[] {
	return pickWindows(readWindowWalls(source, edge, WindowTextures), Math.hypot(edge[2] - edge[0], edge[3] - edge[1]), floor, ceiling);
}

/** The same from a wall that was read already, `l` long */
function pickWindows(walls: WindowWall[], l: number, floor: number, ceiling: number): WindowPlace[] {
	const found: WindowPlace[] = [];

	for (const {s, y, across, up} of walls) {
		for (const [from, to] of cells(s, across, [PaneFrom, PaneTo])) {
			// the lowest row that one can see from inside
			const row = cells(y, up, [PaneFrom, PaneTo]).sort((a, b) => a[0] - b[0])
				.map(([a, b]) => [Math.max(a, floor + 0.7), Math.min(b, ceiling - 0.15)])
				.find(([a, b]) => b - a > 0.5);

			if (row && from > 0.1 && to < l - 0.1 && from >= Math.min(...s) - 0.01 && to <= Math.max(...s) + 0.01 &&
				!found.some(w => Math.abs(w.from - from) < 0.1)) {
				found.push({from, to, bottom: row[0], top: row[1]});
			}
		}
	}

	return found;
}

/** The outlines of the floors of a high house one after the other. Floors that the same upright walls go around share theirs */
class Outlines {
	private readonly walls: {low: number; high: number; isUpright: boolean}[] = [];
	private readonly known: Map<string, Side[] | null> = new Map();

	public constructor(private readonly source: Vertex[]) {
		for (let i = 0; i + 3 <= source.length; i += 3) {
			const [a, b, c] = [source[i].position, source[i + 1].position, source[i + 2].position];
			const n = cross(a, b, c);

			if (!hasColor(source[i], Pillar) && isUpright(n)) {
				this.walls.push({
					low: Math.min(a[1], b[1], c[1]), high: Math.max(a[1], b[1], c[1]), isUpright: Math.abs(n[1]) < 1e-3 * Math.hypot(n[0], n[1], n[2])
				});
			}
		}
	}

	public get(y: number): Side[] | null {
		const around = this.walls.flatMap(({low, high}, i) => low <= y && high > y ? [i] : []);
		const key = `${around.join()}${around.every(i => this.walls[i].isUpright) ? '' : `:${y}`}`;

		if (!this.known.has(key)) {
			this.known.set(key, chainSides(getOutline(this.source, y), WallThickness));
		}

		return this.known.get(key);
	}
}

/** What is known of the windows of a side, for all heights of the house */
interface SideWindows {
	walls: WindowWall[];
	/** Next to a neighbor there are none up to the height of its roof */
	from: number;
}

/** Apart from `openBuildingInSteps`, or the house would hold on to all that was at hand there */
const createWindowFinder = (known: Map<Side, SideWindows>) => ({sides, floorHeight, ceilingHeight}: FloorShape): Side[] => sides.map(side => {
	const {walls, from} = known.get(side);
	const windows = floorHeight + 1 < from ? [] : pickWindows(walls, Math.hypot(side.bx - side.ax, side.bz - side.az), floorHeight, ceilingHeight);

	return {...side, gaps: windows.map(w => ({...w, kind: 'window' as const}))};
});

/** Where mapmoor put the ground floor of the building that starts at this vertex (`floorBuffer`, mapmoor#69), or null where it did not say */
export function getGivenFloor({offsetBuffer, floorBuffer}: Tile3DBuffersExtruded, start: number): number | null {
	if (!offsetBuffer || !floorBuffer?.length) {
		return null;
	}

	const index = offsetBuffer.indexOf(start);
	const height = index === -1 ? NaN : floorBuffer[index];

	return Number.isFinite(height) ? height : null;
}

/**
 * The building in vertices [start, start + size), or null if it cannot be opened: too low, standing above the ground
 * (a bridge, the upper part of a bigger house), a temple (it is no home), or without a wall wide enough for a door
 * which can be walked up to
 *
 * @param obstacles things standing in the street around it
 * @param neighbors outlines of houses around it which are not in the buffers
 * @param seed decides the looks of the house, its rooms and stairs
 * @param hasRooms without them the ground floor is one room, and there is nothing above
 * @param meter map units in one real meter at this place, only for telling a home by its size
 * @param noHome the map says that nobody lives there: a school, a factory. It is never cut into flats
 */
export default function openBuilding(...building: Parameters<typeof openBuildingInSteps>): OpenedBuilding | null {
	return finish(openBuildingInSteps(...building));
}

/** The same in many small steps: a big house takes a phone 200 ms and more (#711) */
export function *openBuildingInSteps(
	buffers: Tile3DBuffersExtruded,
	start: number,
	size: number,
	getGround: (x: number, z: number) => number | null,
	obstacles: Obstacle[] = [],
	neighbors: number[][][] = [],
	seed: number = 1,
	hasRooms: boolean = false,
	meter: number = 1,
	noHome: boolean = false
): Generator<void, OpenedBuilding | null> {
	const source: Vertex[] = [];

	for (let i = start; i < start + size; i++) {
		if (source.length % CornersAtOnce === CornersAtOnce - 1) {
			yield;
		}

		source.push(readVertex(buffers, i));
	}

	if (source.length < 3 || source.some(v => hasColor(v, TempleRidge))) {
		return null;
	}

	// Pillars of an arcade go deeper than the walls
	const base = source.reduce((min, v) => hasColor(v, Pillar) ? min : Math.min(min, v.position[1]), Infinity);
	const top = source.reduce((max, v) => Math.max(max, v.position[1]), -Infinity);
	const edges: number[][] = [];
	let floor: number[][][] = [];
	/** Only behind an arcade: the ground floor is smaller than the roof, and this is its ceiling (arcade.ts) */
	const room: number[][][] = [];
	let ceiling = Infinity;
	let winding = 0;

	for (let i = 0; i + 3 <= source.length; i += 3) {
		const triangle = source.slice(i, i + 3);
		const n = cross(triangle[0].position, triangle[1].position, triangle[2].position);

		// The pillars of an arcade are no walls of a room
		if (Math.hypot(n[0], n[1], n[2]) === 0 || hasColor(triangle[0], Pillar)) {
			continue;
		}

		if (!isUpright(n)) {
			floor.push(triangle.map(v => [v.position[0], v.position[2]]));

			if (hasColor(triangle[0], RoomCeiling)) {
				room.push(floor[floor.length - 1]);
				ceiling = triangle[0].position[1];
			}

			continue;
		}

		// Which way round the front of a triangle goes, taken from the building's own walls
		winding = winding || Math.sign(n.reduce((sum, value, axis) => sum + value * triangle[0].normal[axis], 0));

		const low = triangle.filter(v => v.position[1] < base + 0.05);

		if (low.length === 2) {
			const [a, b] = low;

			edges.push([a.position[0], a.position[2], b.position[0], b.position[2]]);
		}
	}

	const length = ([ax, az, bx, bz]: number[]): number => Math.hypot(bx - ax, bz - az);

	/** The way into the house from a wall */
	const inward = (e: number[]): [number, number] => {
		let x = -(e[3] - e[1]) / length(e);
		let z = (e[2] - e[0]) / length(e);

		if (!isOnFloor((e[0] + e[2]) / 2 + x * 0.1, (e[1] + e[3]) / 2 + z * 0.1, floor)) {
			x = -x;
			z = -z;
		}

		return [x, z];
	};
	/** How high the roofs of `readRoofs` are, in the same order */
	const roofTops: number[] = [];
	/** Roofs of the buildings close to this one, seen from above */
	const readRoofs = function *(this: void): Generator<void, number[][][]> {
		const xs = source.map(v => v.position[0]);
		const zs = source.map(v => v.position[2]);
		const reach = DoorRooms[0];
		const [minX, maxX] = [Math.min(...xs) - reach, Math.max(...xs) + reach];
		const [minZ, maxZ] = [Math.min(...zs) - reach, Math.max(...zs) + reach];
		const p = buffers.positionBuffer;

		const found = neighbors.flatMap(outline => outline.slice(2).map((c, i) => [outline[0], outline[i + 1], c]));

		roofTops.push(...found.map(() => base + PartHouseHeight));

		for (let i = 0; i + 3 <= buffers.localIdBuffer.length; i += 3) {
			const k = i * 3;

			if (i % CornersAtOnce === 0) {
				yield;
			}

			if ((i >= start && i < start + size) ||
				Math.max(p[k], p[k + 3], p[k + 6]) < minX || Math.min(p[k], p[k + 3], p[k + 6]) > maxX ||
				Math.max(p[k + 2], p[k + 5], p[k + 8]) < minZ || Math.min(p[k + 2], p[k + 5], p[k + 8]) > maxZ) {
				continue;
			}

			const triangle = [0, 3, 6].map(o => [p[k + o], p[k + o + 1], p[k + o + 2]]);

			if (!isUpright(cross(triangle[0], triangle[1], triangle[2]))) {
				found.push(triangle.map(([x, , z]) => [x, z]));
				roofTops.push(Math.max(...triangle.map(([, y]) => y)));
			}
		}

		return found;
	};
	/** Can a person walk up to a door with its middle here? Houses in a row share their side walls, others leave a gap too narrow */
	const isOpenTo = (x: number, z: number, [inX, inZ]: [number, number], depth: number): boolean => {
		for (const across of [-0.5, 0, 0.5]) {
			for (const out of [0.3, 0.6, 0.9, 1.2, 1.6].filter(d => d <= depth)) {
				const px = x - inX * out + inZ * across * DoorWidth;
				const pz = z - inZ * out - inX * across * DoorWidth;

				if (roofs.some(t => isOnTriangle(px, pz, t))) {
					return false;
				}
			}
		}

		return !obstacles.some(o => {
			const out = -((o.x - x) * inX + (o.z - z) * inZ);

			return out > -o.radius && out < depth + o.radius &&
				Math.abs((o.x - x) * inZ - (o.z - z) * inX) < DoorWidth / 2 + o.radius;
		});
	};

	if (room.length) {
		floor = room;
	}

	if (!floor.length) {
		return null;
	}

	// The walls may start deep in the ground (a foundation on a slope). The floor goes on the highest ground under
	// the house, or the terrain would come up through it
	let highest = base;

	for (const [a, b, c] of floor) {
		yield;

		for (let i = 0; i <= GroundSamples; i++) {
			for (let j = 0; i + j <= GroundSamples; j++) {
				const [u, v] = [i / GroundSamples, j / GroundSamples];
				const at = (axis: number): number => a[axis] + (b[axis] - a[axis]) * u + (c[axis] - a[axis]) * v;

				highest = Math.max(highest, getGround(at(0), at(1)) ?? base);
			}
		}
	}

	// Unless the map put the ground floor level with the street (mapmoor#69): there the floor goes too, and the land
	// above it inside the house is not drawn (`landAbove`)
	const given = getGivenFloor(buffers, start);
	const level = given === null ? highest : Math.max(base, given);
	const landAbove = highest > level + LandAboveFloor;

	if (top - level < DoorHeight + 0.2) {
		return null;
	}

	const height = Math.min(RoomHeight, top - level - 0.05, ceiling - level);
	const doorHeight = Math.min(DoorHeight, height - 0.1);

	const roofs = yield* readRoofs();
	// The longest wall which is wide enough and has room in front of it, and the place nearest to its middle. Places
	// where the door covers no window come first; if there is none with that much room, the window is painted over
	let doorEdge: number[] = null;
	let from = 0;
	const walls4door = edges.filter(e => length(e) >= DoorWidth + 0.2).sort((a, b) => length(b) - length(a));
	// Under a floor the map put level with the street, the land may be higher at the back or the sides than at the
	// front: a door there would lead down into the room. The street at the door is no higher than a step above the floor,
	// and first as high as the floor, give or take two steps (mapmoor#69). Without such a floor nothing is asked
	const isLevel = (x: number, z: number, flush: boolean): boolean => {
		if (given === null) {
			return true;
		}

		const street = getGround(x, z);

		if (street === null) {
			return !flush;
		}

		const rise = street - (level + FloorLift);

		return rise <= StepRise && (!flush || rise >= -2 * StepRise);
	};
	/** Every painted window of a wall, and those of them beside the doorway */
	const framesOf = new Map<number[], {all: Pane[]; beside: Pane[]}>();

	// Where the street is as high as the floor, if there is such a place; otherwise steps lead up to the door
	for (const flush of [true, false]) {
		for (const depth of DoorRooms) {
			for (const clear of [true, false]) {
				for (const edge of walls4door) {
					if (!framesOf.has(edge)) {
						yield;
						const all = getMapmoor().findPaintedWindows(source, edge as [number, number, number, number], t => plainOf(t) !== undefined)
							.filter(w => w.bottom < level + doorHeight + FrameWidth);

						framesOf.set(edge, {all, beside: all.filter(w => w.top > level)});
					}

					const frames = framesOf.get(edge).beside;
					const space = (length(edge) - DoorWidth) / 2;
					const [ux, uz] = [(edge[2] - edge[0]) / length(edge), (edge[3] - edge[1]) / length(edge)];
					const places: number[] = [];

					for (let i = 0; Math.ceil(i / 2) * DoorShift <= space - (i ? 0.1 : 0); i++) {
						places.push(space + Math.ceil(i / 2) * DoorShift * (i % 2 ? 1 : -1));
					}

					// Right beside a window, where the steps above may jump over a narrow gap
					if (clear) {
						places.push(...frames.flatMap(w => [w.from - DoorWidth - 0.01, w.to + 0.01])
							.filter(p => p >= 0.1 && p <= 2 * space - 0.1));
						places.sort((p, q) => Math.abs(p - space) - Math.abs(q - space));
					}

					for (const place of places) {
						if (doorEdge || clear && coversDoor(frames, place)) {
							continue;
						}

						yield;

						const middle = place + DoorWidth / 2;

						if (isLevel(edge[0] + ux * middle, edge[1] + uz * middle, flush) &&
							isOpenTo(edge[0] + ux * middle, edge[1] + uz * middle, inward(edge), depth)) {
							doorEdge = edge;
							from = !coversDoor(frames, place) && frames.some(w => isUnderDoor(w, place)) ?
								makeRoomForFrame(frames, place, 2 * space) : place;
						}
					}
				}
			}
		}
	}

	if (!doorEdge) {
		return null;
	}

	const [ax, az] = doorEdge;
	const dx = (doorEdge[2] - ax) / length(doorEdge);
	const dz = (doorEdge[3] - az) / length(doorEdge);
	const to = from + DoorWidth;
	const [inX, inZ] = inward(doorEdge);
	const door = {x: ax + dx * (from + DoorWidth / 2), z: az + dz * (from + DoorWidth / 2), inX, inZ};
	const ground = getGround(door.x, door.z);

	// Too high above the street to step in
	if (ground !== null && level > ground + 1) {
		return null;
	}

	yield;

	const along = (v: Vertex): number => (v.position[0] - ax) * dx + (v.position[2] - az) * dz;
	// The door down to the street, the steps to it included, with its frame
	const way = {
		kind: 'door' as const, isWayIn: true, from: from - FrameWidth, to: to + FrameWidth,
		bottom: Math.min(level, ground ?? level), top: level + doorHeight
	};
	/** Does a painted shutter have to make way for the door? The one rule of mapmoor (#1203) */
	const isOnDoor = (triangle: Vertex[]): boolean => {
		const span = triangle.map(along);
		const heights = triangle.map(v => v.position[1]);

		return getMapmoor().fitOpenings([way, {
			kind: 'shutter' as const, isWayIn: false,
			from: Math.min(...span), to: Math.max(...span), bottom: Math.min(...heights), top: Math.max(...heights)
		}]).dropped.length > 0;
	};
	// what is still under the door, its frame or the steps is painted over, the whole window (#943)
	const covered = framesOf.get(doorEdge).all.filter(w => w.top > way.bottom && isUnderDoor(w, from));
	const vertices: Vertex[] = [];

	// The outside as it was, with the doorway cut out
	for (let i = 0; i + 3 <= source.length; i += 3) {
		if (i % VerticesAtOnce === 0) {
			yield;
		}

		let triangle = source.slice(i, i + 3);
		const inDoorWall = isUpright(cross(triangle[0].position, triangle[1].position, triangle[2].position)) &&
			triangle.every(v => Math.abs((v.position[0] - ax) * dz - (v.position[2] - az) * dx) < 0.08);

		if (!inDoorWall) {
			vertices.push(...triangle);
			continue;
		}

		// Where the door is there is no shutter: the whole panel turns into bare wall, down to the floor (#1169)
		if (isShutter(triangle[0]) && isOnDoor(triangle)) {
			triangle = triangle.map(v => ({...v, color: Cement, textureId: ExtrudedTextures.FacadePlasterWall}));
		}

		const middle = clip(clip(triangle, v => along(v) - from), v => to - along(v));
		const pieces = [
			clip(triangle, v => from - along(v)),
			clip(triangle, v => along(v) - to),
			clip(middle, v => v.position[1] - level - doorHeight),
			clip(middle, v => level - v.position[1])
		];

		vertices.push(...getMapmoor().paintOverWindows(pieces, covered, doorEdge as [number, number, number, number], plainOf).flatMap(fan));
	}

	const localId = source[0].localId;

	/** A flat four-sided piece seen from the side that the normal points to. Corners go around it */
	function quad(corners: number[][], normal: number[], textureId: number, color: number[]): void {
		const points = corners.map(position => ({
			position,
			uv: isUpright(normal) ?
				[(position[0] * -normal[2] + position[2] * normal[0]) / 4, position[1] / 4] :
				[position[0] / 4, position[2] / 4],
			normal,
			color,
			textureId,
			localId
		}));
		const n = cross(corners[0], corners[1], corners[2]);
		const front = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2];

		if (front * (winding || 1) < 0) {
			points.reverse();
		}

		vertices.push(...fan(points));
	}

	const wallColor = [222, 214, 196];

	// The floor is on the highest ground under the house: where the street at the door is lower, steps up to it
	const gap = ground === null ? 0 : level + FloorLift - ground;

	if (gap > FlushGap + FloorLift) {
		const count = Math.ceil(gap / StepRise);
		const at = (s: number, out: number, y: number): number[] => (
			[ax + dx * s - inX * out, y, az + dz * s - inZ * out]
		);

		for (let n = 0; n < count; n++) {
			const y = level + FloorLift - gap * n / count;
			const [near, far] = [n * StepDepth, (n + 1) * StepDepth];
			const bottom = ground - StepRise;

			quad([at(from, near, y), at(to, near, y), at(to, far, y), at(from, far, y)],
				[0, 1, 0], ExtrudedTextures.RoofConcrete, Cement);
			quad([at(from, far, bottom), at(to, far, bottom), at(to, far, y), at(from, far, y)],
				[-inX, 0, -inZ], ExtrudedTextures.RoofConcrete, Cement);

			for (const [s, side] of [[from, -1], [to, 1]]) {
				quad([at(s, near, bottom), at(s, far, bottom), at(s, far, y), at(s, near, y)],
					[dx * side, 0, dz * side], ExtrudedTextures.RoofConcrete, Cement);
			}
		}
	}

	for (const edge of edges) {
		yield;

		const [x0, z0, x1, z1] = edge;
		const [nx, nz] = inward(edge);
		const onDoorLine = [[x0, z0], [x1, z1]].every(([x, z]) => Math.abs((x - ax) * dz - (z - az) * dx) < 0.08);
		const at = (x: number, z: number, y: number): number[] => [x + nx * WallThickness, y, z + nz * WallThickness];
		const piece = (p: number, q: number, bottom: number): void => {
			const px = x0 + (x1 - x0) * p, pz = z0 + (z1 - z0) * p;
			const qx = x0 + (x1 - x0) * q, qz = z0 + (z1 - z0) * q;

			quad(
				[at(px, pz, bottom), at(qx, qz, bottom), at(qx, qz, level + height), at(px, pz, level + height)],
				[nx, 0, nz], ExtrudedTextures.FacadePlasterWall, wallColor
			);
		};

		if (!onDoorLine) {
			piece(0, 1, level);
			continue;
		}

		// Where the doorway starts and ends along this piece of the wall, from 0 to 1
		const s0 = (x0 - ax) * dx + (z0 - az) * dz;
		const s1 = (x1 - ax) * dx + (z1 - az) * dz;
		const [p, q] = [(from - s0) / (s1 - s0), (to - s0) / (s1 - s0)].sort((a, b) => a - b)
			.map(t => Math.max(0, Math.min(1, t)));

		if (p > 0) {
			piece(0, p, level);
		}

		if (q < 1) {
			piece(q, 1, level);
		}

		if (q > p) {
			piece(p, q, level + doorHeight);
		}
	}

	// The sides of the doorway, through the thickness of the wall
	for (const [t, facing] of [[from, 1], [to, -1]]) {
		const x = ax + dx * t, z = az + dz * t;
		const x2 = x + inX * WallThickness, z2 = z + inZ * WallThickness;

		quad(
			[[x, level, z], [x2, level, z2], [x2, level + doorHeight, z2], [x, level + doorHeight, z]],
			[dx * facing, 0, dz * facing], ExtrudedTextures.FacadePlasterWall, [150, 120, 95]
		);
	}

	/** Another building right outside this wall: up to where it reaches, or -Infinity */
	const getSharedTop = (e: number[]): number => {
		const [x, z] = inward(e);
		const px = (e[0] + e[2]) / 2 - x * 0.3;
		const pz = (e[1] + e[3]) / 2 - z * 0.3;

		return roofs.reduce((top, t, i) => roofTops[i] > top && isOnTriangle(px, pz, t) ? roofTops[i] : top, -Infinity);
	};
	const isShared = (e: number[]): boolean => getSharedTop(e) > -Infinity;

	/**
	 * A high block of flats, whose floors are worked out one by one (#1189). Null if there is no plan for it
	 * @param ground the ground floor, with its windows
	 * @param first the height of the next floor
	 */
	function *planTower(ground: FloorShape, first: number, eaves: number, storeys: number): Generator<void, House | null> {
		const outlines = new Outlines(source);
		const floors = [ground];

		for (let y = first; floors.length < MostStoreys && eaves - y >= LeastStorey; y += UpperStorey) {
			yield;

			const sides = outlines.get(y + 1);

			if (!sides) {
				break;
			}

			floors.push({sides, floorHeight: y, ceilingHeight: Math.min(y + UpperStorey - SlabThickness, eaves - 0.05)});
		}

		const windows: Map<Side, SideWindows> = new Map();

		for (const side of new Set(floors.slice(1).flatMap(({sides}) => sides))) {
			yield;

			const edge = [side.ax, side.az, side.bx, side.bz];

			windows.set(side, {walls: readWindowWalls(source, edge, WindowTextures), from: getSharedTop(edge)});
		}

		return yield* planTowerInSteps({floors, unit: 1, meter, seed, door}, storeys, createWindowFinder(windows));
	}

	/** Null for a house of an odd shape: two outlines, or lines that do not meet */
	function *plan(): Generator<void, House | null> {
		const outline = chainSides(edges.map(e => [...e]), WallThickness);

		if (!outline) {
			return null;
		}

		addGap(
			outline, [ax + dx * from, az + dz * from], [ax + dx * to, az + dz * to], level + FloorLift, level + doorHeight, 'door'
		);

		const floors: FloorShape[] = [{sides: outline, floorHeight: level + FloorLift, ceilingHeight: level + height}];
		// The upper floors start over the walkway too, whose ceiling may be higher than that of the room
		const under = Math.max(level + height, room.length ? ceiling : 0);
		const eaves = getEaves(source, level, under, room.length > 0);
		const base = under + SlabThickness;

		for (let y = base; floors.length < MaxStoreys && eaves - y >= LeastStorey; y += UpperStorey) {
			yield;

			const sides = chainSides(getOutline(source, y + 1), WallThickness);

			if (!sides) {
				break;
			}

			floors.push({sides, floorHeight: y, ceilingHeight: Math.min(y + UpperStorey - SlabThickness, eaves - 0.05)});
		}

		const storeys = Math.max(floors.length, 1 + Math.floor((eaves - base - LeastStorey) / UpperStorey + 1));
		const area = coverFloor(getCorners(outline)).reduce((sum, [a, b, c]) => (
			sum + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
		), 0) / meter ** 2;
		const isFlats = isBlock(storeys, area, noHome);

		yield* addWindows(floors.slice(0, 1));

		const isTower = isFlats && floors.length === MaxStoreys && storeys > MaxStoreys;

		if (isTower) {
			const tower = yield* planTower(floors[0], base, eaves, storeys);

			if (tower) {
				return tower;
			}
		}

		yield* addWindows(floors.slice(1));

		const request = {floors, unit: 1, meter, seed, door};
		const block = isFlats && !isTower ? yield* planBlockInSteps(request, storeys) : null;

		return block ?? (yield* planHouseInSteps(request));
	}

	/** The same windows as outside, except where there is a neighbor or the front door */
	function *addWindows(floors: FloorShape[]): Generator<void> {
		for (const {sides, floorHeight, ceilingHeight} of floors) {
			for (const side of sides) {
				yield;

				const edge = [side.ax, side.az, side.bx, side.bz];
				const windows = isShared(edge) ? [] : findWindows(source, edge, floorHeight, ceilingHeight);

				side.gaps.push(...windows
					.filter(w => side.gaps.every(gap => w.to < gap.from - 0.2 || w.from > gap.to + 0.2))
					.map(w => ({...w, kind: 'window' as const})));
			}
		}
	}

	const house = hasRooms ? yield* plan() : null;
	const ceilingFloor = house ? coverFloor(getCorners(house.storeys[0].sides), house.storeys[1]?.hole) : floor;

	for (const [triangles, y, up, textureId, color] of [
		[floor, level + FloorLift, 1, ExtrudedTextures.RoofConcrete, [196, 180, 160]],
		[ceilingFloor, level + height, -1, ExtrudedTextures.FacadePlasterWall, [235, 232, 224]]
	] as [number[][][], number, number, number, number[]][]) {
		for (const t of triangles) {
			const points = t.map(([x, z]) => [x, y, z]);

			// A triangle is a four-sided piece with two corners in one place
			quad([points[0], points[1], points[2], points[2]], [0, up, 0], textureId, color);
		}
	}

	const walls = edges.map(e => {
		const [inX, inZ] = inward(e);

		return {ax: e[0], az: e[1], bx: e[2], bz: e[3], inX, inZ};
	});

	const opened: OpenedBuilding = {vertices, floor, walls, ceilingHeight: level + height, floorHeight: level + FloorLift, door, ...(landAbove && {landAbove})};

	if (house) {
		return {...opened, house};
	}

	const openings: Opening[] = [];

	for (const [index, edge] of edges.entries()) {
		yield;

		const [x0, z0, x1, z1] = edge;
		const l = length(edge);
		let gap: number[] = null;

		if ([[x0, z0], [x1, z1]].every(([x, z]) => Math.abs((x - ax) * dz - (z - az) * dx) < 0.08)) {
			const s0 = (x0 - ax) * dx + (z0 - az) * dz;
			const s1 = (x1 - ax) * dx + (z1 - az) * dz;
			const [p, q] = [(from - s0) / (s1 - s0), (to - s0) / (s1 - s0)].sort((a, b) => a - b)
				.map(t => Math.max(0, Math.min(1, t)) * l);

			if (q > p) {
				gap = [p, q];
				openings.push({wall: index, from: p, to: q, bottom: level, top: level + doorHeight, kind: 'door'});
			}
		}

		// Nobody looks out into the neighbor's house
		if (!isShared(edge)) {
			for (const window of findWindows(source, edge, level, level + height)) {
				if (!gap || window.to < gap[0] - 0.2 || window.from > gap[1] + 0.2) {
					openings.push({wall: index, kind: 'window', ...window});
				}
			}
		}
	}

	const shell: RoomShell = {
		walls: walls.map(({ax: x0, az: z0, bx: x1, bz: z1, inX: nx, inZ: nz}) => ({
			ax: x0 + nx * WallThickness, az: z0 + nz * WallThickness,
			bx: x1 + nx * WallThickness, bz: z1 + nz * WallThickness,
			inX: nx, inZ: nz
		})),
		floor, ceiling: floor, floorHeight: level + FloorLift, ceilingHeight: level + height,
		openings, seed, unit: 1, hasLamps: true
	};

	return {...opened, shell};
}
