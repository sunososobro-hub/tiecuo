import type {Place} from "~/app/world/infection/wallWalk/loadPlace";
import type WalkCollision from "~/app/controls/WalkCollision";
import type {CollisionTile} from "~/app/controls/WalkCollision";
import {BodyRadius} from "./madeUpTown";
import {getCorners, House, isInRing, isPlanned} from "./housePlan";
import type {OpenedBuilding} from "./openBuilding";
import {isInFootprint} from "./houseWalls";
import {finish} from "~/lib/steps";

// Only for tests: walks through a high block of a real tile, whose floors come and go around the walker (#1189). The land is flat

/** Meters from place to place. Big steps can miss a doorway that is walked through with ease: then small ones are tried */
const [BigStep, SmallStep] = [0.25, 0.15];
/** From the feet to the eyes */
const Eyes = 1.6;
/** A floor with its rooms is there for the one below, the one above and the next */
export const MostFloors = 6;

/** Where the feet are, in tile coordinates, and how one came there */
interface Spot {
	x: number;
	z: number;
	feet: number;
	from: Spot | null;
}

export interface Tower {
	collision: WalkCollision;
	tile: CollisionTile;
	interior: OpenedBuilding;
	house: House;
}

/** Opens the building and its doors */
export function openTower(place: Place, id: number): Tower | null {
	const {collision, tile} = place.create();
	const [start, size] = tile.buildingOffsetMap.get(id);
	const {positions} = tile.extrudedMesh;
	const [xs, zs] = [0, 2].map(axis => Array.from({length: size}, (_, i) => positions[(start + i) * 3 + axis]));
	const add = tile.addInterior;
	let interior: OpenedBuilding = null;

	tile.addInterior = (own, opened): void => {
		interior = own === id ? opened : interior;
		add(own, opened);
	};
	collision.openNear(
		(Math.min(...xs) + Math.max(...xs)) / 2 + tile.position.x, (Math.min(...zs) + Math.max(...zs)) / 2 + tile.position.z, () => 0
	);

	for (const {state, shutter} of collision.getDoors(tile)) {
		if (shutter) {
			shutter.lift = 1;
		} else {
			state.isOpen = true;
		}
	}

	return interior?.house ? {collision, tile, interior, house: interior.house} : null;
}

/** The floors that have rooms, without the ground floor */
export const countPlanned = ({house}: Tower): number => house.storeys.slice(1).filter(isPlanned).length;

/** Lets the game work out what is near, as long as it takes or `ms` */
export const look = ({collision, tile}: Tower, {x, z, feet}: Spot, ms: number = Infinity): boolean => (
	collision.openNear(x + tile.position.x, z + tile.position.z, () => 0, ms, feet + Eyes)
);

/** One step as the game takes it. `floor` is null where there is none */
function step({collision, tile}: Tower, {x, z, feet}: Spot, dx: number, dz: number): {x: number; z: number; floor: number | null} {
	const pushed = collision.push(x + tile.position.x + dx, z + tile.position.z + dz, feet, BodyRadius);

	return {x: pushed.x - tile.position.x, z: pushed.z - tile.position.z, floor: collision.getFloorHeight(pushed.x, pushed.z, feet)};
}

interface Walk {
	/** Every place one gets to, by the number of the floor below the feet, -1 for the street */
	spots: Map<number, Spot[]>;
	/** Places inside where there was no floor */
	falls: number;
	most: number;
}

/** Everywhere one gets to from a place, floor after floor. `isDown`: only down to the street, by the shortest way */
function explore(tower: Tower, start: Spot, size: number, isDown: boolean = false): Walk {
	const {house, interior: {door}} = tower;
	const turn = Math.atan2(door.inZ, door.inX);
	const reach = Math.max(...getCorners(house.storeys[0].sides).map(([x, z]) => Math.hypot(x - door.x, z - door.z))) + 4;
	const levelOf = ({x, z, feet}: Spot): number => (x - door.x) * door.inX + (z - door.z) * door.inZ < -0.3 && feet < 0.5 ?
		-1 : Math.max(0, house.storeys.findIndex(({floorHeight}, i) => feet > floorHeight - 0.05 && !(feet > house.storeys[i + 1]?.floorHeight - 0.05)));
	const key = ({x, z, feet}: Spot): string => [x / size, z / size, feet / 0.4].map(Math.round).join();
	const seen = new Set([key(start)]);
	const spots: Map<number, Spot[]> = new Map();
	const waiting: Map<number, Spot[]> = new Map([[levelOf(start), [start]]]);
	let level = levelOf(start);
	let at = -1;
	let falls = 0;
	let most = 0;

	for (;;) {
		const open = Array.from(waiting).filter(([, list]) => list.length).map(([n]) => n);

		if (!open.length || isDown && open.includes(-1)) {
			waiting.get(-1)?.forEach(spot => spots.set(-1, [...spots.get(-1) ?? [], spot]));

			return {spots, falls, most};
		}

		if (isDown) {
			level = Math.min(...open);
		} else if (!open.includes(level)) {
			level = open.sort((a, b) => Math.abs(a - level) - Math.abs(b - level))[0];
		}

		const spot = waiting.get(level).shift();

		if (at !== level) {
			at = level;
			look(tower, spot);
			most = Math.max(most, countPlanned(tower));
		}

		spots.set(level, [...spots.get(level) ?? [], spot]);

		for (let i = 0; i < 8; i++) {
			const a = i / 4 * Math.PI + turn;
			const {x, z, floor} = step(tower, spot, Math.cos(a) * size, Math.sin(a) * size);
			const next: Spot = {x, z, feet: floor ?? 0, from: spot};

			// not into another house
			if (floor !== null && !isInFootprint(house, x, z)) {
				continue;
			}

			falls += floor === null && spot.feet > 1 ? 1 : 0;

			if (Math.abs(next.feet - spot.feet) < 0.9 && Math.hypot(x - door.x, z - door.z) < reach && !seen.has(key(next))) {
				seen.add(key(next));
				const n = levelOf(next);
				waiting.set(n, [...waiting.get(n) ?? [], next]);
			}
		}
	}
}

export interface Report {
	floors: number;
	rooms: number;
	flats: number;
	failures: string[];
	most: number;
	/** From the street to the top floor */
	way: Spot[];
}

/** From the street to every room of every floor, and from the top back to the street */
export function walkTower(tower: Tower, size: number = BigStep): Report {
	const {house, interior: {door}} = tower;
	const start: Spot = {x: door.x - door.inX, z: door.z - door.inZ, feet: 0, from: null};
	const {spots, falls, most} = explore(tower, start, size);
	const failures = falls ? [`no floor ${falls} times`] : [];
	const top = house.storeys.length - 1;
	let [rooms, flats] = [0, 0];

	for (const [level, storey] of house.storeys.entries()) {
		if (!isPlanned(storey)) {
			finish(house.planFloor(level));
		}

		rooms += storey.rooms.length;
		flats += storey.flats.length;
		storey.rooms.forEach((sides, i) => {
			const ring = getCorners(sides);

			if ((spots.get(level) ?? []).filter(({x, z, feet}) => Math.abs(feet - storey.floorHeight) < 0.05 && isInRing(x, z, ring)).length < 5) {
				failures.push(`floor ${level} room ${i}`);
			}
		});
	}

	const highest = (spots.get(top) ?? []).find(({x, z}) => isInRing(x, z, getCorners(house.storeys[top].rooms[0])));

	if (!highest || !explore(tower, {...highest, from: null}, size, true).spots.has(-1)) {
		failures.push('cannot get out');
	}

	if (failures.length && size > SmallStep) {
		return walkTower(tower, SmallStep);
	}

	const way: Spot[] = [];

	for (let spot = highest; spot; spot = spot.from) {
		way.unshift(spot);
	}

	return {floors: house.storeys.length, rooms, flats, failures, most, way};
}

/** Map units in one frame, and so near to a place is there */
const [Pace, There] = [0.05, 0.2];
/** Who takes this many frames from one place to the next is stuck */
const Patience = 60;

/** Walks along these places with only `ms` to work in each frame, as in the game */
export function follow(tower: Tower, way: Spot[], ms: number): {stuck: number; falls: number; most: number; longest: number} {
	let [stuck, falls, most, longest] = [0, 0, 0, 0];
	let at = way[0];

	for (const to of way) {
		for (let frame = 0; ; frame++) {
			const [dx, dz] = [to.x - at.x, to.z - at.z];
			const far = Math.hypot(dx, dz);

			if (far < There) {
				break;
			}

			if (frame === Patience) {
				stuck++;
				at = to;
				break;
			}

			const began = performance.now();

			look(tower, at, ms);
			longest = Math.max(longest, performance.now() - began);

			const {x, z, floor} = step(tower, at, dx / far * Pace, dz / far * Pace);

			// on the land there is a floor inside only
			falls += floor === null && at.feet > 0.5 || floor !== null && Math.abs(floor - at.feet) > 0.5 ? 1 : 0;
			at = {x, z, feet: floor ?? 0, from: null};
			most = Math.max(most, countPlanned(tower));
		}
	}

	return {stuck, falls, most, longest: Math.round(longest)};
}
