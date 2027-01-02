// The dead in the street of the survival story as they come, hide from the day, follow noise and light, and get at the front door
// (#1148, W5). When and how many is in lib/game/story/streetDead.ts, how one of them walks and bites in lib/game/dead.ts
import type {Dead, DeadManner, DeadVariety, Lure} from "~/lib/game/dead";
import {share} from "~/lib/game/ledger";
import {createField, Field, followField, growField, isFieldReady, isOnField} from "~/lib/game/story/field";
import {placeAtHouse} from "~/lib/game/story/house";
import {fleeHome, getWho} from "~/lib/game/story/knocks";
import {getDay, isDark, Story} from "~/lib/game/story/progress";
import type {Scenario} from "~/lib/game/story/scenario";
import {
	fellStray, getManner, getStepNoise, getWay, getWayHome, isDuskNear, isOfHorde, isStreetUnsafe, passStreet, rummage, skipStreet, Stray, StreetKept, wearDoor
} from "~/lib/game/story/streetDead";
import {fillAll, NightWords, Words} from "~/lib/game/story/words";
import type {Stash} from "~/lib/game/stash";
import {Tuning} from "~/lib/game/tuning";
import type {CardButton, CardView} from "./CounterCard";
import type HomeLife from "./HomeLife";

/** Metres: farther off than this nobody is kept on the move, and the same one is there again once the player is nearer */
const Lost = 62;
/** From the house: there the door is hit and the lamp drawn to */
const HomeNear = 75;
/** Places looked at in one frame for one who comes, and for one who looks for shade */
const Tries = 6;
/** Seconds between two blows of one of them: shorter than a bite, or it would sound like one (deadVoices.ts) */
const BlowEvery = [1.1, 2.1];
/** They go about here for so long, seconds, and so far, metres */
const RoamFor = [18, 34];
const RoamWide = 14;
/** In the shade, metres: how far one goes for it, and how far from the player's house; seconds until it looks again */
const ShadeReach = 34;
const ShadeFromHome = 14;
const ShadeAgain = 20;
/** Open country: after looking so long, seconds, it stands where it is no trouble, so far from the house, metres (W7) */
const NoShadeAfter = 6;
const OpenFromHome = 34;
/** 估：走了這麼久還在原地附近，就繞路 */
const StuckAfter = 1.2;
const DetourTurn = 1.25;
/** Whoever waits at the door runs from one this near, metres */
const ScareFrom = 9;
/** To mend the door, metres: how near one stands, and how far off all of them are */
const MendReach = 2.6;
const MendAlone = 15;
/** One of them this near: nobody reads about lamps then, metres */
const HandsFull = 5;
const SwitchReach = 3;
/**
 * The ways to the front of the house: from how far off, and the side of a square, metres; squares looked at in one frame. A square is
 * narrower than the room that is asked for in it, or a thin wall would stand unseen between two of them
 */
const FieldReach = 66;
export const FieldCell = 0.85;
/** Metres around the middle of one of them that have to be free */
export const BodyRoom = 0.45;
const FieldStep = 45;
/** From here on it is the house itself that one goes round, metres */
const FieldEnd = 4;

export interface StreetPlace {
	rise(x: number, z: number, look: number, heading: number, more?: DeadVariety): Dead;
	isUp(dead: Dead): boolean;
	lookOf(id: string): number;
	/** On dry ground, with so many metres to the nearest wall */
	hasRoom(x: number, z: number, metres: number): boolean;
	/** Open ground near houses where one of them can come from: not in a house, not in deep water */
	isOpen(x: number, z: number, metres: number): boolean;
	/** The player would see one appear there, however far off */
	isInView(x: number, z: number): boolean;
	/** Under an arcade, or where the sun does not get */
	isShaded(x: number, z: number): boolean;
	/** After whatever is being said right now */
	report(text: string): void;
	/** It is light again: whoever went in comes out */
	callOut(): void;
	save(): void;
	isPhone: boolean;
}

/** What is asked of the player in this frame */
export interface StreetNow {
	x: number;
	z: number;
	scale: number;
	seconds: number;
	/** Of the steps, metres a second; null when not on foot or dead */
	speed: number | null;
	isCrouching: boolean;
	isUpstairs: boolean;
	/** What one drives, and how fast, metres a second; null on foot */
	car: {x: number; z: number; speed: number} | null;
}

interface Body {
	dead: Dead;
	/** Seconds until it goes somewhere else, or looks for shade again */
	rest: number;
	/** Where it was when that was last looked at, and how long ago */
	x: number;
	z: number;
	time: number;
	/** It goes round something: to which side, for how long, and how often it has had to */
	side: number;
	detour: number;
	stuck: number;
}

const between = ([from, to]: number[]): number => from + Math.random() * (to - from);

export default class StreetDead {
	private readonly words: NightWords;
	private readonly noPower: [string, string];
	/** Without it the lamp of the house cannot burn, and the light one carries is the brightest in the street (W6) */
	public hasPower: boolean = true;
	private readonly bodies: Map<string, Body> = new Map();
	private readonly byDead: WeakMap<Dead, Body> = new WeakMap();
	/** Just opened again: whoever was in the street is there at once, seen or not */
	private isFresh: boolean = true;
	private isNight: boolean = false;
	/** Of this frame, for whoever asks after `update` */
	public now: StreetNow = null;
	private story: Story = null;
	private field: Field = null;
	/** So many of them are at the door */
	private atDoor: number = 0;
	/** For `DeadWorld.lures` */
	public lures: Lure[] = [];

	public constructor(
		private readonly scenario: Scenario, words: Words, private readonly area: string, private readonly place: StreetPlace,
		private readonly home: HomeLife, public kept: StreetKept
	) {
		this.words = words.night;
		this.noPower = words.town.noPower;
	}

	private get numbers(): Scenario['outbreak']['dead'] {
		return this.scenario.outbreak.dead;
	}

	/** The lamp of the house burns, and it is dark: to be seen from outside */
	public get isLampSeen(): boolean {
		return this.kept.isLampOn && this.isNight;
	}

	public get isBanging(): boolean {
		return this.atDoor > 0;
	}

	/** The door is broken, and one of them has come in by it (W8) */
	public get isInHouse(): boolean {
		return this.kept.door <= 0 && this.countInHouse() > 0;
	}

	private countInHouse(): number {
		return [...this.bodies.values()].filter(({dead}) => this.home.isInside(dead.x, dead.z)).length;
	}

	/** One of them is on its feet within so many metres of a place */
	public isAnyOut(at: {x: number; z: number}, metres: number): boolean {
		return this.now !== null && this.isAnyNear(at, metres);
	}

	/** Upstairs they get at nobody, and downstairs at everything: every frame, whether one sees it or not (W8) */
	public rummage({stash}: {stash: Stash}, seconds: number): void {
		const count = this.kept.door > 0 ? 0 : this.countInHouse();
		const {spoils, spoilt} = this.words.door;

		if (count === 0) {
			if (this.kept.spoilt && this.hasHeard) {
				this.place.report(fillAll(spoilt, {n: this.kept.spoilt}));
				this.kept.spoilt = 0;
			}

			this.hasHeard = false;
			return;
		}

		if (rummage(this.numbers, this.kept, stash, count, seconds)) {
			if (!this.hasHeard) {
				this.place.report(spoils);
			}

			this.hasHeard = true;
			this.place.save();
		}
	}

	/** One knows by now that they are at it */
	private hasHeard: boolean = false;

	/** Another day was asked for (?debug) */
	public jump(story: Story): void {
		this.kept = {...skipStreet(this.scenario, story, this.area), isLampOn: this.kept.isLampOn};
		this.bodies.clear();
		this.home.scene.shutFront();
	}

	/** Every time the clock of the story has moved on */
	public pass(story: Story): void {
		this.kept.isLampOn = this.kept.isLampOn && this.hasPower;
		const isNight = isDark(this.scenario, getDay(story));
		const {stray, gone, lamp} = this.words.dusk;

		if (this.isNight && !isNight) {
			this.place.callOut();
			// some of the town may have been still on its way when it was worked out
			this.field = null;
		}

		this.isNight = isNight;

		if (isDuskNear(this.scenario, story, this.kept)) {
			this.kept.warned = Math.floor(getDay(story));
			this.place.report(this.isLastEvening(story) ? gone : stray);

			if (this.kept.isLampOn) {
				this.place.report(lamp);
			}
		}

		if (passStreet(this.scenario, story, this.area, this.home.knocks, this.kept).length) {
			this.place.save();
		}
	}

	/** The evening before the last stage: nobody is about any more */
	private isLastEvening(story: Story): boolean {
		const {nightOf} = this.scenario.stages[this.scenario.stages.length - 2].until;

		return nightOf !== undefined && Math.floor(getDay(story)) >= nightOf;
	}

	/** In the dark nobody is out who believes what walks there: and on the last night nobody at all */
	public isHomeBound(mood: string): boolean {
		return this.isNight && this.hasCome && (mood === 'panics' || this.kept.done.firstHorde !== undefined);
	}

	/** There is something in the street at night by now */
	public get hasCome(): boolean {
		return this.story !== null && isStreetUnsafe(this.scenario, this.story);
	}

	/** Before the herd moves: who comes, where each of them wants to be, and what there is to hear and to see */
	public update(now: StreetNow, story: Story): void {
		this.now = now;
		this.story = story;
		const {home} = this;
		const isHomeNear = this.isNear(home.middle, HomeNear);

		if (this.kept.door <= 0) {
			home.scene.keepBroken();
		}

		if (isHomeNear && this.hasCome) {
			this.findWays();
		}

		this.keep(story);

		for (const body of this.bodies.values()) {
			this.guide(body, now, isHomeNear);
		}

		this.lures = this.getLures(now, isHomeNear);
		this.hitDoor(now, story);

		if (isHomeNear && this.isAnyNear(home.scene.doorstep, ScareFrom)) {
			home.scareVisitor(getDay(story));
		}
	}

	private isAnyNear({x, z}: {x: number; z: number}, metres: number): boolean {
		return [...this.bodies.values()].some(({dead}) => Math.hypot(dead.x - x, dead.z - z) < metres * this.now.scale);
	}

	private findWays(): void {
		const {frame, floorHeight} = this.home.scene;

		if (!this.field && floorHeight !== null) {
			this.field = createField(placeAtHouse(frame, 1.5, 0), FieldReach * frame.scale, FieldCell * frame.scale);
		}

		if (this.field && !isFieldReady(this.field)) {
			growField(this.field, FieldStep, (x, z) => this.place.hasRoom(x, z, BodyRoom));
		}
	}

	/** Along the streets to the front of the house, for one who is still far from it */
	private getWayHome({x, z}: Dead, to: {x: number; z: number}, isCareful: boolean): {x: number; z: number} | null {
		const {field} = this;

		if (!field || !isFieldReady(field) || this.home.scene.isUnderRoof(x, z)) {
			return null;
		}

		const {scale} = this.home.scene.frame;
		const isFar = (at: {x: number; z: number}, metres: number): boolean => Math.hypot(at.x - field.to.x, at.z - field.to.z) > metres * scale;
		const isForHouse = this.home.isInside(to.x, to.z) ? isFar({x, z}, FieldEnd) :
			// whoever only roams about the house goes straight once it is there
			!isFar(to, RoamWide * 2) && isFar({x, z}, RoamWide * 2);

		return isForHouse ? followField(field, x, z, isCareful) : null;
	}

	private isNear({x, z}: {x: number; z: number}, metres: number): boolean {
		return Math.hypot(this.now.x - x, this.now.z - z) < metres * this.now.scale;
	}

	/** Puts those who have come into the street, keeps where they are, and notes who is down */
	private keep(story: Story): void {
		const {horde, comeFrom} = this.numbers;
		const most = this.place.isPhone ? horde.phoneMost : horde.most;
		let isLooked = false;

		for (const stray of this.kept.strays.filter(({isDown}) => !isDown)) {
			const body = this.bodies.get(stray.id);

			if (body) {
				const {dead} = body;

				if (!this.place.isUp(dead)) {
					this.bodies.delete(stray.id);

					if (this.isNear(dead, Lost)) {
						fellStray(this.kept, stray);
						this.place.save();
					}
				} else {
					Object.assign(stray, {x: dead.x, z: dead.z});
				}

				continue;
			}

			if (stray.x !== undefined) {
				if (this.isNear({x: stray.x, z: stray.z}, Lost) && (this.isFresh || !this.place.isInView(stray.x, stray.z))) {
					this.raise(stray, story);
				}

				continue;
			}

			// one at a time, and no more of them than can be drawn
			if (isLooked || isOfHorde(stray) && this.bodies.size >= most) {
				continue;
			}

			isLooked = true;
			const spot = this.findSpot(this.isNear(this.home.middle, HomeNear) ? getWayHome(story.seed, stray, this.scenario.outbreak.home.from) : getWay(story.seed, stray), comeFrom.least, comeFrom.most, isOfHorde(stray));

			if (spot) {
				Object.assign(stray, spot);
				this.raise(stray, story);
			}
		}

		this.isFresh = false;
	}

	/** Seconds that a place on that side has been looked for in vain */
	private tried: number = 0;

	/** Out of sight on that side of the player, or as near to it as there is room */
	private findSpot(way: number, least: number, most: number, isCrowd: boolean): {x: number; z: number} | null {
		const {x, z, scale} = this.now;

		for (let i = 0; i < Tries; i++) {
			// wider with every look: at last from anywhere
			const wide = Math.min(Math.PI, (isCrowd ? 0.2 : 0.1) + this.tried * 0.02);
			const angle = way + (Math.random() - 0.5) * 2 * wide;
			const distance = (least + Math.random() * (most - least)) * scale;
			const spot = {x: x + Math.cos(angle) * distance, z: z + Math.sin(angle) * distance};

			this.tried++;

			if (this.isOpen(spot) && this.canGetHere(spot) && !this.place.isInView(spot.x, spot.z)) {
				this.tried = isCrowd ? Math.min(this.tried, 10) : 0;

				return spot;
			}
		}

		return null;
	}

	private isOpen({x, z}: {x: number; z: number}): boolean {
		return this.place.isOpen(x, z, BodyRoom);
	}

	/** Not from a yard with a wall around it; away from home that is not known */
	private canGetHere({x, z}: {x: number; z: number}): boolean {
		const {field, now} = this;

		return !field || !isFieldReady(field) || !isOnField(field, now.x, now.z) && !this.home.isInside(now.x, now.z) || isOnField(field, x, z);
	}

	private raise(stray: Stray, story: Story): void {
		const {x, z, id, guest} = stray;
		const draw = (what: string): number => share(`${story.seed}/${id}/${what}`);
		const who = getWho(story.seed, guest ?? id);
		const dead = this.place.rise(x, z, this.place.lookOf(who), Math.atan2(this.now.x - x, this.now.z - z), {
			// 0 are the clothes they had on at the door
			...(guest ? {tint: 0} : {tint: Math.floor(draw('tint') * 8)}), pace: 0.78 + draw('pace') * 0.44,
			runner: Boolean(guest) || draw('runs') < this.numbers.rush.share
		});
		const body: Body = {dead, rest: 0, x, z, time: 0, side: draw('side') < 0.5 ? -1 : 1, detour: 0, stuck: 0};

		this.bodies.set(id, body);
		this.byDead.set(dead, body);
	}

	/** Where it goes while nothing draws it, and round what is in its way */
	private guide(body: Body, now: StreetNow, isHomeNear: boolean): void {
		const {dead} = body;
		body.rest -= now.seconds;

		if (this.isNight) {

			if (body.rest <= 0 || dead.haunt?.isStill) {
				body.rest = between(RoamFor);
				dead.haunt = this.getRoam(now, isHomeNear);
			}
		} else if (body.rest <= 0 || !dead.haunt?.isStill) {
			this.findShade(body, now);
		}

		this.detour(body, now);
	}

	/** About where the player is: before the house for one who is in there */
	private getRoam({x, z, scale}: StreetNow, isHomeNear: boolean): Dead['haunt'] {
		const {doorstep, frame: {fx, fz}} = this.home.scene;
		const isAtHome = isHomeNear && this.home.isInside(x, z);
		const [cx, cz] = isAtHome ? [doorstep.x + fx * 9 * scale, doorstep.z + fz * 9 * scale] : [x, z];
		const spot = (): {x: number; z: number} => ({
			x: cx + (Math.random() - 0.5) * 2 * RoamWide * scale, z: cz + (Math.random() - 0.5) * 2 * RoamWide * scale
		});
		let found = spot();

		for (let i = 0; i < Tries && !this.isOpen(found); i++) {
			found = spot();
		}

		return found;
	}

	/** By day it stands in an arcade or in the shade of a house. A few places are looked at in each frame, the nearest first */
	private findShade(body: Body, {scale}: StreetNow): void {
		const {dead} = body;
		const at = dead.haunt?.isStill ? dead.haunt : dead;

		if (this.place.isShaded(at.x, at.z) && this.isFarFromHome(at, scale)) {
			dead.haunt = {x: at.x, z: at.z, isStill: true};
			body.rest = ShadeAgain;
			return;
		}

		for (let i = 0; i < 3; i++) {
			const angle = Math.random() * Math.PI * 2;
			const reach = (1.5 + Math.random() * Math.min(ShadeReach, 6 + body.stuck + -body.rest * 4)) * scale;
			const spot = {x: dead.x + Math.cos(angle) * reach, z: dead.z + Math.sin(angle) * reach};

			if (this.isOpen(spot) && this.isFarFromHome(spot, scale) && this.place.isShaded(spot.x, spot.z)) {
				dead.haunt = {...spot, isStill: true};
				body.rest = ShadeAgain;
				return;
			}
		}

		if (body.rest < -NoShadeAfter && !dead.haunt?.isStill) {
			const {middle} = this.home;
			const away = Math.atan2(at.z - middle.z, at.x - middle.x) + (Math.random() - 0.5);
			const reach = Math.max(OpenFromHome * scale, Math.hypot(at.x - middle.x, at.z - middle.z));
			const spot = {x: middle.x + Math.cos(away) * reach, z: middle.z + Math.sin(away) * reach};

			if (this.isOpen(spot)) {
				dead.haunt = {...spot, isStill: true};
				body.rest = ShadeAgain * 3;
			}
		}
	}

	private isFarFromHome({x, z}: {x: number; z: number}, scale: number): boolean {
		return Math.hypot(x - this.home.middle.x, z - this.home.middle.z) > ShadeFromHome * scale;
	}

	/** One that walks and gets nowhere goes along what is in its way, the longer the more often it has had to */
	private detour(body: Body, {seconds, scale}: StreetNow): void {
		const {dead} = body;
		body.detour = Math.max(0, body.detour - seconds);
		body.time += seconds;

		if (body.time < StuckAfter) {
			return;
		}

		const moved = Math.hypot(dead.x - body.x, dead.z - body.z) / scale;
		const wanted = this.manner.walk * dead.pace * body.time;
		Object.assign(body, {x: dead.x, z: dead.z, time: 0});

		if (!dead.walking || this.home.scene.isAtFront(dead.x, dead.z) || dead.stagger > 0) {
			return;
		}

		if (moved < wanted * 0.35) {
			body.stuck++;
			body.detour = 1.5 + Math.min(6, body.stuck);
			body.side = body.stuck % 3 === 0 ? -body.side : body.side;
		} else if (moved > wanted * 0.7) {
			body.stuck = Math.max(0, body.stuck - 1);
		}
	}

	/** For `DeadWorld.lead` */
	public readonly lead = (dead: Dead, to: {x: number; z: number}): {x: number; z: number} => {
		const body = this.byDead.get(dead);
		const way = this.getWayHome(dead, to, body?.stuck > 0);

		// that one leads past everything by itself
		if (way) {
			return way;
		}

		const next = this.home.scene.leadDead(dead, to, this.now.seconds) ?? to;

		if (!body?.detour) {
			return next;
		}

		const angle = Math.atan2(next.z - dead.z, next.x - dead.x) + body.side * DetourTurn;

		return {x: dead.x + Math.cos(angle) * 5 * this.now.scale, z: dead.z + Math.sin(angle) * 5 * this.now.scale};
	};

	public get manner(): DeadManner {
		return getManner(this.numbers, this.isNight);
	}

	/** Metres the player is heard, before `hearing`. Through the shut house less gets out */
	public getNoise({x, z, speed, isCrouching}: StreetNow): number {
		const noise = getStepNoise(this.numbers.noise, speed ?? 0, isCrouching);

		return this.home.isInside(x, z) && this.home.isFrontShut ? noise * this.numbers.noise.walls : noise;
	}

	/** What draws those who notice nobody: the engine, steps upstairs, one who throws itself against the inner door, and the lamp */
	private getLures(now: StreetNow, isHomeNear: boolean): Lure[] {
		const {noise} = this.numbers;
		const {hearing} = this.manner;
		const {middle} = this.home;
		const lures: Lure[] = [];

		if (now.car) {
			lures.push({x: now.car.x, z: now.car.z, reach: noise.car * hearing * (Math.abs(now.car.speed) > 0.5 ? 1 : 0.5), kind: 'call'});
		}

		// the light in the hand, unless the house is shut around it
		if (this.isNight && !this.hasPower && !now.car && now.speed !== null && !(this.home.isInside(now.x, now.z) && this.home.isFrontShut)) {
			lures.push({x: now.x, z: now.z, reach: this.scenario.outbreak.town.torchReach, kind: 'call'});
		}

		if (!isHomeNear) {
			return lures;
		}

		if (now.isUpstairs && now.speed > 0.5 && this.home.isInside(now.x, now.z)) {
			lures.push({...middle, reach: this.getNoise(now) * hearing, kind: 'call'});
		}

		if (this.home.knocks.guests.some(({state, isShut}) => state === 'turned' && isShut)) {
			lures.push({...middle, reach: noise.bang * noise.walls * hearing, kind: 'call'});
		}

		if (this.isLampSeen) {
			lures.push({...middle, reach: Tuning.game.lightReach, kind: 'call'});
		}

		// those at the door bring the others near, who have nothing of their own to look for there
		if (this.atDoor > 0) {
			lures.push({...this.home.scene.doorstep, reach: noise.bang * hearing, from: 3, kind: 'echo'});
		}

		return lures;
	}

	private hitDoor(now: StreetNow, story: Story): void {
		const {scene, isFrontShut} = this.home;
		const {door} = this.kept;
		let count = 0;

		if (isFrontShut && door > 0) {
			for (const {dead} of this.bodies.values()) {
				const {goal} = dead;

				if (!goal || goal.lure === 'echo' || !this.home.isInside(goal.x, goal.z) || !scene.isAtFront(dead.x, dead.z) || dead.stagger > 0) {
					continue;
				}

				count++;

				if (dead.wait <= 0) {
					// as with the one behind the inner door: the arms go up with it
					dead.wait = between(BlowEvery);

					if (count <= this.numbers.door.atOnce) {
						scene.hitFront(0.8);
					}
				}
			}
		}

		this.atDoor = count;
		scene.isBraced = count > 0;

		if (count > 0 && wearDoor(this.numbers, this.kept, count, scene.helpers, now.seconds)) {
			scene.breakFront();
			scene.isBraced = false;
			this.atDoor = 0;
			this.place.report(this.words.door.broken);
			this.home.tellFled(fleeHome(this.home.knocks, getDay(story)));
			this.place.save();
		}
	}

	/** The switch beside the door; while the lamp burns in the dark it can be put out from anywhere downstairs. Null: too far */
	public getSwitchAt(x: number, z: number): CardButton | null {
		const {scene: {door}} = this.home;
		const isAt = Math.hypot(door.x - x, door.z - z) < SwitchReach * this.now.scale;

		return this.hasPower && this.home.isInside(x, z) && (isAt || this.isLampSeen) ? this.getSwitch() : null;
	}

	private getSwitch(): CardButton {
		const {off, on} = this.words.lamp;
		const {isLampOn} = this.kept;
		const [title, note] = isLampOn ? off : on;

		return {key: 'L', title, note, run: (): void => {
			this.kept.isLampOn = !isLampOn;
			this.place.save();
		}};
	}

	/** While they are at the door: how long it still holds, for whoever is in there */
	public describeAttack(x: number, z: number): CardView | null {
		if (!this.isBanging || !this.home.isInside(x, z)) {
			return null;
		}

		const {title, holds, weak, helped, quiet} = this.words.door;
		const {door, isLampOn} = this.kept;
		const {helpers} = this.home.scene;

		return {
			title, aside: door > 0.4 ? holds : weak, meter: door,
			note: [...(helpers ? [fillAll(helped, {n: helpers})] : []), isLampOn ? this.words.lamp.seen : quiet].join(''),
			buttons: isLampOn ? [this.getSwitch()] : []
		};
	}

	/** At the switch beside the door, and anywhere downstairs when it burns in the dark; or a door that wants mending */
	public describeHouse(x: number, z: number, isDownstairs: boolean): CardView | null {
		const {scene} = this.home;
		const {scale} = this.now;
		const at = Math.hypot(scene.door.x - x, scene.door.z - z) / scale;
		const {broken, loose, mend, later} = this.words.door;
		const {door, isLampOn} = this.kept;

		if (this.isAnyNear({x, z}, HandsFull) && !this.home.isFrontShut) {
			return null;
		}

		if (door < 1 && at < MendReach && isDownstairs) {
			const canMend = !this.isNight && !this.isAnyNear({x, z}, MendAlone);

			return {title: door > 0 ? loose : this.words.door.gone, aside: '', meter: door, note: canMend ? '' : door > 0 ? later : `${broken}${later}`, buttons: [
				{key: 'B', title: mend[0], note: mend[1], run: canMend ? (): void => {
					if (door <= 0) {
						scene.shutFront();
					}

					this.kept.door = 1;
					this.place.save();
				} : null},
				...(isLampOn ? [this.getSwitch()] : [])
			]};
		}

		if (!this.hasPower && isDownstairs && at < SwitchReach && this.home.isInside(x, z)) {
			const [title, note] = this.noPower;

			return {title, aside: '', note, buttons: []};
		}

		const lamp = isDownstairs && this.getSwitchAt(x, z);

		return lamp ? {title: isLampOn ? this.words.lamp.isOn : this.words.lamp.isOff, aside: '', note: this.isLampSeen ? this.words.lamp.seen : '', buttons: [lamp]} : null;
	}
}
