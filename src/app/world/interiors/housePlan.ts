import Earcut from "earcut";
// The same random numbers as the furniture and the sample street
import {createRandom} from "../../../street/interior";
import {finish} from "~/lib/steps";
import type {Furniture} from "./furnish";
import {isHome} from "./roomPlan";

// Where the stairs and the inside walls of a house go: pure rules over the outline of every floor, no pictures. The
// same seed gives the same house. Units are those of the map tile; `unit` is one meter. The outlines come from
// openBuilding.ts and partHouse.ts, what stands in the way from it is made in WalkCollision.ts

export type Point = [number, number];

export interface Gap {
	/** Along the side it is in, from its a end */
	from: number;
	to: number;
	bottom: number;
	top: number;
	/** `view` is a hole in the front that one really looks out of, `window` only looks like one */
	kind: 'window' | 'view' | 'door' | 'gap';
}

/** One side of a room, going around it so that the room is on the left of (dx, dz) -> (-dz, dx) */
export interface Side {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	/** The way into the room */
	inX: number;
	inZ: number;
	/** From the line to what one sees of the wall */
	inset: number;
	gaps: Gap[];
	/** Between two rooms */
	isPartition: boolean;
}

export interface FloorShape {
	sides: Side[];
	floorHeight: number;
	ceilingHeight: number;
}

/** A straight flight: a rectangle along a wall, over which one climbs from one end to the other */
export interface Flight {
	/** The middle of its lower edge */
	x: number;
	z: number;
	/** The way up, one long */
	upX: number;
	upZ: number;
	/** Towards the side that is open to the room, one long */
	openX: number;
	openZ: number;
	width: number;
	run: number;
	bottom: number;
	top: number;
}

export interface Partition {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	/** The doorway, along it from its a end */
	from: number;
	to: number;
	lintel: number;
	/** No doorway in it: between two flats, or around a shaft (blockPlan.ts) */
	isSolid?: boolean;
}

/** A household of its own on one floor: the numbers of its rooms, the one behind its door first */
export interface Flat {
	rooms: number[];
}

/** The lift on one floor: the middle of its door and the way out of it */
export interface Lift {
	x: number;
	z: number;
	inX: number;
	inZ: number;
}

export interface Storey extends FloorShape {
	rooms: Side[][];
	partitions: Partition[];
	/** Only of a block of flats (blockPlan.ts). Room 0 is the hall with the stairs there, and what is in no flat is shared */
	flats?: Flat[];
	lift?: Lift;
	/** Four corners of the hole that the flight from below comes through */
	hole: Point[] | null;
	/** Above the ground floor: put in when somebody comes near (houseRooms.ts) */
	furniture?: Furniture[];
	/** Of a floor that is only worked out while somebody is near it (`House.planFloor`): its outline without any windows */
	bare?: Side[];
}

/** Whether the rooms of this floor are there. What one stands on is there always: the outline, the heights and the hole of the stairs */
export const isPlanned = ({rooms}: Pick<Storey, 'rooms'>): boolean => rooms.length > 0;

/** Forgets the rooms of a floor that nobody is near to any more. `House.planFloor` gives the same ones again */
export function forgetFloor(storey: Storey): void {
	if (storey.bare) {
		Object.assign(storey, {sides: storey.bare, rooms: [], partitions: [], flats: [], lift: undefined, furniture: undefined});
	}
}

export interface House {
	storeys: Storey[];
	/** The one at i goes from storey i to the next */
	flights: Flight[];
	unit: number;
	/** Map units in one real meter, only for judging how large a home and its rooms are; `unit` where it is not given */
	meter?: number;
	seed: number;
	/** Only of a townhouse made of parts: its place in the buffers of its tile */
	key?: string;
	/** And where it stands: the middle of its front, the turn, half the width between its walls, and how far behind the front its back wall, the ground floor and the floors above are */
	frame?: {x: number; z: number; turn: number; halfWidth: number; back: number; ground: number; upper: number};
	/** The least and the greatest x, then z */
	bounds: [number, number, number, number];
	/** Only of a high block of flats (#1189): puts the rooms into the floor of this number, 1 or higher */
	planFloor?: (level: number) => Generator<void>;
}

export interface HouseRequest {
	floors: FloorShape[];
	unit: number;
	/** The map is Mercator, whose units are shorter than real meters away from the equator (#1189) */
	meter?: number;
	seed: number;
	/** The front door, and the way in */
	door: {x: number; z: number; inX: number; inZ: number};
	/** Where the stairs go, if that is settled already: only the flat part of a flight is read */
	stairs?: Pick<Flight, 'x' | 'z' | 'upX' | 'upZ' | 'openX' | 'openZ'>;
}

/** Meters. A person is 0.8 wide on the map, which is up to 0.8 m */
export const StairWidth = 1;
export const StairRun = 3.6;
/** Kept free at both ends of a flight and along its open side */
export const Landing = 0.95;
/** No inside wall and no doorway comes nearer to the open side of a flight than the landing and this much: the rail stands out a little, and one has to get past */
export const SideRoom = 0.2;
export const PartitionThickness = 0.12;
export const InnerDoorWidth = 1.1;
export const InnerDoorHeight = 2.2;
export const RailHeight = 0.95;
/** From the line along the inner corners of the steps down to the underside of a flight, as in the model */
export const FlightThickness = 0.16;
/** In the model of the stairs */
const Steps = 18;

export const DoorClearance = 0.95;
export const JambWidth = 0.18;
const EntranceWidth = 1.7;
const EntranceDepth = 1.9;
const MinRoomDepth = 2.6;
const MinRoomArea = 9;
/** Rooms bigger than this, in square meters, are divided */
const BigRoom = 26;
/** The same in a home: its living room may well be this large */
const BigHomeRoom = 40;
const MaxRooms = 6;
/** In a home (roomPlan.ts): every room but the bathroom is at least this many square meters, about 3 x 3 */
const LeastHomeRoom = 8;
/** A bathroom of a home: its least depth in meters, and its least, wanted and largest size in square meters. The shower stall is 1.32 deep, and an outer wall of a house of the map takes 0.2 of it */
const BathDepth = 1.7;
const [LeastBath, WantedBath, MostBath] = [3.5, 5, 7.5];
/** Where no cut gives a bathroom that small */
const LargestBath = 11;
/** What a bathroom is cut off keeps at least this many square meters: a narrow house has a small kitchen */
const LeastBesideBath = 6.5;
/** A home is divided again, at most this often, while a floor of it has no bathroom */
const Attempts = 3;
/** And a flat of a block, which has no other floor to have one on */
export const FlatAttempts = 4;
/** Doorways of a home that lie closer than this to one line, meters, show one room straight through the other */
const DoorOffset = 0.8;
const SearchStep = 0.2;
/** A window behind the stairs is as bad as a flight this many meters farther from its corner */
const WindowPenalty = 2;
/** Where a wall is wanted, as a share of the room. Chosen between these */
const [LeastShare, MostShare] = [0.35, 0.65];

export const lengthOf = ({ax, az, bx, bz}: {ax: number; az: number; bx: number; bz: number}): number => Math.hypot(bx - ax, bz - az);

export const getCorners = (sides: Side[]): Point[] => sides.map(({ax, az}) => [ax, az]);

export const getSignedArea = (ring: Point[]): number => ring.reduce((sum, [x, z], i) => {
	const [nx, nz] = ring[(i + 1) % ring.length];

	return sum + (x * nz - nx * z) / 2;
}, 0);

export function isInRing(x: number, z: number, ring: Point[]): boolean {
	let isInside = false;

	ring.forEach(([ax, az], i) => {
		const [bx, bz] = ring[(i + 1) % ring.length];

		if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) {
			isInside = !isInside;
		}
	});

	return isInside;
}

/** Whether a line along one of the sides of `shape` keeps the two apart */
function isApart(shape: Point[], a: Point[], b: Point[]): boolean {
	for (let i = 0; i < shape.length; i++) {
		const from = shape[i];
		const to = shape[(i + 1) % shape.length];
		const nx = to[1] - from[1];
		const nz = from[0] - to[0];
		let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;

		for (const point of a) {
			const d = point[0] * nx + point[1] * nz;

			a0 = Math.min(a0, d);
			a1 = Math.max(a1, d);
		}

		for (const point of b) {
			const d = point[0] * nx + point[1] * nz;

			b0 = Math.min(b0, d);
			b1 = Math.max(b1, d);
		}

		const slack = 1e-6 * Math.hypot(nx, nz);

		if (!(a0 < b1 - slack && b0 < a1 - slack)) {
			return true;
		}
	}

	return false;
}

/** Do two convex shapes overlap: separating axes along their sides. Asked thousands of times for a house (#711) */
export const overlaps = (a: Point[], b: Point[]): boolean => !isApart(a, a, b) && !isApart(b, a, b);

/** Triangles of a floor, seen from above, with a hole left out */
export function coverFloor(ring: Point[], hole: Point[] | null = null): Point[][] {
	const points = [...ring, ...hole ?? []];
	const indices = Earcut(points.flat(), hole ? [ring.length] : null, 2);

	return Array.from({length: indices.length / 3}, (_, i) => indices.slice(i * 3, i * 3 + 3).map(k => points[k]));
}

/** The lines of an outline put one after the other, all turned the same way. Null if they are not one closed ring */
export function chainSides(lines: number[][], inset: number): Side[] | null {
	const left = lines.filter(([ax, az, bx, bz]) => Math.hypot(bx - ax, bz - az) > 0.02);
	const near = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;

	if (left.length < 3) {
		return null;
	}

	const [first] = left.splice(0, 1);
	const ring: Point[] = [[first[0], first[1]]];
	let end: Point = [first[2], first[3]];

	while (left.length) {
		const i = left.findIndex(([ax, az, bx, bz]) => near(end, [ax, az]) || near(end, [bx, bz]));

		if (i < 0) {
			return null;
		}

		const [[ax, az, bx, bz]] = left.splice(i, 1);

		ring.push(end);
		end = near(end, [ax, az]) ? [bx, bz] : [ax, az];
	}

	return near(end, ring[0]) ? createSides(ring, inset) : null;
}

/** Neighbors in one line become one side */
export function createSides(corners: Point[], inset: number): Side[] {
	const ring = corners.filter(([x, z], i) => {
		const [px, pz] = corners[(i + corners.length - 1) % corners.length];
		const [nx, nz] = corners[(i + 1) % corners.length];

		return Math.abs((x - px) * (nz - pz) - (z - pz) * (nx - px)) > 0.01 * Math.hypot(nx - px, nz - pz);
	});

	if (getSignedArea(ring) < 0) {
		ring.reverse();
	}

	return ring.map(([ax, az], i) => {
		const [bx, bz] = ring[(i + 1) % ring.length];
		const l = Math.hypot(bx - ax, bz - az) || 1;

		return {ax, az, bx, bz, inX: -(bz - az) / l, inZ: (bx - ax) / l, inset, gaps: [], isPartition: false};
	});
}

/** The strip that a wall takes away from the room */
const getBand = ({ax, az, bx, bz, inX, inZ, inset}: Side): Point[] => (
	[[ax, az], [bx, bz], [bx + inX * inset, bz + inZ * inset], [ax + inX * inset, az + inZ * inset]]
);

/** Is the whole shape inside the room and off its walls? */
export function isFree(shape: Point[], sides: Side[]): boolean {
	const ring = getCorners(sides);
	const middle: Point = [0, 1].map(k => shape.reduce((sum, p) => sum + p[k], 0) / shape.length) as Point;
	const [low, high] = [Math.min, Math.max].map(pick => [0, 1].map(k => shape.reduce((best, p) => pick(best, p[k]), shape[0][k])));
	/** Most walls are nowhere near, and need no closer look (#1189) */
	const isFar = ({ax, az, bx, bz, inset}: Side): boolean => {
		const reach = inset + 0.01;

		return (ax < bx ? ax : bx) > high[0] + reach || (ax < bx ? bx : ax) < low[0] - reach ||
			(az < bz ? az : bz) > high[1] + reach || (az < bz ? bz : az) < low[1] - reach;
	};

	return [...shape, middle].every(([x, z]) => (
		// a corner may lie on the wall itself
		isInRing(x + (middle[0] - x) * 1e-4, z + (middle[1] - z) * 1e-4, ring)
	)) && sides.every(side => (
		isFar(side) || (side.inset > 1e-3 ? !overlaps(shape, getBand(side)) : !cutsThrough(shape, side))
	));
}

/** Does a line run through the inside of the shape? */
function cutsThrough(shape: Point[], {ax, az, bx, bz, inX, inZ}: Side): boolean {
	const e = 1e-3;

	return overlaps(shape, [[ax - inX * e, az - inZ * e], [bx - inX * e, bz - inZ * e], [bx + inX * e, bz + inZ * e], [ax + inX * e, az + inZ * e]]) &&
		shape.some(([x, z]) => (x - ax) * inX + (z - az) * inZ < -2 * e);
}

/** A part of the ground around a flight: along it from its foot, across it from its middle to the open side */
export function getStrip({x, z, upX, upZ, openX, openZ}: Flight, from: number, to: number, left: number, right: number): Point[] {
	const at = (along: number, across: number): Point => [x + upX * along + openX * across, z + upZ * along + openZ * across];

	return [at(from, left), at(to, left), at(to, right), at(from, right)];
}

/** The steps, the landings at both ends and the way along the open side */
export function getStairArea(flight: Flight, unit: number): Point[] {
	const landing = Landing * unit;

	return getStrip(flight, -landing, flight.run + landing, -flight.width / 2, flight.width / 2 + landing);
}

export const getStairHole = (flight: Flight): Point[] => getStrip(flight, 0, flight.run, -flight.width / 2, flight.width / 2);

export function getEntrance({x, z, inX, inZ}: HouseRequest['door'], unit: number): Point[] {
	const [w, d] = [EntranceWidth / 2 * unit, EntranceDepth * unit];

	return [[x - inZ * w, z + inX * w], [x + inZ * w, z - inX * w], [x + inZ * w + inX * d, z - inX * w + inZ * d], [x - inZ * w + inX * d, z + inX * w + inZ * d]];
}

/** Is this window in the wall that the flight goes up along? It would stand out into the steps, and a floor would cross it */
export function isBesideFlight({ax, az, bx, bz, inset}: Side, {from, to, kind}: Gap, flight: Flight): boolean {
	const l = Math.hypot(bx - ax, bz - az);
	const places = [from, to].map(s => {
		const [x, z] = [ax + (bx - ax) * s / l - flight.x, az + (bz - az) * s / l - flight.z];

		return {along: x * flight.upX + z * flight.upZ, across: x * flight.openX + z * flight.openZ};
	});

	return kind === 'window' && places.every(({across}) => Math.abs(across + flight.width / 2) < inset + 0.1) &&
		Math.max(...places.map(p => p.along)) > -0.1 && Math.min(...places.map(p => p.along)) < flight.run + 0.1;
}

/** Along a wall, where there is room for it on every floor and the front door is left alone */
function *findStairs({floors, unit, door}: HouseRequest, random: () => number): Generator<void, Flight | null> {
	const entrance = getEntrance(door, unit);
	const [width, run, landing] = [StairWidth * unit, StairRun * unit, Landing * unit];
	const found: {flight: Flight; score: number}[] = [];

	for (const side of floors[0].sides) {
		const l = lengthOf(side);
		const [dx, dz] = [(side.bx - side.ax) / l, (side.bz - side.az) / l];
		const off = side.inset + width / 2 + 0.005 * unit;

		for (let from = landing; from + run + landing <= l; from += SearchStep * 2 * unit) {
			yield;

			for (const way of [1, -1]) {
				const foot = way > 0 ? from : from + run;
				const flight: Flight = {
					x: side.ax + dx * foot + side.inX * off, z: side.az + dz * foot + side.inZ * off,
					upX: dx * way, upZ: dz * way, openX: side.inX, openZ: side.inZ, width, run, bottom: 0, top: 0
				};
				const area = getStairArea(flight, unit);

				if (overlaps(area, entrance) || !floors.every(({sides}) => isFree(area, sides))) {
					continue;
				}

				// Stairs stand in a corner, out of the way, and their foot is easy to find
				const corner = Math.min(from - landing, l - from - run - landing) / unit;
				const distance = Math.hypot(flight.x - door.x, flight.z - door.z) / unit;

				const windows = floors.reduce((sum, {sides}) => (
					sum + sides.reduce((count, o) => count + o.gaps.filter(gap => isBesideFlight(o, gap, flight)).length, 0)
				), 0);

				found.push({flight, score: corner + Math.abs(distance - 5) * 0.3 + windows * WindowPenalty + random() * 2});
			}
		}
	}

	return found.sort((a, b) => a.score - b.score)[0]?.flight ?? null;
}

export interface Cut {
	a: {side: number; s: number; x: number; z: number};
	b: {side: number; s: number; x: number; z: number};
}

/** Where the line p · n = c crosses the outline of the room, if it does so just twice */
export function crossRoom(sides: Side[], nx: number, nz: number, c: number): Cut | null {
	const hits: Cut['a'][] = [];

	sides.forEach((side, i) => {
		const da = side.ax * nx + side.az * nz - c;
		const db = side.bx * nx + side.bz * nz - c;

		if (da > 0 !== db > 0) {
			const t = da / (da - db);

			hits.push({side: i, s: t * lengthOf(side), x: side.ax + (side.bx - side.ax) * t, z: side.az + (side.bz - side.az) * t});
		}
	});

	return hits.length === 2 ? {a: hits[0], b: hits[1]} : null;
}

function cutSide(side: Side, from: number, to: number): Side {
	const l = lengthOf(side);
	const at = (s: number): [number, number] => [side.ax + (side.bx - side.ax) * s / l, side.az + (side.bz - side.az) * s / l];
	const [[ax, az], [bx, bz]] = [at(from), at(to)];

	return {
		...side, ax, az, bx, bz,
		gaps: side.gaps.filter(g => g.from >= from - 1e-6 && g.to <= to + 1e-6).map(g => ({...g, from: g.from - from, to: g.to - from}))
	};
}

/** The two rooms on both sides of a cut. Without a gap there is no doorway between them */
export function divide(sides: Side[], {a, b}: Cut, gap: Gap | null, inset: number): [Side[], Side[]] {
	const l = Math.hypot(b.x - a.x, b.z - a.z);
	const wall = (from: Cut['a'], to: Cut['a'], isTurned: boolean): Side => ({
		ax: from.x, az: from.z, bx: to.x, bz: to.z,
		inX: -(to.z - from.z) / l, inZ: (to.x - from.x) / l, inset, isPartition: true,
		gaps: !gap ? [] : [isTurned ? {...gap, from: l - gap.to, to: l - gap.from} : gap]
	});
	const between = (from: Cut['a'], to: Cut['a']): Side[] => {
		const parts = [cutSide(sides[from.side], from.s, lengthOf(sides[from.side]))];

		for (let i = (from.side + 1) % sides.length; i !== to.side; i = (i + 1) % sides.length) {
			parts.push(sides[i]);
		}

		return [...parts, cutSide(sides[to.side], 0, to.s)].filter(side => lengthOf(side) > 1e-3);
	};

	return [[...between(a, b), wall(b, a, true)], [...between(b, a), wall(a, b, false)]];
}

/** What one cut through a room of a home has to keep to. Sizes in square meters, the depth in meters */
interface CutRules {
	depth: number;
	/** Of both rooms that come of it */
	least: number;
	/** Set if the smaller one is a bathroom, to its largest size: nothing else is reached through it */
	bath?: number;
}

/** A doorway: its middle and the way through it */
export interface Passage {
	x: number;
	z: number;
	nx: number;
	nz: number;
}

interface HomeRequest {
	/** So many besides the bathroom */
	rooms: number;
	/** What a bathroom may not take in */
	reached: Point[];
	entrance: Passage | null;
	attempts?: number;
	/** Will this do as the bathroom, its doorway included. Without it any will */
	isBath?: (room: Side[]) => boolean;
	/** A wall may end at a window, which is left out then: it is only on the outside */
	isOverWindows?: boolean;
}

interface Division {
	rooms: Side[][];
	partitions: Partition[];
	/** Of a home */
	hasBath: boolean;
}

/**
 * Puts inside walls into one floor. Each has a doorway, so every room can be reached
 * @param keep what no wall may stand in
 * @param solid what a doorway may not open on
 * @param home set for a home: the rooms it should have, and what a bathroom may not take in
 */
function *divideOnce(
	{sides, floorHeight, ceilingHeight}: FloorShape, unit: number, random: () => number, keep: Point[][], solid: Point[][],
	home: HomeRequest | null = null, meter: number = unit
): Generator<void, Division> {
	const half = PartitionThickness / 2 * unit;
	const doorWidth = InnerDoorWidth * unit;
	const lintel = floorHeight + Math.min(InnerDoorHeight * unit, ceilingHeight - floorHeight - 0.1 * unit);
	const partitions: Partition[] = [];
	const rooms = [sides];
	const done = new Set<Side[]>();
	const kept = [...keep];
	const passages: Passage[] = home?.entrance ? [home.entrance] : [];
	const areaOf = (room: Side[]): number => Math.abs(getSignedArea(getCorners(room))) / meter ** 2;
	/** Would one look through this doorway and another in one go? */
	const isInLine = ({x, z, nx, nz}: Passage): boolean => passages.some(o => (
		Math.abs(o.nx * nx + o.nz * nz) > 0.9 && Math.abs((x - o.x) * o.nz - (z - o.z) * o.nx) < DoorOffset * unit
	));

	/** Are these the two rooms that were asked for */
	function isWorthIt(parts: Side[][], rules: CutRules | null): boolean {
		const sizes = parts.map(areaOf);

		if (Math.min(...sizes) < (rules ? rules.bath ? LeastBath : rules.least : MinRoomArea)) {
			return false;
		}

		if (!rules?.bath) {
			return true;
		}

		const bath = sizes[0] < sizes[1] ? 0 : 1;
		const ring = getCorners(parts[bath]);
		// it has no doorway yet but the one to come, and neither the stairs nor the way in end up in it
		const hasDoorway = parts[bath].some(side => side.isPartition && side.gaps.some(g => g.kind === 'door'));

		return sizes[bath] <= rules.bath && sizes[1 - bath] >= rules.least && !hasDoorway &&
			!home.reached.some(([x, z]) => isInRing(x, z, ring));
	}

	/** Cuts the room in two, if there is a way. Without `rules` as the rooms of any house are cut */
	function *cutRoom(room: Side[], rules: CutRules | null): Generator<void, boolean> {
		const longest = room.reduce((a, b) => lengthOf(b) > lengthOf(a) ? b : a);
		const l = lengthOf(longest);
		const u: Point = [(longest.bx - longest.ax) / l, (longest.bz - longest.az) / l];
		const wanted = LeastShare + random() * (MostShare - LeastShare);
		const depth = rules?.depth ?? MinRoomDepth;
		const area = areaOf(room);
		const ways: {score: number; cut: Cut; n: Point}[] = [];

		for (const n of [u, [-u[1], u[0]] as Point]) {
			const range = getCorners(room).map(([x, z]) => x * n[0] + z * n[1]);
			const [low, high] = [Math.min(...range), Math.max(...range)];

			yield;

			for (let c = low + depth * unit; c <= high - depth * unit; c += SearchStep / 2 * unit) {
				const cut = crossRoom(room, n[0], n[1], c);
				const width = cut && Math.hypot(cut.b.x - cut.a.x, cut.b.z - cut.a.z);

				// Long walls across the short way are better than thin rooms
				if (cut && width > doorWidth + 4 * JambWidth * unit) {
					const share = (c - low) / (high - low);
					// a bathroom is wanted at one end or the other, and no larger than it has to be
					const score = rules?.bath ?
						Math.abs(Math.min(share, 1 - share) * area - WantedBath) / WantedBath :
						Math.abs(share - wanted);

					ways.push({score: score + width / (high - low) * 0.2, cut, n});
				}
			}
		}

		for (const {cut} of ways.sort((a, b) => a.score - b.score)) {
			yield;

			const {a, b} = cut;
			const width = Math.hypot(b.x - a.x, b.z - a.z);
			const [dx, dz] = [(b.x - a.x) / width, (b.z - a.z) / width];
			const at = (s: number, out: number): Point => [a.x + dx * s - dz * out, a.z + dz * s + dx * out];
			const band = [at(0, -half), at(width, -half), at(width, half), at(0, half)];
			const isHit = (i: number, g: Gap): boolean => [a, b].some(({side, s}) => side === i && s > g.from - half * 3 && s < g.to + half * 3);
			const isKept = ({kind}: Gap): boolean => !home?.isOverWindows || kind === 'door';
			const hitsGap = room.some(({gaps}, i) => gaps.some(g => isKept(g) && isHit(i, g)));

			// It has to meet the walls squarely enough for a corner
			const isSquare = [a, b].every(({side}) => Math.abs(room[side].inX * dx + room[side].inZ * dz) > 0.7);

			if (hitsGap || !isSquare || kept.some(k => overlaps(k, band))) {
				continue;
			}

			// the sizes do not depend on where the doorway is, and looking for its place takes far longer
			if (!isWorthIt(divide(room, cut, {from: 0, to: 0, bottom: 0, top: 0, kind: 'gap'}, half), rules)) {
				continue;
			}

			const inset = Math.max(room[a.side].inset, room[b.side].inset) + JambWidth * unit;
			const places: number[] = [];

			for (let s = inset; s + doorWidth <= width - inset; s += SearchStep * unit) {
				yield;

				const clear = DoorClearance * unit;
				const front = [at(s, -clear), at(s + doorWidth, -clear), at(s + doorWidth, clear), at(s, clear)];

				if (isFree(front, room) && !solid.some(k => overlaps(k, front))) {
					places.push(s);
				}
			}

			if (!places.length) {
				continue;
			}

			const passageAt = (s: number): Passage => {
				const [x, z] = at(s + doorWidth / 2, 0);

				return {x, z, nx: -dz, nz: dx};
			};
			const aside = home ? places.filter(s => !isInLine(passageAt(s))) : [];
			const choice = aside.length ? aside : places;
			// in a home a doorway is near a corner, which leaves the rest of the wall to stand things and walls against
			const usual = home ? choice[random() < 0.5 ? 0 : choice.length - 1] : choice[Math.floor(random() * choice.length)];
			const shape = home?.isOverWindows ? room.map((side, i) => ({...side, gaps: side.gaps.filter(g => isKept(g) || !isHit(i, g))})) : room;
			const divideAt = (s: number): [Side[], Side[]] => (
				divide(shape, cut, {from: s, to: s + doorWidth, bottom: floorHeight, top: lintel, kind: 'door'}, half)
			);
			const from = !rules?.bath || !home.isBath ? usual :
				Array.from(new Set([usual, ...[choice, places].flatMap(list => [list[0], list[list.length - 1]])])).find(s => home.isBath(divideAt(s).sort((p, q) => areaOf(p) - areaOf(q))[0]));

			if (from === undefined) {
				continue;
			}

			const parts = divideAt(from);
			const clear = DoorClearance * unit;

			partitions.push({ax: a.x, az: a.z, bx: b.x, bz: b.z, from, to: from + doorWidth, lintel});
			kept.push([at(from, -clear), at(from + doorWidth, -clear), at(from + doorWidth, clear), at(from, clear)]);
			passages.push(passageAt(from));
			rooms.splice(rooms.indexOf(room), 1, ...parts);

			return true;
		}

		return false;
	}

	const largestFirst = (least: number): Side[][] => rooms.filter(r => areaOf(r) >= least).sort((a, b) => areaOf(b) - areaOf(a));

	if (home) {
		const main: CutRules = {depth: MinRoomDepth, least: LeastHomeRoom};

		// First the rooms that are lived in
		for (let more = true; more && rooms.length < home.rooms;) {
			more = false;

			for (const room of largestFirst(2 * LeastHomeRoom)) {
				if (yield* cutRoom(room, main)) {
					more = true;
					break;
				}
			}
		}
	}

	while (rooms.length < MaxRooms) {
		const [room] = largestFirst(0).filter(r => !done.has(r) && areaOf(r) > (home ? BigHomeRoom : BigRoom));

		if (!room) {
			break;
		}

		done.add(room);
		yield* cutRoom(room, null);
	}

	let hasBath = false;

	// Then the bathroom, off the smallest room that has one to spare
	for (const most of home ? [MostBath, LargestBath] : []) {
		for (const room of largestFirst(LeastBath + LeastBesideBath).reverse()) {
			if (yield* cutRoom(room, {depth: BathDepth, least: LeastBesideBath, bath: most})) {
				hasBath = true;
				break;
			}
		}

		if (hasBath) {
			break;
		}
	}

	return {rooms, partitions, hasBath};
}

/** Where the doorways of a home happen to be may leave no wall for the bathroom: then they are put elsewhere */
export function *divideFloor(...floor: Parameters<typeof divideOnce>): Generator<void, {rooms: Side[][]; partitions: Partition[]}> {
	const home = floor[5];
	const first = yield* divideOnce(...floor);
	let best = first;

	for (let i = 1; home && !best.hasBath && i < (home.attempts ?? Attempts); i++) {
		const next = yield* divideOnce(...floor);

		best = next.hasBath ? next : best;
	}

	return {rooms: best.rooms, partitions: best.partitions};
}

/** The stairs go up through every floor in the same place, one flight over the other */
export function *planHouseInSteps(request: HouseRequest): Generator<void, House> {
	const {floors, unit, meter = unit, seed, door} = request;
	const random = createRandom(seed);
	const settled = request.stairs && {...request.stairs, width: StairWidth * unit, run: StairRun * unit, bottom: 0, top: 0};
	const stairs = floors.length > 1 ? settled ?? (yield* findStairs(request, random)) : null;
	const used = (stairs ? floors : floors.slice(0, 1)).map(floor => ({
		...floor,
		sides: floor.sides.map(side => ({...side, gaps: side.gaps.filter(gap => !stairs || !isBesideFlight(side, gap, stairs))}))
	}));
	const flights = stairs ? used.slice(1).map((floor, i) => ({...stairs, bottom: used[i].floorHeight, top: floor.floorHeight})) : [];
	const storeys: Storey[] = [];
	const homely = isHome(used.length, Math.abs(getSignedArea(getCorners(used[0].sides))) / meter ** 2);

	for (const [i, floor] of used.entries()) {
		const landing = Landing * unit;
		const [wall, open] = [-StairWidth / 2 * unit, (StairWidth / 2 + SideRoom) * unit];
		const keep = stairs ? [getStrip(stairs, -landing, stairs.run + landing, wall, open + landing)] : [];
		const solid = stairs ? [getStrip(stairs, 0, stairs.run, wall, open)] : [];

		if (i === 0) {
			keep.push(getEntrance(door, unit));
			// the front door stands open there
			solid.push(getEntrance(door, unit));
		}

		const middle = stairs && getStrip(stairs, stairs.run / 2, stairs.run / 2, 0, 0)[0];
		const home = homely ? {
			// a living room and a kitchen downstairs, two bedrooms upstairs, and the stairs may take a room of their own
			rooms: i === 0 ? 2 : 3,
			reached: [...stairs ? [middle] : [], ...i === 0 ? [[door.x + door.inX * unit, door.z + door.inZ * unit] as Point] : []],
			entrance: i === 0 ? {x: door.x, z: door.z, nx: door.inX, nz: door.inZ} : null
		} : null;

		storeys.push({...floor, ...yield* divideFloor(floor, unit, random, keep, solid, home, meter), hole: i > 0 ? getStairHole(stairs) : null});
	}

	const corners = used.flatMap(({sides}) => getCorners(sides));
	const [xs, zs] = [corners.map(p => p[0]), corners.map(p => p[1])];

	return {storeys, flights, unit, meter, seed, bounds: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]};
}

export default function planHouse(request: HouseRequest): House {
	return finish(planHouseInSteps(request));
}

/** How high the steps are at this point, or null beside them: farther off than the slack on the open side or by the wall */
export function getFlightHeight(
	{x, z, upX, upZ, openX, openZ, width, run, bottom, top}: Flight, px: number, pz: number, slack: number = 0, wallSlack: number = slack
): number | null {
	const along = (px - x) * upX + (pz - z) * upZ;
	const across = (px - x) * openX + (pz - z) * openZ;

	return along >= 0 && along <= run && across <= width / 2 + slack && across >= -width / 2 - wallSlack ?
		Math.min(top, bottom + (top - bottom) * (along / run + 0.5 / Steps)) :
		null;
}

/** Notes a hole in the side that both points lie on. Heights are those of the map */
export function addGap(sides: Side[], a: Point, b: Point, bottom: number, top: number, kind: Gap['kind']): void {
	for (const side of sides) {
		const l = lengthOf(side);
		const [dx, dz] = [(side.bx - side.ax) / l, (side.bz - side.az) / l];
		const [p, q] = [a, b].map(([x, z]) => ({
			along: (x - side.ax) * dx + (z - side.az) * dz,
			off: Math.abs((x - side.ax) * dz - (z - side.az) * dx)
		}));

		if (p.off < 0.1 && q.off < 0.1 && Math.max(p.along, q.along) > 0 && Math.min(p.along, q.along) < l) {
			side.gaps.push({
				from: Math.max(0, Math.min(p.along, q.along)), to: Math.min(l, Math.max(p.along, q.along)), bottom, top, kind
			});

			return;
		}
	}
}
