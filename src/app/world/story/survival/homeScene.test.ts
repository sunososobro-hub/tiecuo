import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";
import {createDead, Dead} from "~/lib/game/dead";
import {getHouseFrame, placeAtHouse, placeTowards} from "~/lib/game/story/house";
import {choose, Guest, letOut, shutIn} from "~/lib/game/story/knocks";
import {getSurvival} from "~/lib/game/story/survival";
import {moveShutter} from "../../interiors/shutters";
import HomeScene, {HouseBody} from "./HomeScene";

// The player's house as the map code builds it, with its rooms and doors, and people who walk in it

const scenario = getSurvival();
const frame = getHouseFrame(scenario.outbreak.home);
const {scale} = frame;
const Ground = 20;
/** A wooden kind of the game's houses with a shutter; which one it is on the map is tested in house.test.ts */
const Kind = 'house2';

interface World {
	scene: HomeScene;
	collision: WalkCollision;
	herd: Dead[];
	sounds: string[];
	isInView(x: number, z: number): boolean;
	run(seconds: number, guests: Guest[]): Guest[];
	/** Metres behind the front, and to the right as seen from the street */
	placeOf(at: {x: number; z: number}): {depth: number; right: number};
	walk(from: [number, number], to: [number, number]): {depth: number; right: number};
}

function build(): World {
	const origin = {x: Math.floor(frame.x) - 200, z: Math.floor(frame.z) - 200};
	const tile: CollisionTile = {
		position: origin, extrudedMesh: {positions: new Float32Array(0)}, interiors: [],
		instanceBuffers: new Map([[Kind, {rawLOD0: new Float32Array([
			frame.x - origin.x, Ground, frame.z - origin.z, scale, Math.atan2(frame.fx, frame.fz)
		])}]])
	};
	const collision = new WalkCollision(() => [tile], 611, true);
	const herd: Dead[] = [];
	const sounds: string[] = [];
	const scene = new HomeScene(scenario, {
		getCollision: (): WalkCollision => collision, getGround: (): number => Ground, lookOf: (): number => 3,
		playAt: (name): void => {
			sounds.push(name);
		},
		rise: (x, z, look, heading): Dead => {
			herd.push(createDead(x, z, look, heading));
			return herd[herd.length - 1];
		},
		isUp: (dead): boolean => herd.includes(dead),
		isInView: (x, z): boolean => world.isInView(x, z)
	});
	const placeOf = ({x, z}: {x: number; z: number}): {depth: number; right: number} => ({
		depth: -((x - frame.x) * frame.fx + (z - frame.z) * frame.fz) / scale,
		right: ((x - frame.x) * frame.fz - (z - frame.z) * frame.fx) / scale
	});
	const start = placeAtHouse(frame, 1);

	// one house at a time, and then its upper floors
	for (let i = 0; i < 3; i++) {
		collision.openNear(start.x, start.z, () => Ground);
	}

	const world: World = {
		scene, collision, herd, sounds, placeOf, isInView: () => false,
		run: (seconds, guests): Guest[] => {
			const felled: Guest[] = [];

			for (let t = 0; t < seconds; t += 0.05) {
				felled.push(...scene.update(start.x, start.z, 0.05, guests, 1));
				collision.getDoors(tile).filter(({shutter}) => shutter).forEach(({shutter, state}) => moveShutter(shutter, state, 0.05, false));
			}

			return felled;
		},
		walk: ([depth, right], [toDepth, toRight]): {depth: number; right: number} => {
			let at = placeAtHouse(frame, -depth, right);
			const end = placeAtHouse(frame, -toDepth, toRight);

			const [dx, dz] = [(end.x - at.x) / 80, (end.z - at.z) / 80];

			for (let i = 0; i < 80; i++) {
				at = collision.push(at.x + dx, at.z + dz, Ground, 0.4);
			}

			return placeOf(at);
		}
	};

	return world;
}

const guestOf = (state: Guest['state'], id: string = 'a'): Guest => ({id, state, came: 3, since: 3, asked: 1});
const only = (world: World): HouseBody => {
	expect(world.scene.bodies).toHaveLength(1);
	return world.scene.bodies[0];
};

/** The inside wall is so far behind the front, metres */
const Wall = 8.7;

test('somebody stands before the shut door, sent away they walk off down the street', () => {
	const world = build();
	const guest = guestOf('waits');
	world.run(1, [guest]);
	const {depth} = world.placeOf(only(world));

	expect(depth).toBeGreaterThan(1.5);
	expect(depth).toBeLessThan(3);
	expect(world.scene.isFrontShut).toBe(true);
	expect(world.scene.isInside(only(world).x, only(world).z)).toBe(false);

	choose(guest, 'sentAway', 3);
	world.run(8, [guest]);
	expect(world.placeOf(only(world)).depth).toBeLessThan(-3);
	world.run(60, [guest]);
	expect(world.scene.bodies).toEqual([]);
	expect(world.scene.isFrontShut).toBe(true);
});

test('who comes while one is at home walks up from the road, on the side one does not see, and only then is at the door (W7)', () => {
	const {from} = scenario.outbreak.home;

	for (const hidden of [0, 1]) {
		const world = build();
		const [seen, other] = [placeTowards(frame, from[1 - hidden], 27), placeTowards(frame, from[hidden], 27)];
		world.isInView = (x, z): boolean => Math.hypot(x - seen.x, z - seen.z) < 5;
		const guest = guestOf('waits');
		world.run(3, []);
		world.run(0.1, [guest]);

		expect(Math.hypot(only(world).x - other.x, only(world).z - other.z) / scale).toBeLessThan(1);
		expect(world.scene.isAtDoor(guest.id)).toBe(false);
		world.run(30, [guest]);
		expect(world.scene.isAtDoor(guest.id)).toBe(true);
		expect(world.placeOf(only(world)).depth).toBeGreaterThan(1.5);

		// and off again along the road, in front of the house all the time
		choose(guest, 'sentAway', 3);
		world.run(12, [guest]);
		expect(world.placeOf(only(world)).depth).toBeLessThan(0);
	}
});

test('let in they come through the door, never through a wall, and it is shut behind them', () => {
	const world = build();
	const guest = guestOf('waits');
	world.run(1, [guest]);
	choose(guest, 'livesHere', 3);
	const seen: {depth: number; right: number}[] = [];

	for (let i = 0; i < 300; i++) {
		world.run(0.05, [guest]);
		seen.push(world.placeOf(only(world)));
	}

	// the small door is 1.2 wide around -1.15
	seen.filter(({depth}) => Math.abs(depth - 3.3) < 0.15).forEach(({right}) => expect(Math.abs(right + 1.15)).toBeLessThan(0.4));
	const body = only(world);
	expect(world.scene.isInside(body.x, body.z)).toBe(true);
	expect(world.placeOf(body).depth).toBeLessThan(Wall);
	expect(body.walking).toBe(false);
	expect(world.scene.isFrontShut).toBe(true);
	expect(world.sounds).toEqual(['shutter_roll', 'shutter_roll']);
});

test('shut in they are behind the inside door, which holds until it is opened', () => {
	const world = build();
	const guest = guestOf('waits');
	// where the doorway to the back room is in this house
	const inner = 1.4;
	const [hall, room]: [number, number][] = [[Wall - 1, inner], [Wall + 1.2, inner]];
	world.run(1, [guest]);
	// nobody in there: one can go in and out
	expect(world.walk(hall, room).depth).toBeGreaterThan(Wall + 0.6);

	choose(guest, 'shutIn', 3);
	world.run(20, [guest]);
	expect(world.placeOf(only(world)).depth).toBeGreaterThan(Wall);
	expect(world.walk(hall, room).depth).toBeLessThan(Wall);
	expect(world.walk(room, hall).depth).toBeGreaterThan(Wall);

	// turned in there: against the door again and again, and it still holds
	Object.assign(guest, {state: 'turned', isShut: true});
	world.run(20, [guest]);
	expect(only(world).isTurned).toBe(true);
	expect(world.sounds.filter(name => name === 'door_thump').length).toBeGreaterThan(3);
	expect(world.herd).toEqual([]);
	expect(world.walk(room, hall).depth).toBeGreaterThan(Wall);

	// opened: one of the dead like all others, with the same body
	letOut(guest, 4);
	world.scene.openInner();
	world.run(1, [guest]);
	expect(world.herd).toHaveLength(1);
	expect(world.herd[0].look).toBe(3);
	expect(world.scene.bodies).toEqual([]);
	expect(world.walk(room, hall).depth).toBeLessThan(Wall);

	// struck down it stays down
	world.herd.length = 0;
	expect(world.run(0.1, [guest])).toEqual([guest]);
});

test('let out again they come back into the front room; one who lives there can be shut in later', () => {
	const world = build();
	const guest = guestOf('shutIn');
	// as after the page was opened again: there at once, behind a shut door
	world.run(1, [guest]);
	expect(world.placeOf(only(world)).depth).toBeGreaterThan(Wall);
	expect(world.walk([Wall - 1, -0.8], [Wall + 1.2, -0.8]).depth).toBeLessThan(Wall);

	letOut(guest, 3.2);
	world.run(15, [guest]);
	expect(world.placeOf(only(world)).depth).toBeLessThan(Wall);
	shutIn(guest, 3.3);
	world.run(15, [guest]);
	expect(world.placeOf(only(world)).depth).toBeGreaterThan(Wall);
	expect(world.walk([Wall - 1, -0.8], [Wall + 1.2, -0.8]).depth).toBeLessThan(Wall);
});

test('those who live there stand apart, and what is put away has a place of its own', () => {
	const world = build();
	const guests = ['a', 'b', 'c'].map(id => guestOf('livesHere', id));
	world.run(1, guests);
	const spots = [...world.scene.bodies, world.scene.stash];

	expect(spots).toHaveLength(4);
	spots.forEach((one, i) => spots.slice(i + 1).forEach(other => (
		expect(Math.hypot(one.x - other.x, one.z - other.z) / scale).toBeGreaterThan(0.7)
	)));
	spots.forEach(({x, z}) => expect(world.scene.isInside(x, z)).toBe(true));
});
