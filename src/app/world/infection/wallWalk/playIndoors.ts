// Indoors (#821), without pictures, see `indoors.test.ts`: whoever is pulled out of hiding, stands on a floor upstairs, comes in
// after the player or is bitten there keeps off walls and furniture, stands on the floor of the storey and not face to the wall
import * as rules from "~/lib/game/infection";
import {createHiding, Hider, search, SpotModels, Spot, updateHiding} from "~/lib/game/hiding";
import type {Window} from "~/lib/game/climb";
import {countIn} from "~/lib/game/reach";
import createWorld from "../createWorld";
import {createRandom, Place} from "./loadPlace";

export interface Counts {
	/** Times somebody came to be in a wall or in furniture: less than 0.2 m of the body's middle */
	wall: number;
	/** Steps whose way went through one */
	through: number;
	/** Times the feet came to be drawn off the floor one stands on */
	feet: number;
	/** Times somebody stood two seconds with the face to a wall */
	facing: number;
	/** Times somebody sat on the floor or lay on the back with an arm or a leg in a wall or in furniture */
	limbs: number;
	/** How many were looked at so, and those of them left on the feet for want of room */
	down: number;
	upright: number;
	/** In by a window: not clear of what stands there, or off the floor */
	landing: number;
	/** How much was looked at, so that nothing passes by having nobody in it */
	people: number;
	upstairs: number;
	windows: number;
}

/** The terrain is this much below the floors here, metres: as on a slope, where a floor is level with its highest corner */
const Below = 0.3;
const Step = 1 / 30;
const Length = 25;
/** The one who found them stays so long, then is gone */
const Watched = 5;
const Houses = 4;

interface One {
	x: number;
	z: number;
	heading: number;
	walking: boolean;
	stands?: number;
	held?: string;
	rising?: number;
	act?: {kind: string};
}

export default function playIndoors(place: Place, seed: number): Counts {
	const {collision, tile} = place.create();
	const {scale, centre} = place;
	const random = createRandom(seed);
	const biting = createRandom(seed + 100);
	const ground = -Below * scale;
	const world = createWorld(collision, () => ground, scale);
	const counts: Counts = {wall: 0, through: 0, feet: 0, facing: 0, limbs: 0, down: 0, upright: 0, landing: 0, people: 0, upstairs: 0, windows: 0};

	// round about the middle, until there are houses enough: the village is loosely built
	const count = (): number => tile.interiors.filter(o => o.house && o.furniture?.length).length;

	for (let i = 0; i < 49 && count() < Houses * 1.5; i++) {
		collision.openNear(centre.x + (i % 7 - 3) * 40 * scale, centre.z + (Math.floor(i / 7) - 3) * 40 * scale, () => 0);
	}

	const houses = tile.interiors.filter(({furniture = [], house}) => house && furniture.length > 0)
		.map(interior => ({interior, at: random()})).sort((a, b) => a.at - b.at).slice(0, Houses).map(o => o.interior);

	for (const interior of houses) {
		const {door, house} = interior;
		const at = (x: number, z: number): {x: number; z: number} => ({x: x + tile.position.x, z: z + tile.position.z});
		const inside = at(door.x + door.inX * scale, door.z + door.inZ * scale);
		// the floors above are furnished for whoever is near the door
		collision.openNear(inside.x, inside.z, () => 0);

		const storeys = house.storeys.map((storey, i) => ({floor: storey.floorHeight, furniture: i ? storey.furniture ?? [] : interior.furniture}));
		const spots: Spot[] = storeys.flatMap(({floor, furniture}) => furniture.filter(f => SpotModels[f.model])
			.map(f => ({kind: SpotModels[f.model], ...at(f.x, f.z), floor, heading: f.heading})));
		const me: rules.Hunter = {...inside, yaw: 0, speed: 0};
		const game = rules.createInfection(me);
		const hiding = createHiding();

		for (const spot of spots.slice(0, 5)) {
			const human = rules.createHuman(spot, 0, random);
			Object.assign(human, {held: 'hidden', walking: false, mood: 'hide', heading: spot.heading, stands: spot.floor});
			const hider: Hider = {human, spot, phase: 'hidden', time: 0, breath: 9, shake: 9, shaking: 0};
			game.humans.push(human);
			hiding.hiders.push(hider);
			search(hiding, spot);
		}

		// and one of the dead who comes in by the door
		const comer = Object.assign(rules.createTurned(inside, 0, 0, 0, random), {y: interior.floorHeight});
		rules.offTrail(comer, world);
		game.turned.push(comer);
		game.total = game.humans.length + game.turned.length;

		const tracks: Map<One, {x: number; z: number; feet: number; wall: boolean; off: boolean; facing: number}> = new Map();

		spots.slice(0, 5).forEach((spot, i) => tracks.set(game.humans[i], {
			x: spot.x, z: spot.z, feet: spot.floor, wall: false, off: false, facing: 0
		}));
		counts.people += game.humans.length + 1;
		counts.upstairs += spots.slice(0, 5).filter(spot => spot.floor > interior.floorHeight + scale).length;

		const isInWall = (x: number, z: number, feet: number): boolean => {
			const to = collision.push(x, z, feet, 0.2 * scale);

			return Math.hypot(to.x - x, to.z - z) > 0.02 * scale;
		};
		const look = (one: One): void => {
			// getting out of the piece itself
			if (one.held === 'hidden' || one.held === 'out' && hiding.hiders.find(h => h.human === one as unknown)?.phase === 'dragged') {
				// it moves through the piece: watched from where it comes out
				tracks.delete(one);
				return;
			}

			const track = tracks.get(one) ?? {x: one.x, z: one.z, feet: one.stands ?? ground, wall: false, off: false, facing: 0};
			const floor = collision.getFloorHeight(one.x, one.z, track.feet);
			const feet = floor ?? ground;
			const isWall = isInWall(one.x, one.z, feet);
			const isOff = Math.abs((one.stands ?? ground) - feet) > 0.05 * scale;
			const chest = feet + 0.6 * scale;
			const isThrough = tracks.has(one) && Math.abs(feet - track.feet) < 0.1 * scale &&
				Math.hypot(one.x - track.x, one.z - track.z) > 1e-6 &&
				!collision.isClear({x: track.x, y: chest, z: track.z}, {x: one.x, y: chest, z: one.z});
				const isBlocked = (angle: number): boolean => {
				const to = {x: one.x + Math.sin(angle) * 0.6 * scale, z: one.z + Math.cos(angle) * 0.6 * scale};

				return isInWall(to.x, to.z, feet) || !collision.isClear({x: one.x, y: chest, z: one.z}, {x: to.x, y: chest, z: to.z});
			};
			// face to a wall, with another way to look. Banging on it is something to do (#820)
			const isFacing = floor !== null && !one.walking && !one.held && !(one.rising > 0) && one.act?.kind !== 'bang' &&
				isBlocked(one.heading) &&
				Array.from({length: 12}, (_, i) => one.heading + i / 12 * Math.PI * 2).some(angle => !isBlocked(angle));
			const facing = isFacing ? track.facing + Step : 0;

			counts.wall += isWall && !track.wall ? 1 : 0;
			counts.feet += isOff && !track.off ? 1 : 0;
			counts.through += isThrough ? 1 : 0;
			counts.facing += facing >= 2 && track.facing < 2 ? 1 : 0;
			tracks.set(one, {x: one.x, z: one.z, feet, wall: isWall, off: isOff, facing});
		};

		for (let time = 0; time < Length; time += Step) {
			const hunter = time < Watched ? me : null;
			updateHiding(hiding, game, me, world, Step);
			rules.updateInfection(game, hunter, world, Step, random);
			game.humans.forEach(look);
			game.turned.forEach(look);

			// pulled out, sat on the floor with the legs out
			for (const {human, phase, time: since} of hiding.hiders) {
				if (phase === 'crawl' && since >= 0.5 && since < 0.5 + Step) {
					counts.down++;
					counts.upright += human.upright ? 1 : 0;
					counts.limbs += !human.upright && countIn(human, human.heading, 'sitting', world) > 0 ? 1 : 0;
				}
			}
		}

		// bitten all over the house, to every side: each goes down on the back. Dice of its own: the walks stay as they were
		for (const spot of spots.slice(0, 8)) {
			for (let i = 0; i < 4; i++) {
				const at = rules.freeNear({x: spot.x + Math.sin(spot.heading), z: spot.z + Math.cos(spot.heading), stands: spot.floor}, world);
				const human = Object.assign(rules.createHuman(at, 0, biting), {stands: spot.floor, heading: i * Math.PI / 2});
				game.humans.push(human);
				const turned = rules.turnOver(game, human, world, biting);
				counts.down++;
				counts.upright += turned.upright ? 1 : 0;
				counts.limbs += !turned.upright && countIn(turned, turned.heading, 'lying', world) > 0 ? 1 : 0;
				game.turned.pop();
			}
		}

		// in by the windows of this house: from all round it, on every floor
		const found: Map<string, Window> = new Map();
		const [x0, x1, z0, z1] = house.bounds;

		for (const {floorHeight} of house.storeys) {
			for (let x = x0 - scale; x <= x1 + scale; x += 1.5 * scale) {
				for (let z = z0 - scale; z <= z1 + scale; z += 1.5 * scale) {
					const window = collision.findWindow(x + tile.position.x, z + tile.position.z, floorHeight);

					if (window && !window.isWayOut) {
						found.set(window.id, window);
					}
				}
			}
		}

		for (const {hole, to} of found.values()) {
			const follower = rules.createTurned(hole, 0, 0, 0, random);
			follower.trail = {points: [hole, to], next: 0};
			follower.y = hole.feet;
			game.humans.length = 0;
			game.turned.splice(0, game.turned.length, follower);

			for (let i = 0; i < 90 && follower.trail.next < 2; i++) {
				rules.updateInfection(game, null, world, Step, random);
			}

			// as `ZombieMoves` does at the end of a trail
			rules.offTrail(follower, world);
			const feet = collision.getFloorHeight(follower.x, follower.z, to.feet);
			counts.windows++;
			counts.landing += feet === null || isInWall(follower.x, follower.z, feet) ||
				Math.abs(((follower as One).stands ?? ground) - feet) > 0.05 * scale ? 1 : 0;
		}
	}

	return counts;
}
