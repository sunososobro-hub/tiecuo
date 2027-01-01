import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import Tile3DProjectedGeometry, {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import {VectorPolylineDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

/**
 * Where the wood stands (#250), for the dense wood of the new engine: one number per pixel, how many meters it is from
 * there to the nearest open place (a road, a river, a house, the edge of the wood); less than 0 on the open place itself.
 * Trees keep a few meters away, shrubs and silvergrass grow up to the road.
 */

/** Pixels per tile side with one more on each side, the same as in `BuiltUpLand`. Rows go north, columns east */
export const RoomSize = 256;
const Padding = 1;
/** Farther than this is all the same. Meters */
export const RoomReach = 16;
export const RoomLowest = -4;
const TileSize = 611.4962158203125;
const Pixel = TileSize / (RoomSize - Padding * 2);

/** Shrubs and young trees may stand under wires, tall trees may not */
const WireHalf = 5;
const WireRoom = 1.8;
const TowerHalf = 4;
/** On a trail the crowns meet overhead: the trees come this much closer than to a road */
const TrailCloseness = 2.2;
/** Beside a ditch lies its concrete rim, and ferns reach over it (mapmoor#82). Meters */
const DitchBeside = 0.6;

type Point = [number, number];

/** Calls back for every pixel whose middle lies in the rings, by the even-odd rule. x: north, y: east */
function fill(rings: Point[][], paint: (index: number) => void): void {
	const edges = rings.flatMap(ring => ring.map((a, i) => [a, ring[(i + 1) % ring.length]]))
		.filter(([a, b]) => a[0] !== b[0]);

	if (edges.length === 0) {
		return;
	}

	const toRow = (x: number): number => x / Pixel + Padding - 0.5;
	const first = Math.max(0, Math.ceil(toRow(edges.reduce((least, [a, b]) => Math.min(least, a[0], b[0]), Infinity))));
	const last = Math.min(RoomSize - 1, Math.floor(toRow(edges.reduce((most, [a, b]) => Math.max(most, a[0], b[0]), -Infinity))));

	for (let row = first; row <= last; row++) {
		const x = (row + 0.5 - Padding) * Pixel;
		const crossings = edges.filter(([a, b]) => (a[0] <= x) !== (b[0] <= x))
			.map(([a, b]) => toRow(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])))
			.sort((a, b) => a - b);

		for (let i = 0; i + 1 < crossings.length; i += 2) {
			const end = Math.min(RoomSize - 1, Math.floor(crossings[i + 1]));

			for (let column = Math.max(0, Math.ceil(crossings[i])); column <= end; column++) {
				paint(row * RoomSize + column);
			}
		}
	}
}

/** Meters from every pixel of the wood to the nearest one that is not, in two sweeps */
function spread(room: Float32Array): void {
	const straight = Pixel;
	const slanting = Pixel * Math.SQRT2;
	const last = RoomSize - 1;

	for (const sign of [1, -1]) {
		for (let n = 0; n < room.length; n++) {
			const at = sign > 0 ? n : room.length - 1 - n;
			const column = at % RoomSize;
			const hasRow = n >= RoomSize;
			const back = at - RoomSize * sign;
			let least = room[at];

			if (least > 0) {
				if (sign > 0 ? column > 0 : column < last) {
					least = Math.min(least, room[at - sign] + straight);
				}

				if (hasRow) {
					least = Math.min(least, room[back] + straight);

					if (column > 0) {
						least = Math.min(least, room[back - 1] + slanting);
					}

					if (column < last) {
						least = Math.min(least, room[back + 1] + slanting);
					}
				}

				room[at] = least;
			}
		}
	}
}

/** @param limit the room at a distance from the line, in meters */
function keepAway(room: Float32Array, a: Point, b: Point, reach: number, limit: (distance: number) => number): void {
	const toPixel = (meters: number): number => meters / Pixel + Padding - 0.5;
	const range = (from: number, to: number): Point => [
		Math.max(0, Math.ceil(toPixel(Math.min(from, to) - reach))),
		Math.min(RoomSize - 1, Math.floor(toPixel(Math.max(from, to) + reach)))
	];
	const [firstRow, lastRow] = range(a[0], b[0]);
	const [firstColumn, lastColumn] = range(a[1], b[1]);
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const square = dx * dx + dy * dy || 1;

	for (let row = firstRow; row <= lastRow; row++) {
		for (let column = firstColumn; column <= lastColumn; column++) {
			const x = (row + 0.5 - Padding) * Pixel - a[0];
			const y = (column + 0.5 - Padding) * Pixel - a[1];
			const t = Math.max(0, Math.min(1, (x * dx + y * dy) / square));
			const at = row * RoomSize + column;

			room[at] = Math.min(room[at], limit(Math.hypot(x - dx * t, y - dy * t)));
		}
	}
}

function getLimit({type, pathType, width = 2, judged}: VectorPolylineDescriptor, scale: number): {
	reach: number;
	limit: (distance: number) => number;
} | null {
	const half = width / 2 * scale;

	switch (type) {
		case 'powerLine':
			return {
				reach: WireHalf * scale + RoomReach,
				limit: distance => Math.max(WireRoom * scale, distance - WireHalf * scale)
			};
		case 'waterway': {
			const side = judged?.type === 'ditch' ? half + DitchBeside * scale : half;

			return {reach: side + RoomReach, limit: distance => (distance - side) * TrailCloseness};
		}
		case 'path': {
			const isTrail = pathType === 'footway' || pathType === 'cycleway';
			// Sleepers and gravel are wider than the rails
			const side = pathType === 'railway' ? half + 1.5 * scale : half;

			return {reach: side + RoomReach, limit: distance => (distance - side) * (isTrail ? TrailCloseness : 1)};
		}
	}

	return null;
}

const getRings = ({rings}: VectorArea): Point[][] => rings.map(({nodes}) => nodes.map(({x, y}): Point => [x, y]));

/**
 * @param collection in the coordinates of the tile, x north and y east
 * @param scale map units per meter here
 * @param laid what lies on the ground: streets with their corners, sidewalks, the concrete in front of houses
 * @returns 0 to 255 stand for `RoomLowest` to `RoomReach`; null where the tile has no wood
 */
export default function getForestRoom(
	{areas, polylines, nodes}: VectorFeatureCollection, scale: number, laid: Pick<Tile3DProjectedGeometry, 'zIndex' | 'positionBuffer'>[] = []
): Uint8Array | null {
	const woods = areas.filter(({descriptor}) => descriptor.type === 'forest');

	if (woods.length === 0) {
		return null;
	}

	const room = new Float32Array(RoomSize * RoomSize);

	for (const wood of woods) {
		fill(getRings(wood), i => room[i] = RoomReach + Pixel);
	}

	for (const area of areas) {
		if (area.descriptor.type !== 'forest' && area.descriptor.type !== 'shrubbery') {
			fill(getRings(area), i => room[i] = 0);
		}
	}

	for (const {zIndex, positionBuffer: p} of laid) {
		for (let i = 0; zIndex >= ZIndexMap.FootwayArea && i < p.length; i += 9) {
			fill([[[p[i], p[i + 2]], [p[i + 3], p[i + 5]], [p[i + 6], p[i + 8]]]], at => room[at] = 0);
		}
	}

	spread(room);

	for (let i = 0; i < room.length; i++) {
		// Measured between the middles of pixels, and the edge is halfway
		room[i] -= Pixel / 2;
	}

	for (const {descriptor, nodes: line} of polylines) {
		const rule = getLimit(descriptor, scale);

		for (let i = 1; rule && i < line.length; i++) {
			keepAway(room, [line[i - 1].x, line[i - 1].y], [line[i].x, line[i].y], rule.reach, rule.limit);
		}
	}

	for (const {descriptor, x, y} of nodes) {
		if (descriptor.type === 'transmissionTower') {
			keepAway(room, [x, y], [x, y], TowerHalf * scale + RoomReach, distance => distance - TowerHalf * scale);
		}
	}

	return Uint8Array.from(room, meters => (
		Math.round((Math.max(RoomLowest, Math.min(RoomReach, meters)) - RoomLowest) / (RoomReach - RoomLowest) * 255)
	));
}

/** Meters of room at a place in the tile, from 0 to 1 towards the north and the east */
export function readForestRoom(room: Uint8Array, north: number, east: number): number {
	const row = north * (RoomSize - Padding * 2) + Padding - 0.5;
	const column = east * (RoomSize - Padding * 2) + Padding - 0.5;
	const r = Math.min(RoomSize - 2, Math.floor(row));
	const c = Math.min(RoomSize - 2, Math.floor(column));
	const [u, v] = [row - r, column - c];
	const at = r * RoomSize + c;

	return (
		(room[at] * (1 - v) + room[at + 1] * v) * (1 - u) +
		(room[at + RoomSize] * (1 - v) + room[at + RoomSize + 1] * v) * u
	) / 255 * (RoomReach - RoomLowest) + RoomLowest;
}
