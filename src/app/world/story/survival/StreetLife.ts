// What goes on in the street of the survival story from day to day (#1148, W6): the garbage truck, riders who deliver, ambulances, the bags
// that are not fetched any more, the roadblock, a car that is taken, and what all of that sounds like. The rules are in lib/game/story:
// passes.ts, rubbish.ts, roadblock.ts, theft.ts. Only the survival story has one
import type {Footprint} from "../../../../lib/game/footprint";
import {getFootprint, Lane, Placed, place as placeVehicle, RoadLine, Shown, Vehicle} from "../../../../lib/game/traffic";
import {share} from "../../../../lib/game/ledger";
import {getDue, movePass, Pass, PassKind, placePass, planPass} from "../../../../lib/game/story/passes";
import {planRoadblock, Roadblock} from "../../../../lib/game/story/roadblock";
import {getHeapSize, getHeapSpots, getNewPiles, getPiles, HeapSpot, Pile} from "../../../../lib/game/story/rubbish";
import type {LinePerson} from "../../../../lib/game/story/shopLine";
import {findStreets} from "../../../../lib/game/story/streetPath";
import {getTheft, planTheft, Theft, TheftTimes} from "../../../../lib/game/story/theft";
import type {TownNumbers} from "../../../../lib/game/story/town";
import {getRoadKey} from "../../../../lib/game/story/jam";
import type {TownWords} from "../../../../lib/game/story/words";
import type {StoreFront} from "../../../systems/StoreSystem";
import type {CardView} from "./CounterCard";
import Looters from "./Looters";

/** Drawn by StreetSystem, on the ground */
export interface StreetProp extends Pile {
	model: 'trash_bags' | 'barricade' | 'trafficCone' | 'deliveryBox';
}

/** Somebody sits in it: drawn by StreetSystem with the traffic */
export interface Driven extends Placed {
	vehicle: Vehicle;
	/** Metres the others keep off before and behind it, beside the usual */
	room: number;
}

export interface StreetLifePlace {
	getLanes(): readonly Lane[];
	/** Of every tile there is, within so many metres */
	getRoads(x: number, z: number, reach: number): RoadLine[];
	getFronts(x: number, z: number, reach: number): StoreFront[];
	isFree(x: number, z: number): boolean;
	isInView(x: number, z: number): boolean;
	lookOf(id: string): number;
	playAt(sound: string, x: number, z: number, volume: number): void;
	/** What drives and stands on the roads in this frame */
	getTraffic(): readonly Shown[];
	/** What is heard now and then out of doors: null is as in the other games, none is silence */
	setAround(sounds: string[] | null, every: number): void;
}

/** The player and the story in this frame */
export interface StreetLifeNow {
	x: number;
	z: number;
	scale: number;
	seconds: number;
	isPhone: boolean;
	/** In a car: how fast, m/s. Null on foot */
	speed: number | null;
	day: number;
	/** Share of the day that is light */
	light: number;
	isDark: boolean;
	stage: string;
	begun: Record<string, number>;
	seed: number;
	/** The last night: nobody is out any more */
	isLastNight: boolean;
	/** What stands in the road: parked, left there or in line */
	standing: readonly Footprint[];
	/** The shop nearest to home, as far as one knows; and home */
	shop: {x: number; z: number} | null;
	home: {x: number; z: number};
	isPried(front: StoreFront): boolean;
	/** Said once, and kept with the game */
	hasSeen(key: string): boolean;
	see(key: string): void;
	say(text: string, who?: string): void;
}

/** Metres: a road this near is the one they come down, so far to both sides, and never appearing nearer than this */
const RoadNear = 55;
const StreetReach = 150;
const AppearFrom = 45;
/** Farther from the player than this nobody has to drive on, metres */
const Lost = 260;
/** Of a shop or of the way to it: there people put their bags out, metres */
const ShopNear = 90;
const HeapsNear = 110;
/** From the door of a shop, metres: nobody puts bags there */
const DoorFree = 3.5;
const LookEvery = 1;
/** Metres: nearer than this one sees bags come out of nothing (W7) */
const HeapSeen = 75;
/** So near it is seen how the roadblock comes to be: then it waits, metres */
const BuiltUnseen = 45;
const RoadsAround = 330;
/** Metres: whoever stands at the roadblock speaks to somebody on foot, or in a car that has slowed down to this, m/s */
const AskNear = 6.5;
const AskCar = 9;
const AskSpeed = 2.5;
const AskAgain = 22;
/** How long after it began somebody's car is still taken, days */
const TheftFor = 1.3;
const TheftNear = 32;
const TheftHeard = 50;
/** Seconds each of them plays */
const Tune = 9.6;
const Siren = 1.8;
/** Metres from which a passing vehicle is heard */
const PassHeard = 30;

export default class StreetLife {
	private passes: Pass[] = [];
	private readonly soundWaits: WeakMap<Pass, number> = new WeakMap();
	/** Those due that have found no free street yet, and seconds they still try */
	private due: {kind: PassKind; left: number}[] = [];
	private day: number = null;
	private wait: number = 0;
	private readonly spots: Map<string, {spots: HeapSpot[]; isSettled: boolean}> = new Map();
	private heaps: Pile[] = [];
	/** Piles that have only just come and wait until nobody looks; not for whoever has just got here */
	private readonly held: Set<string> = new Set();
	private readonly shown: Set<string> = new Set();
	private isFresh: boolean = true;
	private asked: {question: number; isAway: boolean} = {question: 0, isAway: true};
	private theft: {scene: Theft; time: number} = null;
	private actors: LinePerson[] = [];
	private guards: LinePerson[] = [];
	private readonly looters: Looters;
	private passWait: number = 3;
	private hornWait: number = 2;
	private isThere: boolean = false;

	/** @param roadblock where it was put, from the save */
	public constructor(
		private readonly place: StreetLifePlace, private readonly numbers: TownNumbers, private readonly words: TownWords,
		public roadblock: Roadblock | null
	) {
		this.looters = new Looters(place, numbers.looters);
	}

	/** They take the places of as many of the crowd */
	public get people(): LinePerson[] {
		return [...this.actors, ...this.guards, ...this.looters.people];
	}

	public get driven(): Driven[] {
		const car = this.theft && getTheft(this.theft.scene, this.theft.time).car;

		return [
			...this.passes.map(pass => ({vehicle: pass.vehicle, room: 0, ...placePass(pass)})),
			// nobody drives up to where they pull somebody out
			...(car ? [{vehicle: this.theft.scene.vehicle, room: this.theft.time < TheftTimes.goes ? 7 : 0, ...car}] : [])
		];
	}

	public get props(): StreetProp[] {
		const block = this.isThere ? this.roadblock : null;

		return [
			...this.heaps.map(pile => ({model: 'trash_bags' as const, ...pile})),
			...(block?.barriers ?? []).map(({x, z, heading}) => ({model: 'barricade' as const, x, z, heading, size: 1})),
			...(block?.cones ?? []).map(({x, z, heading}) => ({model: 'trafficCone' as const, x, z, heading, size: 1})),
			...this.passes.filter(({kind}) => kind === 'delivery').map(pass => ({model: 'deliveryBox' as const, ...placePass(pass), size: 1}))
		];
	}

	/** In the way of everybody */
	public get blocks(): Footprint[] {
		return this.isThere ? this.roadblock?.barriers ?? [] : [];
	}

	public clear(): void {
		this.passes = [];
		this.due = [];
		this.heaps = [];
		this.held.clear();
		this.shown.clear();
		this.isFresh = true;
		this.actors = [];
		this.guards = [];
		this.theft = null;
		this.day = null;
		this.wait = 0;
		this.isThere = false;
		this.asked = {question: 0, isAway: true};
		this.looters.clear();
	}

	/** Every frame one is there */
	public update(now: StreetLifeNow): void {
		this.wait -= now.seconds;

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.keepHeaps(now);
			this.keepRoadblock(now);
			this.startTheft(now);
		}

		this.keepPasses(now);
		this.keepTheft(now);
		this.keepGuards(now);
		this.looters.update(
			now.x, now.z, now.scale, now.seconds, now.seed,
			now.isDark && !now.isLastNight && now.begun.shopsPried !== undefined ? Math.floor(now.day) : null, now.isPried
		);
		this.sound(now);
	}

	private getBlocks({standing}: StreetLifeNow): Footprint[] {
		return [...standing, ...this.blocks];
	}

	private keepPasses(now: StreetLifeNow): void {
		const {x, z, scale, seconds, day, begun, stage, seed, light} = now;

		// a day that was skipped or slept through: whoever came then has passed
		if (this.day !== null && day > this.day && day - this.day < 0.02) {
			this.due.push(...getDue(this.numbers, begun, stage, seed, this.day, day, light).map(kind => ({kind, left: 30})));
		}

		this.day = day;
		this.due = this.due.filter(one => {
			one.left -= seconds;

			return one.left > 0 && (this.passes.some(({kind}) => kind === one.kind) || !this.start(one.kind, now));
		});

		if (this.passes.length === 0) {
			return;
		}

		const others: Footprint[] = [
			...this.getBlocks(now),
			// not over the player
			{x, z, heading: 0, length: 0.8, width: 0.8}
		];

		this.passes = this.passes.filter(pass => {
			const at = placePass(pass);

			return Math.hypot(at.x - x, at.z - z) < Lost * scale && movePass(
				pass, this.numbers, seconds, [...others, ...this.place.getTraffic().filter(({vehicle}) => vehicle !== pass.vehicle)],
				spot => this.place.isInView(spot.x, spot.z)
			);
		});
	}

	private start(kind: PassKind, now: StreetLifeNow): boolean {
		const {x, z, scale, seed, day} = now;
		const draw = share(`${seed} ${kind} ${Math.floor(day * 200)}`);

		for (const street of findStreets(this.place.getLanes().map(({road}) => road), x, z, scale, RoadNear, StreetReach)) {
			const pass = planPass(kind, street, this.getBlocks(now), draw, AppearFrom, StreetReach, this.numbers.garbage.stopEvery * (0.4 + draw * 0.6));

			if (pass) {
				this.passes.push(pass);

				return true;
			}
		}

		return false;
	}

	private keepHeaps({x, z, scale, day, begun, seed, isPhone}: StreetLifeNow): void {
		const {rubbish} = this.numbers;

		// what the last truck still comes for does not lie there before it has gone
		if (begun.garbageStops === undefined || this.passes.some(({kind}) => kind === 'garbage')) {
			this.heaps = [];
			return;
		}

		const fronts = this.place.getFronts(x, z, HeapsNear + ShopNear);
		const away = (at: {x: number; z: number}): number => Math.hypot(at.x - x, at.z - z);

		for (const lane of this.place.getLanes()) {
			const key = getRoadKey(lane);

			if (!this.spots.get(key)?.isSettled) {
				// the houses may come after the road: asked again until one is right there
				this.spots.set(key, {
					spots: getHeapSpots(lane, this.numbers, seed, scale).filter(spot => this.place.isFree(spot.x, spot.z)),
					isSettled: lane.road.points.some(([px, pz]) => Math.hypot(px - x, pz - z) < HeapsNear * scale)
				});
			}
		}

		this.heaps = this.place.getLanes().flatMap(lane => this.spots.get(getRoadKey(lane)).spots)
			.filter(spot => away(spot) < HeapsNear * scale && fronts.some(front => Math.hypot(front.x - spot.x, front.z - spot.z) < ShopNear * scale) &&
				!fronts.some(({x: fx, z: fz, rotation, door, scale: s}) => Math.hypot(fx + Math.sin(rotation) * (door + s) - spot.x, fz + Math.cos(rotation) * (door + s) - spot.z) < DoorFree * s) &&
				!(this.roadblock?.guards ?? []).some(guard => Math.hypot(guard.x - spot.x, guard.z - spot.z) < 3 * scale))
			.sort((a, b) => away(a) - away(b))
			.flatMap(spot => getPiles(spot, getHeapSize(this.numbers, begun, day, spot.draw), scale)
				.filter((_, i) => !this.isHeld(spot, i, getNewPiles(this.numbers, begun, day, spot.draw), away(spot) < HeapSeen * scale)))
			.slice(0, isPhone ? rubbish.phoneMost : rubbish.most);
		this.isFresh = false;
	}

	/** The `i`th pile of a heap has come just now, before the eyes of the player: it waits until they look away */
	private isHeld(spot: HeapSpot, i: number, newFrom: number, isNear: boolean): boolean {
		const key = `${spot.x},${spot.z},${i}`;

		if (this.isFresh || !isNear || !this.place.isInView(spot.x, spot.z) || i < newFrom && !this.held.has(key)) {
			this.held.delete(key);
			this.shown.add(key);

			return false;
		}

		if (!this.shown.has(key)) {
			this.held.add(key);
		}

		return this.held.has(key);
	}

	/** Put there while nobody looks, and always in the same place */
	private keepRoadblock({x, z, scale, begun, shop, home}: StreetLifeNow): void {
		if (begun.roadblocks === undefined) {
			this.isThere = false;
			return;
		}

		if (!this.roadblock && shop) {
			this.roadblock = planRoadblock(this.place.getRoads(shop.x, shop.z, RoadsAround), shop, home, scale, this.numbers);
		}

		if (this.roadblock && !this.isThere) {
			const {gap} = this.roadblock;

			this.isThere = Math.hypot(gap.x - x, gap.z - z) > BuiltUnseen * scale || !this.place.isInView(gap.x, gap.z);
		}
	}

	private keepGuards({x, z, scale, seconds, isDark}: StreetLifeNow): void {
		// in the dark nobody stands out there
		if (!this.isThere || isDark) {
			this.guards = [];
			return;
		}

		if (this.guards.length === 0) {
			this.guards = this.roadblock.guards.map((at, i): LinePerson => ({
				...at, id: `guard ${i}`, look: this.place.lookOf(`guard ${i}`), walking: false, phase: i * 0.5, role: 'waits', hasBags: false, next: 0
			}));
		}

		this.guards.forEach((one, i) => {
			const isNear = Math.hypot(x - one.x, z - one.z) < 14 * scale;
			const to = isNear ? Math.atan2(x - one.x, z - one.z) : this.roadblock.guards[i].heading;
			const off = Math.atan2(Math.sin(to - one.heading), Math.cos(to - one.heading));

			one.heading += Math.sign(off) * Math.min(Math.abs(off), 3 * seconds);
			one.phase = (one.phase + seconds / 4) % 1;
		});
	}

	/** Two questions, and whoever answers may go on: nothing is taken. Null when nobody asks */
	public describe({x, z, scale, day, speed, hasSeen, see, say}: Pick<StreetLifeNow, 'x' | 'z' | 'scale' | 'day' | 'speed' | 'hasSeen' | 'see' | 'say'>): CardView | null {
		const {title, asks, pass, known} = this.words.roadblock;
		const key = `roadblock ${Math.floor(day)}`;

		if (!this.guards.length) {
			return null;
		}

		const away = Math.min(...this.guards.map(one => Math.hypot(one.x - x, one.z - z))) / scale;

		if (away > AskAgain) {
			this.asked = {question: 0, isAway: true};
		}

		if (away > (speed === null ? AskNear : AskCar) || speed !== null && speed > AskSpeed) {
			return null;
		}

		if (hasSeen(key)) {
			// they know the face by now: one word, each time one comes
			if (this.asked.isAway) {
				this.asked.isAway = false;
				say(known, title[1]);
			}

			return null;
		}

		const {ask, answers} = asks[this.asked.question];

		return {
			// whoever asks is seen between the question and the answers
			title: title[0], aside: '', note: '', lead: `${title[1]}：「${ask}」`, isSplit: true,
			buttons: answers.map(([text, note], i) => ({
				key: i ? 'T' : 'Y', title: text, note, run: (): void => {
					this.asked.question++;
					this.asked.isAway = false;

					if (this.asked.question >= asks.length) {
						this.asked.question = 0;
						see(key);
						say(pass, title[1]);
					}
				}
			}))
		};
	}

	private startTheft(now: StreetLifeNow): void {
		const {x, z, scale, begun, day, isDark, speed, hasSeen, see, seed} = now;

		if (this.theft || isDark || begun.carTheft === undefined || day - begun.carTheft > TheftFor || speed !== null && speed > AskSpeed || hasSeen('scene carTheft')) {
			return;
		}

		for (const street of findStreets(this.place.getLanes().map(({road}) => road), x, z, scale, TheftNear, StreetReach, 2.4)) {
			const scene = planTheft(street, this.getBlocks(now), share(`${seed} theft`), at => this.place.isInView(at.x, at.z));

			if (scene) {
				this.theft = {scene, time: 0};
				see('scene carTheft');
				return;
			}
		}
	}

	/** Of those who are there together no two look the same */
	private pickLook(id: string): number {
		const taken = this.actors.map(({look}) => look);
		const looks = Array.from({length: 12}, (_, i) => this.place.lookOf(i ? `${id} ${i}` : id));

		return looks.find(look => !taken.includes(look)) ?? looks[0];
	}

	private keepTheft({x, z, scale, seconds, say}: StreetLifeNow): void {
		if (!this.theft) {
			return;
		}

		const before = this.theft.time;
		const time = this.theft.time = before + seconds;
		const {people, isOver} = getTheft(this.theft.scene, time);
		const isAt = (moment: number): boolean => before < moment && time >= moment;
		const driver = people.find(({id}) => id === 'driver');
		const spot = getTheft(this.theft.scene, TheftTimes.stops).car;

		if (Math.hypot(spot.x - x, spot.z - z) < TheftHeard * scale) {
			const {seen, driver: says} = this.words.theft;

			if (isAt(TheftTimes.stops)) {
				this.place.playAt('horn', spot.x, spot.z, 0.8);
			} else if (isAt(TheftTimes.out)) {
				say(seen[1], seen[0]);
			} else if (isAt(TheftTimes.goes + 4)) {
				say(says[1], says[0]);
			}
		}

		const isGone = time > TheftTimes.leaves + 5 && (!driver || !this.place.isInView(driver.x, driver.z));

		if (isOver || isGone) {
			this.theft = null;
			this.actors = [];
			return;
		}

		// kept as the same bodies from frame to frame: that is how they are drawn
		this.actors = people.map(({id, x: px, z: pz, heading, walking, isRunning}) => {
			const one = this.actors.find(other => other.id === `theft ${id}`) ?? {
				id: `theft ${id}`, look: this.pickLook(`theft ${id}`), phase: 0, role: 'leaves' as const, hasBags: false, next: 0, x: px, z: pz, heading, walking
			};

			return Object.assign(one, {x: px, z: pz, heading, walking, phase: (one.phase + seconds * (isRunning ? 2.6 : walking ? 0.9 : 0.25)) % 1});
		});
	}

	/** Engines and horns, then sirens, then dogs, then nothing */
	private sound({x, z, scale, seconds, begun}: StreetLifeNow): void {
		const {passEvery, hornEvery, dogEvery} = this.numbers.sounds;

		this.place.setAround(begun.silence !== undefined ? [] : begun.onlyDogs !== undefined ? ['dog_bark'] : null, dogEvery);

		for (const pass of this.passes) {
			const left = (this.soundWaits.get(pass) ?? 0) - seconds;

			this.soundWaits.set(pass, left);

			if (left <= 0 && pass.kind !== 'delivery') {
				const {x: px, z: pz} = placePass(pass);

				this.soundWaits.set(pass, pass.kind === 'garbage' ? Tune : Siren);
				this.place.playAt(pass.kind === 'garbage' ? 'garbage_truck_tune' : 'ambulance_siren', px, pz, 1);
			}
		}

		this.passWait -= seconds;

		if (this.passWait <= 0) {
			this.passWait = passEvery * (0.6 + Math.random() * 0.8);
			const near = this.findPassing(x, z, scale);

			if (near) {
				this.place.playAt('motorbike_pass', near.x, near.z, 0.6);
			}
		}

		// those who sit in the line lose their patience; later nobody sits in there
		if (begun.exodus !== undefined && begun.policeGone === undefined) {
			this.hornWait -= seconds;

			if (this.hornWait <= 0) {
				this.hornWait = hornEvery * (0.5 + Math.random());
				const line = this.place.getTraffic().filter(one => Math.hypot(one.x - x, one.z - z) < PassHeard * 1.4 * scale && one.length > 2.5);
				const one = line[Math.floor(Math.random() * line.length)];

				if (one) {
					this.place.playAt('horn', one.x, one.z, 0.55);
				}
			}
		}
	}

	/** A scooter that goes by right now */
	private findPassing(x: number, z: number, scale: number): Placed | null {
		const at = [
			...this.passes.filter(({kind}) => kind === 'delivery').map(pass => placePass(pass)),
			...this.place.getLanes().flatMap(lane => lane.vehicles.filter(({type, hidden}) => type === 'scooter' && !hidden)
				.map(vehicle => placeVehicle(lane, vehicle, scale, false)))
		].filter(one => Math.hypot(one.x - x, one.z - z) < PassHeard * scale);

		return at[0] ?? null;
	}
}
