// Those at the door and in the player's house as bodies (#1148, W4): where they stand, how they come in and go, and how one who has
// turned behind the shut door throws itself against it. What they are and want is in lib/game/story/knocks.ts
import type WalkCollision from "~/app/controls/WalkCollision";
import type {InnerDoor, Room} from "~/app/controls/WalkCollision";
import type {Dead} from "~/lib/game/dead";
import type {Hurt} from "~/lib/game/inspect";
import {DoorAlong, findAtHouse, getHouseFrame, getHouseMiddle, getWayIn, HouseFrame, placeAtHouse, placeTowards} from "~/lib/game/story/house";
import {Guest, getArms, getPerson, getWho, isBehindDoor} from "~/lib/game/story/knocks";
import type {Scenario} from "~/lib/game/story/scenario";
import {share} from "~/lib/game/ledger";
import {findWay, listFree, Spot, spreadOut} from "~/lib/game/story/way";
import {ArcadeDepth, HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {woodBursts} from "~/lib/game/woodBursts";
import {isWayOpen} from "../../interiors/doors";
import type {ShutterState} from "../../interiors/shutters";

const WalkSpeed = 1.2;
const RunSpeed = 3.6;
const StrideLength = 1.4;
const IdleSeconds = 4;
const TurnSpeed = 6;
/** Metres: somebody who stands, the squares of the floor, and how near one has to come to a corner of the way */
const Body = 0.3;
const Cell = 0.25;
const There = 0.1;
/** Metres to both sides of a door where one stands before going through */
const Clear = 0.75;
const LookEvery = 0.5;
/** Farther from the house than this nobody of it is there, metres */
const Near = 60;
/** Seconds: one has only just come home */
const JustHere = 2;
/** 估：變了的人隔幾秒撞一次門 */
const BangEvery = [1.6, 3.4];
const Lodgers = 6;
/** 估：撞破的鐵捲門吊在這麼高，人和牠們都鑽得過去（`PassLift` 以上） */
export const TornLift = 0.8;
/** Metres from the front: there somebody who comes along the road is first seen, and nobody looks after who has gone that far (W7) */
const ComesFrom = 27;
const GoesTo = 45;
/** From the front door they are seen from here on, metres: round the posts of the arcade */
const Porch = 2.6;
/** So near one turns to the player, metres */
const Heeds = 4.5;

export interface HomePlace {
	getCollision(): WalkCollision | null;
	getGround(x: number, z: number): number | null;
	/** The same person always has the same looks */
	lookOf(id: string): number;
	/** Heard from where it is, louder nearer */
	playAt(sound: string, x: number, z: number, volume: number): void;
	/** One of the dead from now on, with that body */
	rise(x: number, z: number, look: number, heading: number): Dead;
	/** Still on its feet, or gone out of sight */
	isUp(dead: Dead): boolean;
	/** The player would see somebody appear there */
	isInView?(x: number, z: number): boolean;
}

/** Drawn by PeopleSystem: a person, or one of the dead */
export interface HouseBody {
	id: string;
	x: number;
	y: number;
	z: number;
	heading: number;
	look: number;
	walking: boolean;
	phase: number;
	hurt: Hurt;
	isTurned: boolean;
	/** For one of the dead: seconds until the next blow against the door */
	wait: number;
}

type Goal = 'door' | 'front' | 'back' | 'bang' | 'street' | 'loose' | 'brace';

interface Corner extends Spot {
	/** Opened when they set out for this corner, shut when they are there */
	opens?: 'front' | 'inner';
	shuts?: 'front' | 'inner';
}

interface Walker extends HouseBody {
	goal: Goal;
	way: Corner[];
	isRunning: boolean;
}

/** Where things are in the house, map units */
interface Layout {
	/** Inside the front door, and to both sides of the inner one */
	entry: Spot;
	hall: Spot;
	back: Spot;
	fronts: Spot[];
	backs: Spot[];
	stash: Spot;
	/** Against the front door from the inside (W5) */
	braces: Spot[];
	/** On the whole ground floor; asked often, so it is remembered */
	isFree(x: number, z: number): boolean;
	isFrontFree(x: number, z: number): boolean;
	isBackFree(x: number, z: number): boolean;
}

export default class HomeScene {
	public readonly frame: HouseFrame;
	public readonly middle: Spot;
	/** On the floor before the small door, and that door */
	public readonly doorstep: Spot;
	public readonly door: Spot;
	/** Under the ceiling of the arcade */
	public readonly lamp: Spot;
	private readonly inner: InnerDoor;
	private room: Room = null;
	private layout: Layout = null;
	private readonly walkers: Map<string, Walker> = new Map();
	/** Those who have turned and are out of the room: of the herd, wherever they go */
	private readonly loose: Map<string, Dead> = new Map();
	private wait: number = 0;
	/** Seconds the house has been there: whoever is at the door when one comes home stands there already (W7) */
	private seen: number = 0;
	/** The front door is hit from outside: those who live here hold it (W5) */
	public isBraced: boolean = false;
	/** Of the dead in the house: where they go, and seconds until that is looked at again */
	private readonly ways: WeakMap<Dead, {to: Spot; way: Spot[]; wait: number}> = new WeakMap();
	private free: {isInnerOpen: boolean; cells: Map<number, boolean>} = null;

	public constructor(private readonly scenario: Scenario, private readonly place: HomePlace) {
		this.frame = getHouseFrame(scenario.outbreak.home);
		this.middle = getHouseMiddle(this.frame);
		this.door = placeAtHouse(this.frame, -ArcadeDepth, DoorAlong);
		this.doorstep = placeAtHouse(this.frame, -ArcadeDepth + 0.95, DoorAlong);
		this.lamp = placeAtHouse(this.frame, -ArcadeDepth / 2);
		this.inner = {x: this.frame.x, z: this.frame.z, state: {isLocked: false, isOpen: true, isTried: true, swing: 1, rattle: 0}};
	}

	public get bodies(): HouseBody[] {
		return [...this.walkers.values()];
	}

	/** Where what is put away stands; null until the house is there */
	public get stash(): Spot | null {
		return this.layout?.stash ?? null;
	}

	public get innerDoor(): Spot | null {
		return this.room && this.inner.place || null;
	}

	/** The house as the books of households and doors know it */
	public get houseId(): number | null {
		return this.room?.houseId ?? null;
	}

	/** The shutter is down (W5), or not yet up far enough: nobody just walks in */
	public get isFrontShut(): boolean {
		return this.room !== null && !isWayOpen(this.room.leaf);
	}

	/** The curtain of the front door; null while the house is not there */
	public get front(): ShutterState | null {
		return this.room?.leaf.shutter ?? null;
	}

	/** On any floor of the house, not in the arcade before it (W5) */
	public isInside(x: number, z: number): boolean {
		return this.room !== null && this.getDepth(x, z) > ArcadeDepth && this.room.isFloor(x, z, true);
	}

	public get floorHeight(): number | null {
		return this.room?.floorHeight ?? null;
	}

	/** Metres behind the front */
	private getDepth(x: number, z: number): number {
		const {fx, fz, scale} = this.frame;

		return -((x - this.frame.x) * fx + (z - this.frame.z) * fz) / scale;
	}

	public find(id: string): HouseBody | null {
		return this.walkers.get(id) ?? null;
	}

	public clear(): void {
		this.walkers.clear();
		this.loose.clear();
	}

	/** Every frame, wherever the player is. Says who of the dead that were loose in the house is down */
	public update(x: number, z: number, seconds: number, guests: Guest[], seed: number): Guest[] {
		const {scale} = this.frame;
		const collision = this.place.getCollision();
		const isNear = Math.hypot(x - this.middle.x, z - this.middle.z) < Near * scale;
		const felled = this.countFelled(x, z, guests);

		collision?.addInnerDoor(this.inner);

		if (!collision || !isNear) {
			this.room = this.layout = null;
			this.seen = 0;
			this.walkers.clear();

			return felled;
		}

		this.wait -= seconds;

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.look(collision);
		}

		if (!this.layout) {
			return felled;
		}

		this.seen += seconds;
		this.keepShut(guests.some(isBehindDoor));

		for (const guest of guests) {
			const goal = HomeScene.getGoal(guest, this.isBraced);

			if (!goal || goal === 'street' && !this.walkers.has(guest.id)) {
				this.walkers.delete(guest.id);
				continue;
			}

			if (goal === 'loose' && this.loose.has(guest.id) || felled.includes(guest)) {
				continue;
			}

			const walker = this.walkers.get(guest.id) ?? this.add(guest, goal, seed);

			if (goal === 'loose') {
				this.loose.set(guest.id, this.place.rise(walker.x, walker.z, walker.look, walker.heading));
				this.walkers.delete(guest.id);
				continue;
			}

			if (walker.goal !== goal) {
				walker.way = this.getWay(walker, goal, guest.state === 'fled');
				walker.isRunning = guest.state === 'fled' || this.scared.has(guest.id) || goal === 'brace';
				walker.goal = goal;
			}

			walker.isTurned = guest.state === 'turned';
			this.move(walker, seconds, collision);
			this.face(walker, x, z, seconds);

			if (goal === 'street' && !walker.way.length) {
				this.walkers.delete(guest.id);
			}
		}

		return felled;
	}

	/** One of the dead out of the house is struck down, or only left behind: then it is found in the house again */
	private countFelled(x: number, z: number, guests: Guest[]): Guest[] {
		const felled: Guest[] = [];

		for (const [id, dead] of this.loose) {
			if (!this.place.isUp(dead)) {
				this.loose.delete(id);

				if (Math.hypot(dead.x - x, dead.z - z) < Near * this.frame.scale) {
					felled.push(...guests.filter(guest => guest.id === id));
				}
			}
		}

		return felled;
	}

	/** Locked for as long as somebody is kept in there; also when the game was left with somebody inside */
	private keepShut(isKept: boolean): void {
		const {state} = this.inner;
		const isUsed = [...this.walkers.values()].some(({way}) => way.some(({opens, shuts}) => opens === 'inner' || shuts === 'inner'));

		state.isLocked = isKept;

		if (isKept && !isUsed) {
			state.isOpen = false;
		}
	}

	private static getGoal(guest: Guest, isBraced: boolean): Goal | null {
		switch (guest.state) {
			case 'waits':
				return 'door';
			case 'livesHere':
				return isBraced ? 'brace' : 'front';
			case 'shutIn':
				return 'back';
			case 'turned':
				return guest.isShut ? 'bang' : 'loose';
			case 'sentAway':
			case 'left':
			case 'fled':
				return 'street';
			default:
				return null;
		}
	}

	/** The house opens a moment after the street around it, and is gone again with its tile */
	private look(collision: WalkCollision): void {
		this.room = collision.findRoom(this.middle.x, this.middle.z);

		if (!this.room || !this.inner.place) {
			this.layout = null;
			return;
		}

		// it is the player's own: the key is in the pocket
		Object.assign(this.room.leaf.state, {isLocked: false, isTried: true});
		this.layout = this.layout ?? this.measure(collision, this.room, this.inner.place);
	}

	private measure(collision: WalkCollision, room: Room, inner: InnerDoor['place']): Layout {
		const {scale} = this.frame;
		const isEmpty = (x: number, z: number): boolean => {
			if (!room.isFloor(x, z)) {
				return false;
			}

			const pushed = collision.push(x, z, room.floorHeight, Body * scale);

			return Math.hypot(pushed.x - x, pushed.z - z) < 0.01;
		};
		const getSide = (x: number, z: number): number => ((x - inner.x) * inner.inX + (z - inner.z) * inner.inZ) / scale;
		const isFrontFree = (x: number, z: number): boolean => getSide(x, z) < -Body && this.getDepth(x, z) > ArcadeDepth + 0.2 + Body && isEmpty(x, z);
		const isBackFree = (x: number, z: number): boolean => getSide(x, z) > Body && isEmpty(x, z);
		const at = (side: number): Spot => ({x: inner.x + inner.inX * side * scale, z: inner.z + inner.inZ * side * scale});
		const entry = placeAtHouse(this.frame, -ArcadeDepth - 1.1, DoorAlong);
		const [hall, back] = [at(-Clear), at(Clear + 0.1)];
		const fronts = listFree(this.middle, 7 * scale, isFrontFree, Cell * scale);
		// the way from door to door stays free
		const isAside = ({x, z}: Spot): boolean => {
			const t = Math.max(0, Math.min(1, ((x - entry.x) * (hall.x - entry.x) + (z - entry.z) * (hall.z - entry.z)) /
				((hall.x - entry.x) ** 2 + (hall.z - entry.z) ** 2)));

			return Math.hypot(x - entry.x - (hall.x - entry.x) * t, z - entry.z - (hall.z - entry.z) * t) > 0.8 * scale;
		};
		const aside = fronts.filter(isAside);
		const free = aside.length > 8 ? aside : fronts;
		const near = free.filter(({x, z}) => Math.hypot(x - entry.x, z - entry.z) < 3.5 * scale);
		const [stash = entry] = spreadOut(near.length ? near : free, 1, [hall, entry]);

		const braces = [DoorAlong - 0.35, DoorAlong + 0.4, 0.5].map(right => placeAtHouse(this.frame, -ArcadeDepth - 0.75, right)).filter(({x, z}) => isEmpty(x, z));
		const cell = Cell * scale / 2;

		return {
			entry, hall, back, stash, isFrontFree, isBackFree, braces,
			isFree: (x, z): boolean => {
				const isInnerOpen = this.inner.state.isOpen;

				if (this.free?.isInnerOpen !== isInnerOpen) {
					this.free = {isInnerOpen, cells: new Map()};
				}

				const [i, j] = [Math.round((x - this.middle.x) / cell), Math.round((z - this.middle.z) / cell)];
				const key = i * 4096 + j;
				const known = this.free.cells.get(key);

				if (known !== undefined) {
					return known;
				}

				const isFree = isEmpty(this.middle.x + i * cell, this.middle.z + j * cell);
				this.free.cells.set(key, isFree);

				return isFree;
			},
			fronts: spreadOut(free, Lodgers, [stash, entry, hall]),
			backs: spreadOut(listFree(this.middle, 9 * scale, isBackFree, Cell * scale), Lodgers, [back])
		};
	}

	private add(guest: Guest, goal: Goal, seed: number): Walker {
		const look = this.place.lookOf(getWho(seed, guest.id));
		const spot = goal === 'door' ? this.doorstep : goal === 'bang' ? this.layout.back : this.getSpot(goal);
		const {fx, fz} = this.frame;
		const walker: Walker = {
			id: guest.id, ...spot, y: this.room.floorHeight, heading: goal === 'door' ? Math.atan2(-fx, -fz) : Math.atan2(fx, fz),
			look, walking: false, phase: 0, hurt: getArms(getPerson(this.scenario, seed, guest.id), seed, guest.id), isTurned: false, wait: 1,
			goal, way: [], isRunning: false
		};

		if (goal === 'door' && this.seen > JustHere) {
			this.comeAlong(walker);
		}

		this.walkers.set(guest.id, walker);

		return walker;
	}

	/** Along the road to the door, from a side where nobody sees them come out of nothing, if there is one (W7) */
	private comeAlong(walker: Walker): void {
		const {from} = this.scenario.outbreak.home;
		const first = Math.floor(share(`${walker.id} way`) * from.length);
		const spots = from.map((_, i) => placeTowards(this.frame, from[(first + i) % from.length], ComesFrom));
		const start = spots.find(({x, z}) => !this.place.isInView?.(x, z)) ?? spots[0];

		walker.way = [placeAtHouse(this.frame, Porch, DoorAlong), this.doorstep];
		Object.assign(walker, start, {heading: Math.atan2(walker.way[0].x - start.x, walker.way[0].z - start.z), y: this.place.getGround(start.x, start.z) ?? walker.y});
	}

	/** At the door, and not still on the way there */
	public isAtDoor(id: string): boolean {
		const walker = this.walkers.get(id);

		return walker?.goal === 'door' && walker.way.length === 0;
	}

	/** A place in the room that nobody has */
	private getSpot(goal: Goal): Spot {
		const {fronts, backs, hall, back, braces} = this.layout;
		const spots = goal === 'back' ? backs : goal === 'brace' && braces.length ? braces : fronts;
		const isTaken = (spot: Spot): boolean => [...this.walkers.values()].some(other => {
			const end = other.way[other.way.length - 1] ?? other;

			return Math.hypot(end.x - spot.x, end.z - spot.z) < Body * this.frame.scale;
		});

		return spots.find(spot => !isTaken(spot)) ?? spots[0] ?? (goal === 'back' ? back : hall);
	}

	private getWay(walker: Walker, goal: Goal, isFleeing: boolean): Corner[] {
		const {entry, hall, back, isFrontFree, isBackFree} = this.layout;
		const cell = Cell * this.frame.scale;
		const front = (from: Spot, to: Spot): Corner[] => findWay(from, to, isFrontFree, cell);
		const behind = (from: Spot, to: Spot): Corner[] => findWay(from, to, isBackFree, cell);
		const out = (outside: number, right: number): Corner => placeAtHouse(this.frame, outside, right);
		const isOutside = this.getDepth(walker.x, walker.z) < ArcadeDepth;
		const isBehind = walker.goal === 'back' || walker.goal === 'bang';
		// from wherever they are to the hall side of the inner door, or into the room from the street
		const toFront: Corner[] = isOutside ? [this.doorstep, {...entry, opens: 'front', shuts: 'front'}] :
			isBehind ? [...behind(walker, back), {...hall, opens: 'inner'}] : [];
		const from = isOutside ? entry : isBehind ? hall : walker;

		switch (goal) {
			case 'front':
			case 'brace':
				return [...toFront, ...front(from, this.getSpot(goal))];
			case 'back':
				return isBehind ? behind(walker, this.getSpot('back')) :
					[...toFront, ...front(from, hall), {...back, opens: 'inner', shuts: 'inner'}, ...behind(back, this.getSpot('back'))];
			case 'bang':
				return behind(walker, back);
			default:
				return [
					...isOutside ? [] : [...toFront, ...front(from, entry), {...this.doorstep, opens: 'front' as const, ...(isFleeing ? {} : {shuts: 'front' as const})}],
					out(Porch, DoorAlong), this.getWayOff(walker.id)
				];
		}
	}

	/** Off along the road, to one side or the other */
	private getWayOff(id: string): Corner {
		const {from} = this.scenario.outbreak.home;

		return placeTowards(this.frame, from[Math.floor(share(`${id} off`) * from.length)], GoesTo);
	}

	private setDoor(which: 'front' | 'inner', isOpen: boolean): void {
		if (which === 'inner') {
			this.inner.state.isOpen = isOpen;
		} else {
			this.pullFront(isOpen);
		}

		const {x, z} = which === 'inner' ? this.inner.place : this.door;
		this.place.playAt(which === 'front' && this.room.leaf.shutter ? 'shutter_roll' : isOpen ? 'door_creak' : 'door_slam', x, z, isOpen ? 0.7 : 0.4);
	}

	/** The shutter goes up or down, which takes a moment; a front without one has a leaf */
	private pullFront(isOpen: boolean): void {
		const {state, shutter} = this.room.leaf;

		if (shutter) {
			Object.assign(shutter, {isOpen, rest: 0});
		} else {
			state.isOpen = isOpen;
		}
	}

	private isOpen(which: 'front' | 'inner'): boolean {
		return which === 'inner' ? this.inner.state.isOpen : !this.isFrontShut;
	}

	private move(walker: Walker, seconds: number, collision: WalkCollision): void {
		const {scale} = this.frame;
		let left = (walker.isRunning ? RunSpeed : WalkSpeed) * scale * seconds;
		let run = 0;

		while (left > 0 && walker.way.length) {
			const [next] = walker.way;

			if (next.opens && !this.isOpen(next.opens)) {
				// a shutter is pulled once and then takes its time: they wait before it
				if (next.opens === 'inner' || !this.room.leaf.shutter?.isOpen) {
					this.setDoor(next.opens, true);
				}

				if (!this.isOpen(next.opens)) {
					break;
				}
			}

			const [dx, dz] = [next.x - walker.x, next.z - walker.z];
			const away = Math.hypot(dx, dz);
			const step = Math.min(left, away);

			if (away > 1e-6) {
				walker.x += dx / away * step;
				walker.z += dz / away * step;
				walker.heading = HomeScene.turn(walker.heading, Math.atan2(dx, dz), seconds);
			}

			left -= Math.max(step, 1e-6);
			run += step;

			if (away - step < There * scale) {
				if (next.shuts && this.isOpen(next.shuts)) {
					this.setDoor(next.shuts, false);
				}

				walker.way.shift();
			}
		}

		walker.walking = run > 0;
		walker.phase = (walker.phase + (run > 0 ? run / scale / StrideLength : seconds / IdleSeconds)) % 1;
		walker.y = collision.getFloorHeight(walker.x, walker.z, walker.y) ?? this.place.getGround(walker.x, walker.z) ?? walker.y;

		if (!walker.way.length && walker.goal === 'bang') {
			this.bang(walker, seconds);
		}
	}

	/** One who stands turns to the player when they are near, else to the door or into the room */
	private face(walker: Walker, x: number, z: number, seconds: number): void {
		if (walker.way.length || walker.goal === 'bang') {
			return;
		}

		const {fx, fz, scale} = this.frame;

		if (walker.goal === 'brace') {
			walker.heading = HomeScene.turn(walker.heading, Math.atan2(fx, fz), seconds);
			return;
		}

		const isNear = Math.hypot(x - walker.x, z - walker.z) < Heeds * scale;
		const [dx, dz] = isNear ? [x - walker.x, z - walker.z] :
			walker.goal === 'door' ? [-fx, -fz] : [this.middle.x - walker.x, this.middle.z - walker.z];

		walker.heading = HomeScene.turn(walker.heading, Math.atan2(dx, dz), seconds);
	}

	/** The nearer way round, not in an instant */
	private static turn(from: number, to: number, seconds: number): number {
		const off = Math.atan2(Math.sin(to - from), Math.cos(to - from));

		return from + Math.sign(off) * Math.min(Math.abs(off), TurnSpeed * seconds);
	}

	/** Against the door it is shut in by: that shakes, and holds */
	private bang(walker: Walker, seconds: number): void {
		const {x, z, inX, inZ} = this.inner.place;

		walker.heading = HomeScene.turn(walker.heading, Math.atan2(-inX, -inZ), seconds);
		walker.wait -= seconds;

		if (walker.wait <= 0) {
			walker.wait = BangEvery[0] + Math.random() * (BangEvery[1] - BangEvery[0]);
			this.inner.state.rattle = 0.4;
			this.place.playAt('door_thump', x, z, 1);
		}
	}

	private readonly scared: Set<string> = new Set();

	/** They do not walk off, they run */
	public scare(id: string): void {
		this.scared.add(id);
	}

	/** How many of those who live here stand at the door */
	public get helpers(): number {
		return [...this.walkers.values()].filter(({goal, way}) => goal === 'brace' && !way.length).length;
	}

	/** In the house or in the arcade before it */
	public isUnderRoof(x: number, z: number): boolean {
		const {out, right} = findAtHouse(this.frame, {x, z});

		return out < 0.5 && out > -HouseDepth && Math.abs(right) < HouseWidth / 2;
	}

	/** In the arcade, within arm's length of the shut front (W5) */
	public isAtFront(x: number, z: number): boolean {
		const {out, right} = findAtHouse(this.frame, {x, z});

		return out > -ArcadeDepth && out < -ArcadeDepth + 1.25 && Math.abs(right) < 2.1;
	}

	/** A blow from outside: the shutter shakes */
	public hitFront(volume: number): void {
		const {state, shutter} = this.room.leaf;

		state.rattle = 0.4;

		if (shutter) {
			shutter.rattle = 0.45;
		}

		this.place.playAt('door_thump', this.door.x, this.door.z, volume);
	}

	/** It gives way, and hangs open from then on: call `keepBroken` as long as it is */
	public breakFront(): void {
		const {leaf, floorHeight} = this.room;
		const {x, z} = this.door;
		const {fx, fz, scale} = this.frame;

		leaf.state.isLocked = false;
		this.keepBroken();
		this.place.playAt('floor_collapse', x, z, 1);
		woodBursts.push({x, y: floorHeight + scale, z, floor: floorHeight, dx: -fx, dz: -fz, scale});
	}

	/** Nobody can shut it */
	public keepBroken(): void {
		if (this.room) {
			const {state, shutter} = this.room.leaf;

			state.isBroken = true;

			// it does not roll up, it is torn out of its rails and stays where it hangs
			if (shutter) {
				Object.assign(shutter, {isOpen: false, isTorn: true, rest: TornLift, lift: TornLift});
			} else {
				this.pullFront(true);
			}
		}
	}

	public shutFront(): void {
		if (this.room) {
			this.pullFront(false);
			this.room.leaf.state.isBroken = false;

			if (this.room.leaf.shutter) {
				this.room.leaf.shutter.isTorn = false;
			}
		}
	}

	/** The next place for one of the dead on the way to somewhere in the house, or out of it; null when the house is not in the way */
	public leadDead(dead: Dead, to: Spot, seconds: number): Spot | null {
		if (!this.layout) {
			return null;
		}

		const isIn = this.isInside(dead.x, dead.z);
		const isGoalIn = this.isInside(to.x, to.z);

		if (!isIn) {
			return isGoalIn ? getWayIn(this.frame, dead, !this.isFrontShut, DoorAlong + Math.max(-0.6, Math.min(2.4, (dead.pace - 0.85) * 6))) : null;
		}

		// out again through the door
		const end = isGoalIn ? to : this.layout.entry;
		const {scale} = this.frame;

		if (!isGoalIn && Math.hypot(end.x - dead.x, end.z - dead.z) < 0.5 * scale) {
			return this.doorstep;
		}

		const known = this.ways.get(dead);

		if (known) {
			known.wait -= seconds;
		}

		if (!known || known.wait <= 0 || Math.hypot(known.to.x - end.x, known.to.z - end.z) > 0.5 * scale) {
			this.ways.set(dead, {to: {x: end.x, z: end.z}, way: findWay({x: dead.x, z: dead.z}, end, this.layout.isFree, Cell * scale), wait: LookEvery * 2});
		}

		const {way} = this.ways.get(dead);

		while (way.length > 1 && Math.hypot(way[0].x - dead.x, way[0].z - dead.z) < 2 * There * scale) {
			way.shift();
		}

		return way[0] ?? end;
	}

	/** The player lets somebody out or shuts somebody in: the door goes with it */
	public openInner(): void {
		if (this.inner.place && !this.inner.state.isOpen) {
			this.setDoor('inner', true);
		}
	}
}
