// The cars standing in the bays of parking lots (#1324). mapmoor lays the bays out, in the worker; which of them are taken and by what
// is worked out on the page, from where the bay is: everybody sees the same cars there. Every number here is 估, a guess
import type {MapmoorApi} from "../mapmoor";
import {CarKinds, pickCarKind, RoadRank} from "./cars";
import type {Lane} from "./traffic";
import {Tuning} from "./tuning";

type Point = [number, number];

/** A parking lot of the map, in map units from the corner of the tile */
export interface MappedLot {
	outline: Point[];
	/** Outlines of what is built on it or reaches over it */
	buildings: Point[][];
	/** What stands about there: trees, poles */
	things: Point[];
}

interface LotRoad {
	points: Point[];
	half: number;
	isBridge?: boolean;
}

/** One bay after the other: x and z of its middle, which way a car in it faces that drove in nose first */
const Stride = 3;
/** Map units */
const TileSize = 611.4962158203125;
const Corners: Point[] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];

/** Where a line crosses an outline */
function getCrossings(line: Point[], outline: Point[]): Point[] {
	const found: Point[] = [];

	for (let i = 1; i < line.length; i++) {
		const [[ax, az], [bx, bz]] = [line[i - 1], line[i]];

		outline.forEach(([cx, cz], n) => {
			const [dx, dz] = outline[(n + 1) % outline.length];
			const slope = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
			const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / slope;
			const s = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / slope;

			if (slope !== 0 && t >= 0 && t <= 1 && s >= 0 && s <= 1) {
				found.push([ax + (bx - ax) * t, az + (bz - az) * t]);
			}
		});
	}

	return found;
}

/** Does a strip along this line, `half` to each side, lie over a rectangle `long` by `wide` around (x, z) */
function runsOver(points: Point[], half: number, x: number, z: number, dx: number, dz: number, long: number, wide: number): boolean {
	const reach = [long / 2 + half, wide / 2 + half];

	return points.some(([bx, bz], i) => {
		if (i === 0) {
			return false;
		}

		const [ax, az] = points[i - 1];
		const from = [(ax - x) * dx + (az - z) * dz, (az - z) * dx - (ax - x) * dz];
		const to = [(bx - x) * dx + (bz - z) * dz, (bz - z) * dx - (bx - x) * dz];
		let [enters, leaves] = [0, 1];

		for (const axis of [0, 1]) {
			const way = to[axis] - from[axis];

			if (way === 0) {
				if (Math.abs(from[axis]) >= reach[axis]) {
					return false;
				}

				continue;
			}

			const [a, b] = [(-reach[axis] - from[axis]) / way, (reach[axis] - from[axis]) / way];

			enters = Math.max(enters, Math.min(a, b));
			leaves = Math.min(leaves, Math.max(a, b));
		}

		return enters < leaves;
	});
}

/** From a wall to the bays, and the smallest piece of a lot with room for a car and the way to it: meters, square meters */
const WallGap = 0.3;
const SmallestLot = 25;
/** A trunk or a pole is so wide to each side, meters */
const ThingHalf = 0.2;

/** The bays of the lots of a tile, flat to hand over from the worker; null without any */
export function packBays(
	lots: MappedLot[], roads: LotRoad[], scale: number, {layoutParkingLot, getPolygonTools}: Pick<MapmoorApi, 'layoutParkingLot' | 'getPolygonTools'>
): Float32Array | null {
	const toMeters = (points: Point[]): Point[] => points.map(([x, z]): Point => [x / scale, z / scale]);
	const ways = roads.filter(({isBridge}) => !isBridge).map(({points, half}) => ({points: toMeters(points), half: half / scale}));
	const size = TileSize / scale;
	const {getArea, grow, subtract, getPieces} = getPolygonTools();
	const things = lots.flatMap(lot => toMeters(lot.things));
	const data: number[] = [];

	// what is left around the houses, as plain outlines: laid out much faster than with each house as a hole
	const pieces = lots.flatMap(({outline, buildings}) => {
		const lot = getArea([toMeters(outline)]);

		return getPieces(buildings.length > 0 ? subtract(lot, grow(getArea(buildings.map(toMeters)), WallGap, false)) : lot, SmallestLot);
	});

	for (const {outer, holes} of pieces) {
		const gates = ways.flatMap(({points}) => getCrossings(points, outer));
		const {bays, bayWidth, bayDepth} = layoutParkingLot({outline: outer, holes, gates});

		for (const {x, z, dx, dz} of bays) {
			// a lot over the border is laid out in both tiles, each its own part of it
			const isOwn = Corners.every(([a, b]) => {
				const [px, pz] = [x + (dx * a * bayDepth - dz * b * bayWidth) / 2, z + (dz * a * bayDepth + dx * b * bayWidth) / 2];

				return px >= 0 && pz >= 0 && px <= size && pz <= size;
			});

			// the aisles on the map are not always those of the plan
			if (isOwn && !ways.some(({points, half}) => runsOver(points, half, x, z, dx, dz, bayDepth, bayWidth)) &&
				!things.some(thing => runsOver([thing, thing], ThingHalf, x, z, dx, dz, bayDepth, bayWidth))) {
				data.push(x * scale, z * scale, Math.atan2(dx, dz));
			}
		}
	}

	return data.length > 0 ? new Float32Array(data) : null;
}

/** What fits a bay. By the sizes of the list, not of the models: those come at any time, and the cars must not change */
const BayKinds: ReadonlySet<number> = new Set(CarKinds.flatMap(({length, width}, i) => length < 5.3 && width < 2 ? [i] : []));
/** Back first, as about half of them are */
const BackedIn = 0.5;
/** Nobody stands quite in the middle: meters along and across, radians */
const Off: [number, number, number] = [0.25, 0.12, 0.035];

/** Bays lie in a pattern, so numbers made from their places do too: stirred until neighbours have nothing in common */
function createRandom(x: number, z: number): () => number {
	let state = Math.imul(x, 0x9E3779B1) ^ Math.imul(z, 0x85EBCA77);

	return () => {
		state = state + 0x6D2B79F5 | 0;

		let mixed = Math.imul(state ^ state >>> 15, state | 1);

		mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61);

		return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
	};
}

/** The cars of the bays, each on a lane of its own that leads nowhere: RideSystem takes them from there. `offsetX`, `offsetZ`: the corner of the tile */
export function createParked(bays: Float32Array, offsetX: number, offsetZ: number, scale: number): Lane[] {
	const lanes: Lane[] = [];

	for (let i = 0; i < bays.length; i += Stride) {
		const [x, z, nose] = bays.subarray(i, i + Stride);
		const random = createRandom(Math.round((x + offsetX) * 10), Math.round((z + offsetZ) * 10));

		if (random() >= Tuning.traffic.parkedShare) {
			continue;
		}

		let kind = pickCarKind(RoadRank.Lane, random());

		while (!BayKinds.has(kind)) {
			kind = pickCarKind(RoadRank.Lane, random());
		}

		const {length, paints} = CarKinds[kind];
		const paint = Math.floor(random() * paints.length);
		const [along, across, askew] = Off.map(most => (random() * 2 - 1) * most);
		const heading = nose + askew + (random() < BackedIn ? Math.PI : 0);
		const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
		const [px, pz] = [x + offsetX + (dx * along - dz * across) * scale, z + offsetZ + (dz * along + dx * across) * scale];
		const ends = [-1, 1].map((side): Point => [px + dx * side * length / 2 * scale, pz + dz * side * length / 2 * scale]);

		lanes.push({
			road: {points: ends, half: 0, kerb: 0, oneway: true, rank: RoadRank.Lane},
			length,
			vehicles: [{type: 'car', kind, paint, rider: i, length, s: length / 2, forward: true, left: true, askew: 0}]
		});
	}

	return lanes;
}

/** 估：so many at most. All cars share one list of wheels for the graphics card, and a big lot would fill it; a phone has less to draw with */
export const MostParked = 60;
export const MostParkedOnPhone = 30;

/** The nearest ones within `reach`, without those somebody has taken */
export function pickParked(lanes: Lane[], x: number, z: number, reach: number, most: number = MostParked): Lane[] {
	return lanes.filter(({vehicles}) => vehicles.length > 0)
		.map(lane => ({lane, distance: Math.hypot(lane.road.points[0][0] - x, lane.road.points[0][1] - z)}))
		.filter(({distance}) => distance < reach)
		.sort((a, b) => a.distance - b.distance)
		.slice(0, most)
		.map(({lane}) => lane);
}
