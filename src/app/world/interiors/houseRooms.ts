import {OpenedBuilding, WallThickness} from "./openBuilding";
import {finish} from "~/lib/steps";
import {BackRooms, Furniture, furnishInSteps, GroundRooms, UpperRooms} from "./furnish";
import {StepsSlack} from "./houseWalls";
import planRooms, {isHome, planFlatRooms} from "./roomPlan";
import {coverFloor, Flight, getCorners, getStairArea, getStrip, House, isInRing, Landing, Partition, PartitionThickness, Point, Side} from "./housePlan";

// Fills the rooms of a planned house (housePlan.ts) with furniture, every room by itself

const StairEnd = 1.5;
/** The model of the lift's door is that of a grand hotel: made smaller it is as high and as wide as in a block of flats */
const [LiftDoorSize, LiftDoor] = [0.66, [1.6, 0.15, 3.4]];

/** A home has this many places to hide in on its upper floors, whatever is downstairs (#1189) */
export const LeastHidingPlaces = 3;
/** What an adult gets into or under (`Places` of lib/game/hiding.ts) */
export const HidingModels = [
	'double_bed', 'wardrobe', 'round_table', 'buffet_table', 'shower_stall', 'kitchen_cupboard', 'staff_locker', 'roll_cage',
	'laundry_cart', 'prop_trunk', 'costume_rack'
];
/** Put into rooms of a home that has too few of these, the big one where there is room for it */
const ExtraHidingPlaces = ['wardrobe', 'prop_trunk'];
/** Where these find no room either, narrower ones are tried too: among what stands there, then instead of a piece of the rest */
const NarrowHidingPlaces = ['wardrobe', 'prop_trunk', 'costume_rack', 'staff_locker'];
const TheRest = ['folding_screen', 'bookcase', 'display_case', 'theatre_seat', 'luggage_pile', 'cargo_crates'];
/** Downstairs, where there is nothing to hide in: one eats in the living room of a house too small for a kitchen */
const DiningPlaces = ['kitchen_cupboard', 'round_table'];
/** So many places of a piece that would be in the way are looked at before giving up */
const PlacesInTheWay = 3;
/** So often a living room is furnished until there is a sofa in it */
const LivingRoomTries = 5;

type Door = OpenedBuilding['door'];

/** The floor in front of a doorway, on both sides of the wall */
function getThreshold({ax, az, bx, bz, from, to}: Partition, unit: number): Point[] {
	const l = Math.hypot(bx - ax, bz - az);
	const [dx, dz] = [(bx - ax) / l, (bz - az) / l];
	const at = (s: number, out: number): Point => [ax + dx * s - dz * out, az + dz * s + dx * out];
	const clear = Landing * unit;

	return [at(from, -clear), at(to, -clear), at(to, clear), at(from, clear)];
}

/** Of the walls with a doorway */
const getThresholds = (partitions: Partition[], unit: number): Point[][] => partitions.filter(p => !p.isSolid).map(p => getThreshold(p, unit));

/** More room at the ends of the stairs than a wall has to leave: one comes up there and turns round */
const getStairEnds = (flight: Flight, unit: number): Point[] => (
	getStrip(flight, -StairEnd * unit, flight.run + StairEnd * unit, -flight.width / 2, flight.width / 2)
);

/** One room as furnish.ts wants it. Its walls start as far behind what one sees as those of an opened building */
function getRoom({storeys, flights, unit}: House, level: number, index: number, door: Door, avoided: number[][][]): OpenedBuilding {
	const {rooms, partitions, floorHeight, ceilingHeight} = storeys[level];
	const sides = rooms[index];
	// the ends of the stairs reach farther than a wall has to stay away: behind it they are in nobody's way
	const steps = flights.slice(0, 1).filter(f => isInRing(...getStrip(f, f.run / 2, f.run / 2, 0, 0)[0], getCorners(sides)));

	return {
		walls: sides.map(({ax, az, bx, bz, inX, inZ, inset}) => {
			const back = WallThickness * unit - inset;

			return {ax: ax - inX * back, az: az - inZ * back, bx: bx - inX * back, bz: bz - inZ * back, inX, inZ};
		}),
		floor: coverFloor(getCorners(sides)),
		taken: [...getThresholds(partitions, unit), ...steps.flatMap(f => [getStairArea(f, unit), getStairEnds(f, unit)])],
		avoided, vertices: [], floorHeight, ceilingHeight, door
	};
}

/** Square meters */
function getArea(sides: Side[], unit: number): number {
	const ring = getCorners(sides);

	return Math.abs(ring.reduce((sum, [x, z], i) => {
		const [nx, nz] = ring[(i + 1) % ring.length];

		return sum + (x * nz - nx * z) / 2;
	}, 0)) / unit ** 2;
}

/** As in FreeControlsNavigator, on the map */
const BodyRadius = 0.4;
/** What stands in a room leaves a way this much wider on both sides: just as wide as the person is too narrow to find */
const Spare = 0.08;
const Cell = 0.2;
/** So many places of a room are looked at in one step */
const CellsAtOnce = 32;

/** Whether a point is this far from a line. Asked for every place of a room and every line in it (#711) */
function isOff(x: number, z: number, ax: number, az: number, bx: number, bz: number, distance: number): boolean {
	if ((ax < bx ? ax : bx) > x + distance || (ax < bx ? bx : ax) < x - distance ||
		(az < bz ? az : bz) > z + distance || (az < bz ? bz : az) < z - distance) {
		return true;
	}

	const dx = bx - ax, dz = bz - az;
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t) >= distance;
}

/** The places in a room that one comes from or goes to: doorways, and both ends of the stairs */
function getStops({flights: [flight], storeys, unit}: House, level: number, sides: Side[], door: Door): Point[] {
	const stops = sides.flatMap(({ax, az, bx, bz, inX, inZ, gaps, isPartition}) => (
		gaps.filter(gap => gap.kind === 'door' && isPartition).map(({from, to}): Point => {
			const s = (from + to) / 2 / Math.hypot(bx - ax, bz - az);

			return [ax + (bx - ax) * s + inX * 0.5 * unit, az + (bz - az) * s + inZ * 0.5 * unit];
		})
	));

	if (door) {
		stops.push([door.x + door.inX * unit, door.z + door.inZ * unit]);
	}

	if (flight) {
		const landing = Landing / 2 * unit;
		const ends = [...level < storeys.length - 1 ? [-landing] : [], ...level > 0 ? [flight.run + landing] : []];
		const points = ends.map((end): Point => [flight.x + flight.upX * end, flight.z + flight.upZ * end]);

		stops.push(...points.filter(([x, z]) => isInRing(x, z, getCorners(sides))));
	}

	return stops;
}

/** Can one walk from each of the stops to all others, past what stands in the room? */
function *isPassable(
	{flights: [flight], unit}: House, sides: Side[], furniture: Furniture[], stops: Point[], spare: number = Spare
): Generator<void, boolean> {
	const ring = getCorners(sides);
	const [minX, minZ] = [0, 1].map(k => Math.min(...ring.map(p => p[k])));
	const [maxX, maxZ] = [0, 1].map(k => Math.max(...ring.map(p => p[k])));
	const [columns, rows] = [Math.ceil((maxX - minX) / Cell), Math.ceil((maxZ - minZ) / Cell)];
	// The rail at the ends of the steps stands a little out into the room (houseWalls.ts)
	const steps = flight && getStrip(flight, 0, flight.run, -flight.width / 2, flight.width / 2 + StepsSlack * unit);
	const lines = [...furniture.map(f => f.corners), ...steps ? [steps] : []]
		.flatMap(corners => corners.map((a, i) => [a, corners[(i + 1) % corners.length]]));
	const isFree = (i: number, j: number): boolean => {
		const [x, z] = [minX + i * Cell, minZ + j * Cell];

		return isInRing(x, z, ring) && !(steps && isInRing(x, z, steps)) &&
			sides.every(({ax, az, bx, bz}) => isOff(x, z, ax, az, bx, bz, BodyRadius)) &&
			lines.every(([a, b]) => isOff(x, z, a[0], a[1], b[0], b[1], BodyRadius + spare)) &&
			!furniture.some(f => isInRing(x, z, f.corners as Point[]));
	};
	const known = new Map<number, boolean>();
	const check = (i: number, j: number): boolean => {
		const key = i * 10000 + j;

		if (!known.has(key)) {
			known.set(key, i >= 0 && j >= 0 && i <= columns && j <= rows && isFree(i, j));
		}

		return known.get(key);
	};
	const findStart = ([x, z]: Point): number[] | undefined => {
		const [i, j] = [Math.round((x - minX) / Cell), Math.round((z - minZ) / Cell)];
		const near = [0, 1, -1, 2, -2].flatMap(di => [0, 1, -1, 2, -2].map(dj => [i + di, j + dj]))
			.sort((a, b) => Math.hypot(a[0] - i, a[1] - j) - Math.hypot(b[0] - i, b[1] - j));

		return near.find(([a, b]) => check(a, b) && Math.hypot(a - i, b - j) * Cell < 0.5 * unit);
	};
	const starts: number[][] = [];

	for (const stop of stops) {
		const start = findStart(stop);

		if (!start) {
			return false;
		}

		starts.push(start);
		yield;
	}

	const reached = new Set([starts[0].join()]);
	const queue = [starts[0]];
	let count = 0;

	for (const [i, j] of queue) {
		if (count++ % CellsAtOnce === 0) {
			yield;
		}

		for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
			if (!reached.has(`${a},${b}`) && check(a, b)) {
				reached.add(`${a},${b}`);
				queue.push([a, b]);
			}
		}
	}

	return starts.every(o => reached.has(o.join()));
}

/** Leaves out what was put in last until every door of the room can be reached */
function *clearWays(house: House, sides: Side[], furniture: Furniture[], stops: Point[]): Generator<void, Furniture[]> {
	const left = [...furniture];

	while (left.length && stops.length && !(yield* isPassable(house, sides, left, stops))) {
		left.pop();
	}

	return left;
}

/**
 * The same in a home (#1189), where that left big rooms bare: only the one piece that is in the way goes, if one is, and
 * where the steps pinch a room that has nothing in it, the ways are measured for a person without anything to spare
 */
function *clearHomeWays(house: House, sides: Side[], furniture: Furniture[], stops: Point[]): Generator<void, Furniture[]> {
	const left = [...furniture];

	if (!left.length || !stops.length || (yield* isPassable(house, sides, left, stops))) {
		return left;
	}

	const spare = (yield* isPassable(house, sides, [], stops)) ? Spare : 0;

	while (left.length && !(yield* isPassable(house, sides, left, stops, spare))) {
		let culprit = left.length - 1;

		for (let i = left.length - 1; i >= 0; i--) {
			if (yield* isPassable(house, sides, left.filter((_, n) => n !== i), stops, spare)) {
				culprit = i;
				break;
			}
		}

		left.splice(culprit, 1);
	}

	return left;
}

/** @param extra hiding places to put in besides, by the number of the room */
function *furnishRoom(
	house: House, level: number, i: number, seed: number, door: Door, avoided: number[][][], planned: string[] | null,
	extra: string[] = []
): Generator<void, Furniture[]> {
	const sides = house.storeys[level].rooms[i];
	const isFront = isFrontRoom(house, level, sides, door);
	const kinds = planned ? [planned[i]] : level > 0 ? UpperRooms : isFront ? GroundRooms : BackRooms;
	// neighboring rooms must not start from neighboring numbers: their first draws are alike
	const own = (seed + (level * 31 + i) * 15485863) % 2147483646;
	const stops = getStops(house, level, sides, isFront ? door : null);

	function *put(from: number): Generator<void, Furniture[]> {
		const furniture = yield* furnishInSteps(
			getRoom(house, level, i, isFront ? door : null, isFront ? avoided : []), from, house.unit, kinds, extra,
			house.meter ?? house.unit
		);

		// the bathroom of a home is small: a cart or a locker besides the shower leaves nobody room to be down in it
		const fitting = planned?.[i] === '浴室' ? furniture.filter(f => f.model === 'shower_stall') : furniture;

		return yield* (planned ? clearHomeWays : clearWays)(house, sides, fitting, stops);
	}

	const first = yield* put(own);

	// a living room without its sofa is furnished anew: what was put in first often left it in the way (#1189)
	for (let n = 1; planned?.[i] === '客廳' && n < LivingRoomTries; n++) {
		if (first.some(f => f.model === 'sofa')) {
			break;
		}

		const next = yield* put((own + n * 32452843) % 2147483646);

		if (next.some(f => f.model === 'sofa')) {
			return next;
		}
	}

	return first;
}

const isFrontRoom = ({storeys}: House, level: number, sides: Side[], door: Door): boolean => (
	level === 0 && isInRing(door.x + door.inX, door.z + door.inZ, getCorners(sides))
);

/** What each room of a floor is for, null where that is left to chance */
function planStorey(house: House, level: number, door: Door): string[] | null {
	const {rooms, flats} = house.storeys[level];
	const meter = house.meter ?? house.unit;
	const areas = rooms.map(sides => getArea(sides, meter));

	if (flats) {
		// what belongs to nobody is the hall and a store room behind the stairs
		const types = rooms.map(() => '儲藏室');

		for (const flat of flats) {
			planFlatRooms(flat.rooms.map(i => areas[i]), 0).forEach((type, i) => types[flat.rooms[i]] = type);
		}

		return types;
	}

	const ground = house.storeys[0].rooms.reduce((sum, sides) => sum + getArea(sides, meter), 0);
	const [flight] = level > 0 ? house.flights : [];
	const middle = flight && getStrip(flight, flight.run / 2, flight.run / 2, 0, 0)[0];
	const stairs = middle ? rooms.findIndex(sides => isInRing(middle[0], middle[1], getCorners(sides))) : -1;
	const front = rooms.findIndex(sides => isFrontRoom(house, level, sides, door));

	return isHome(house.storeys.length, ground) ? planRooms(areas, level, front, stairs) : null;
}

const isHidingPlace = ({model}: Furniture): boolean => HidingModels.includes(model);
const countHidingPlaces = (furniture: Furniture[]): number => furniture.filter(isHidingPlace).length;

/**
 * One more hiding place in a room that is furnished already: the first of the models that finds room and leaves the ways
 * free, upstairs if need be instead of a piece of the rest. Null if there is none
 */
function *addHidingPlace(
	house: House, level: number, i: number, seed: number, door: Door, avoided: number[][][], planned: string[],
	furniture: Furniture[], models: string[]
): Generator<void, Furniture[] | null> {
	const sides = house.storeys[level].rooms[i];
	const own = isFrontRoom(house, level, sides, door) ? door : null;
	const room = getRoom(house, level, i, own, own ? avoided : []);
	const stops = getStops(house, level, sides, own);
	const spare = !stops.length || (yield* isPassable(house, sides, furniture, stops)) ? Spare : 0;
	// not downstairs: that is furnished for every house one comes near to, and has to be quick
	const without = furniture.filter(f => (level > 0 || house.storeys[level].flats) && TheRest.includes(f.model)).map(f => furniture.filter(o => o !== f));

	for (const left of [furniture, ...without]) {
		for (const model of models) {
			const inTheWay: number[][][] = [];

			while (inTheWay.length < PlacesInTheWay) {
				const taken = [...room.taken, ...left.map(f => f.corners), ...inTheWay];
				const [piece] = yield* furnishInSteps({...room, taken}, seed, house.unit, [planned[i]], [model], house.unit, true);

				if (!piece) {
					break;
				}

				if (!stops.length || (yield* isPassable(house, sides, [...left, piece], stops, spare))) {
					return [...left, piece];
				}

				inTheWay.push(piece.corners);
			}
		}
	}

	return null;
}

/** The furniture of every room of a floor */
function *furnishStorey(
	house: House, level: number, seed: number, door: Door, avoided: number[][][] = []
): Generator<void, Furniture[][]> {
	const planned = planStorey(house, level, door);
	const all: Furniture[][] = [];

	for (const i of house.storeys[level].rooms.keys()) {
		all.push(yield* furnishRoom(house, level, i, seed, door, avoided, planned));
	}

	if (level === 0 && planned && !countHidingPlaces(all.flat())) {
		for (const i of [planned.indexOf('廚房'), planned.indexOf('客廳')].filter(n => n >= 0)) {
			const furniture = yield* addHidingPlace(house, level, i, seed, door, avoided, planned, all[i], DiningPlaces);

			if (furniture) {
				all[i] = furniture;
				break;
			}
		}
	}

	return all;
}

/** Where the upper floors of a home have too little to hide in, more is put into the rooms that have room for it */
function *addHidingPlaces(house: House, seed: number, door: Door, floors: Furniture[][][]): Generator<void> {
	let count = countHidingPlaces(floors.flat(2));

	for (const [n, rooms] of floors.entries()) {
		const level = n + 1;
		const planned = count < LeastHidingPlaces && planStorey(house, level, door);

		for (let i = 0; planned && i < rooms.length; i++) {
			const added: string[] = [];

			for (const model of ExtraHidingPlaces) {
				if (count >= LeastHidingPlaces || planned[i] === '浴室') {
					break;
				}

				const furniture = yield* furnishRoom(house, level, i, seed, door, [], planned, [...added, model]);

				if (countHidingPlaces(furniture) > countHidingPlaces(rooms[i])) {
					rooms[i] = furniture;
					added.push(model);
					count++;
				}
			}
		}
	}

	for (const [n, rooms] of floors.entries()) {
		const planned = count < LeastHidingPlaces && planStorey(house, n + 1, door);

		for (let i = 0; planned && i < rooms.length; i++) {
			while (count < LeastHidingPlaces && planned[i] !== '浴室') {
				const furniture = yield* addHidingPlace(house, n + 1, i, seed, door, [], planned, rooms[i], NarrowHidingPlaces);

				if (!furniture) {
					break;
				}

				rooms[i] = furniture;
				count++;
			}
		}
	}
}

/** What stands in the hall of a block of flats: nothing but the door of the lift, so that nobody has to squeeze by */
function furnishHall({storeys, unit}: House, level: number): Furniture[] {
	const {lift} = storeys[level];

	if (!lift) {
		return [];
	}

	const [width, depth, height] = LiftDoor.map(v => v * LiftDoorSize * unit);
	const {inX, inZ} = lift;
	const back = PartitionThickness / 2 * unit;
	const [x, z] = [lift.x + inX * back, lift.z + inZ * back];
	const at = (along: number, out: number): number[] => [x + inZ * along + inX * out, z - inX * along + inZ * out];

	return [{
		model: 'elevator_door', room: '門廳', x: x + inX * depth / 2, z: z + inZ * depth / 2, heading: Math.atan2(inX, inZ), height,
		corners: [at(-width / 2, 0), at(width / 2, 0), at(width / 2, depth), at(-width / 2, depth)], size: LiftDoorSize
	}];
}

/** The flats on one floor of a block, and its hall above the ground floor. Every flat has places to hide in of its own */
export function *furnishFlatsInSteps(house: House, level: number, seed: number, door: Door): Generator<void, Furniture[]> {
	const {rooms, flats} = house.storeys[level];
	const planned = planStorey(house, level, door);
	const all: Furniture[][] = [level ? furnishHall(house, level) : []];

	for (let i = 1; i < rooms.length; i++) {
		all.push(yield* furnishRoom(house, level, i, seed, door, [], planned));
	}

	for (const flat of flats) {
		const count = (): number => countHidingPlaces(flat.rooms.flatMap(i => all[i]));

		for (const i of flat.rooms.filter(n => planned[n] !== '浴室')) {
			while (count() < LeastHidingPlaces) {
				const models = planned[i] === '廚房' ? DiningPlaces : NarrowHidingPlaces;
				const furniture = yield* addHidingPlace(house, level, i, seed, door, [], planned, all[i], models);

				if (!furniture) {
					break;
				}

				all[i] = furniture;
			}
		}
	}

	return all.flat();
}

/** @param avoided where there should be nothing if there is room elsewhere: behind the shutter */
export function *furnishGroundInSteps(house: House, seed: number, door: Door, avoided?: number[][][]): Generator<void, Furniture[]> {
	// the flats of a block come later (furnishFlatsInSteps): there are many rooms, and only the hall is seen from the door
	if (house.storeys[0].flats) {
		return furnishHall(house, 0);
	}

	return (yield* furnishStorey(house, 0, seed, door, avoided)).flat();
}

/** Only for a house that somebody goes into: there are many, and nobody looks into them from the street */
export function *furnishUpstairsInSteps(house: House, seed: number, door: Door): Generator<void> {
	if (house.storeys[0].flats) {
		for (let level = 1; level < house.storeys.length; level++) {
			house.storeys[level].furniture ??= yield* furnishFlatsInSteps(house, level, seed, door);
		}

		return;
	}

	const floors: Furniture[][][] = [];

	for (let level = 1; level < house.storeys.length; level++) {
		floors.push(yield* furnishStorey(house, level, seed, door));
	}

	yield* addHidingPlaces(house, seed, door, floors);

	for (const [n, rooms] of floors.entries()) {
		house.storeys[n + 1].furniture = rooms.flat();
	}
}

export const furnishUpstairs = (house: House, seed: number, door: Door): void => finish(furnishUpstairsInSteps(house, seed, door));
