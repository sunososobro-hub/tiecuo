// The same random numbers as the furniture and the sample street
import {createRandom, SIZES} from "../../../street/interior";
import {planFlatRooms} from "./roomPlan";
import {
	divideFloor, DoorClearance, FloorShape, getCorners, getSignedArea, isFree, isInRing, lengthOf, overlaps, Partition, Passage, Point, Side
} from "./housePlan";

// The bathroom of a flat (#1189). A flat is cut at random, and now and then no wall for a bathroom is left, or its door opens where the
// shower would stand. Such a flat is cut again, with the door of the bathroom put where there is room for the shower

/** Meters: the back of a shower stands so far off the wall (furnish.ts) */
const Gap = 0.05;
const Step = 0.1;
/** Who comes in has to get past the shower: this much before the doorway is enough wherever the places fall that houseRooms.ts looks at */
const Roomy = 1.15;
/** A flat cut again, one after the other until there is a bathroom in it: so many rooms fewer than it should have */
const Fewer = [0, 0, 1, 1, 2];
/** From this one on a wall may end at a window, which is only on the outside then */
const OverWindows = 1;

export interface FlatRequest {
	floor: FloorShape;
	unit: number;
	meter: number;
	/** So many rooms besides the bathroom */
	rooms: number;
	entrance: Passage;
	/** What no wall may stand in and no door open on, behind its front door */
	threshold: Point[];
}

/** What the rooms of a flat come to, the one behind its door first */
export interface FlatCut {
	rooms: Side[][];
	partitions: Partition[];
}

const getBetween = (from: number, to: number, step: number): number[] => (
	Array.from({length: Math.max(0, Math.ceil((to - from) / step) - 1)}, (_, i) => from + (i + 1) * step)
);

/**
 * Can a shower stand in this room, clear of its doorways
 * @param clearance from a doorway to a shower across from it
 * @param isThorough not only in the corners
 */
export function hasShowerPlace(sides: Side[], unit: number, clearance: number = DoorClearance, isThorough: boolean = true): boolean {
	const [width, depth] = (SIZES as Record<string, number[]>).shower_stall.map(v => v * unit);
	const clear = clearance * unit;
	const thresholds = sides.flatMap(({ax, az, inX, inZ, gaps}) => gaps.filter(({kind}) => kind === 'door').map(({from, to}): Point[] => {
		const at = (s: number, out: number): Point => [ax + inZ * s + inX * out, az - inX * s + inZ * out];

		return [at(from, 0), at(to, 0), at(to, clear), at(from, clear)];
	}));

	return sides.some((side, i) => {
		const {ax, az, inX, inZ, inset} = side;
		const [before, after] = [sides[(i + sides.length - 1) % sides.length], sides[(i + 1) % sides.length]];
		const first = before.inset + Gap * unit;
		const last = lengthOf(side) - after.inset - width - Gap * unit;
		const off = inset + Gap * unit;

		// in the corners first
		for (const s of last < first ? [] : [first, last, ...isThorough ? getBetween(first, last, Step * unit) : []]) {
			const at = (along: number, out: number): Point => [ax + inZ * along + inX * out, az - inX * along + inZ * out];
			const place = [at(s, off), at(s + width, off), at(s + width, off + depth), at(s, off + depth)];

			if (!thresholds.some(o => overlaps(o, place)) && isFree(place, sides)) {
				return true;
			}
		}

		return false;
	});
}

/** Has this flat a bathroom with room for a shower? */
function hasBath(rooms: Side[][], {unit, meter}: FlatRequest): boolean {
	const bath = planFlatRooms(rooms.map(sides => Math.abs(getSignedArea(getCorners(sides))) / meter ** 2), 0).indexOf('浴室');

	return bath >= 0 && hasShowerPlace(rooms[bath], unit);
}

function *cut(
	{floor, unit, meter, entrance: {x, z, nx, nz}, entrance, threshold}: FlatRequest, rooms: number, random: () => number,
	home: {attempts: number; isBath?: (sides: Side[]) => boolean; isOverWindows?: boolean}
): Generator<void, FlatCut> {
	const divided = yield* divideFloor(floor, unit, random, [threshold], [threshold], {
		rooms, reached: [[x + nx * 0.5 * unit, z + nz * 0.5 * unit]], entrance, ...home
	}, meter);
	const first = divided.rooms.findIndex(sides => isInRing(x + nx * 0.3 * unit, z + nz * 0.3 * unit, getCorners(sides)));

	return {rooms: [divided.rooms[first], ...divided.rooms.filter((_, i) => i !== first)], partitions: divided.partitions};
}

/** The rooms of a flat. `random` is drawn from as often as if it always went well, so what comes after this flat stays as it was */
export default function *cutFlat(request: FlatRequest, attempts: number, random: () => number): Generator<void, FlatCut> {
	const {unit, rooms, entrance: {x, z}} = request;
	const usual = yield* cut(request, rooms, random, {attempts});

	if (hasBath(usual.rooms, request)) {
		return usual;
	}

	const own = createRandom(1 + Math.abs(Math.round(x / unit * 7919) + Math.round(z / unit * 104729)) % 2147483000);

	for (const [n, fewer] of Fewer.entries()) {
		if (rooms - fewer < 1) {
			break;
		}

		yield;

		const next = yield* cut(request, rooms - fewer, own, {
			attempts: 1, isBath: sides => hasShowerPlace(sides, unit, Roomy, false), isOverWindows: n >= OverWindows
		});

		if (hasBath(next.rooms, request)) {
			return next;
		}
	}

	return usual;
}
