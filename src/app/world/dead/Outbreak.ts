/**
 * What the dead do around the player on the map (#4): where they come from, whom they bite, and who turns later.
 * No drawing here; the rules of one of them are in `lib/game/dead`.
 */
import {createDead, Dead, DeadTints, DeadVariety, DeadWorld, Prey, separate, strikeDead, updateDead, Weapon} from "../../../lib/game/dead";
import Crowd, {Walker} from "../people/Crowd";
import {Tuning} from "../../../lib/game/tuning";

/** 估：一群幾隻 */
const GroupSize = 4;
const SpawnNear = 25;
const SpawnFar = 45;
/** 估（#571）：多少從背後來、背後那些從多近來；眼睛看得到的地方多近不能憑空冒出來 */
const BehindShare = 0.6;
const BehindNear = 14;
const BehindFar = 24;
const BehindWide = 1.3;
/** 估：開場幾隻，多久多一隻，秒；兩群之間最少隔多久 */
const FirstFew = 3;
const OneMoreEvery = 12;
const GroupPause = 3;
/** #614：上街這麼多秒之後，會跑的才開始跑 */
const RunnerAfter = 5;
/** Those from behind come this way for so long, seconds */
const StalkFor = 25;
const Lost = 70;
/** A neighbour sees one coming this far and gets away, metres */
const FleeFrom = 6;
const PreyRange = 30;
const SpawnTries = 8;
const StillNoise = 1.5;
/** A noise heard farther than this brings some from the next streets, metres */
const LoudNoise = 40;
/** 估：一槍多引來幾隻，最多幾隻；多久忘掉一隻，秒 */
const CalledByShot = 2;
const MaxCalled = 8;
const CallFades = 30;
/** Those come from farther off, metres, and keep at it this long, seconds */
const CalledNear = 42;
const CalledFar = 60;
const CalledFor = 90;
/** Those of `bring`: within a pistol's reach, not within an arm's */
const BroughtNear = 8;
const BroughtFar = 13;
/** Walls stop them this far off, metres */
const Body = 0.3;

/** `manner`, `lures` and `lead` are only there in a game whose days and nights are not alike (#1148) */
export interface Around extends Pick<DeadWorld, 'manner' | 'lures' | 'lead'> {
	x: number;
	z: number;
	scale: number;
	seconds: number;
	/** Null when the player is not on foot, or dead */
	player: {moving: boolean; indoors: boolean; noise?: number} | null;
	/** A bitten neighbour runs home and is out of it, and does not turn in the street (#1148) */
	hasRefuge?: boolean;
	night: boolean;
	light: {x: number; z: number} | null;
	/** Seconds in one day: a bitten neighbour turns after one */
	day: number;
	crowd: Crowd;
	/** Who of the crowd can be seen out in the street */
	isOut(walker: Walker): boolean;
	allows(x: number, z: number): boolean;
	/** Where the player looks, 0 is towards +x */
	yaw?: number;
	/** In plain sight of the player: nobody appears there */
	isSeen?(x: number, z: number): boolean;
	/** Out of the walls, and not into deep water. `from`: where it stood before this step */
	push(x: number, z: number, radius: number, from: {x: number; z: number}, who?: {x: number; z: number}): {x: number; z: number};
}

export default class Outbreak {
	/** How many more than usual have heard the shots */
	private called: number = 0;
	/** Seconds this street has been walked, and since the last group came */
	private time: number = 0;
	private sinceGroup: number = Infinity;
	/** Only those who were called come (?debug) */
	public isQuiet: boolean = false;
	/** Where the last shot was heard */
	private callFrom: {x: number; z: number} = null;
	public herd: Dead[] = [];
	/** Another player among the dead (#890): seen, aimed at and hit like the rest, but it goes where he goes */
	private guest: {dead: Dead; onStruck: (isHeadShot: boolean) => void} = null;
	/** Bitten neighbours, and the seconds they still have */
	public readonly sick: Map<string, number> = new Map();
	/** Neighbours who are dead or walking dead: they do not come out of their homes again */
	public readonly gone: Set<string> = new Set();
	/** Bitten and on the run, with `Around.hasRefuge` */
	public readonly fled: Set<string> = new Set();
	private struckAgo: number = Infinity;
	/** How far off the last blow is heard, metres */
	private struckNoise: number = Tuning.game.fightNoise;

	public constructor(private readonly looks: number, private readonly random: () => number = Math.random) {
	}

	/** null: he is gone */
	public setGuest(guest: Outbreak['guest']): void {
		this.sendOut();
		this.guest = guest;

		if (guest) {
			this.herd.push(guest.dead);
		}
	}

	public isGuest(dead: Dead): boolean {
		return this.guest?.dead === dead;
	}

	/** What moves the herd leaves him alone */
	private sendOut(): void {
		if (this.guest) {
			this.herd = this.herd.filter(dead => dead !== this.guest.dead);
		}
	}

	/** Fills the streets around the point, a group at a time and few at first, out of sight and more of them from behind */
	public gather(around: Around, usual: number): void {
		// without a view (tests) all of them come at once
		const isPaced = around.yaw !== undefined;
		this.sendOut();
		const size = this.isQuiet ? 0 : isPaced ? Math.min(usual, FirstFew + Math.floor(this.time / OneMoreEvery)) : usual;
		const {x, z, scale} = around;
		this.herd = this.herd.filter(dead => Math.hypot(dead.x - x, dead.z - z) <= Lost * scale);

		const total = size + Math.ceil(this.called);

		if (isPaced && this.sinceGroup < GroupPause) {
			return;
		}

		for (let tries = 0; tries < SpawnTries && this.herd.length < total; tries++) {
			const isCalled = this.herd.length >= size;
			const isBehind = !isCalled && isPaced && this.random() < BehindShare;
			const angle = isBehind ? around.yaw + Math.PI + (this.random() - 0.5) * 2 * BehindWide : this.random() * Math.PI * 2;
			const [near, far] = isCalled ? [CalledNear, CalledFar] : isBehind ? [BehindNear, BehindFar] : [SpawnNear, SpawnFar];
			const distance = (near + this.random() * (far - near)) * scale;
			const px = x + Math.cos(angle) * distance;
			const pz = z + Math.sin(angle) * distance;

			if (!around.allows(px, pz) || !isCalled && around.isSeen?.(px, pz)) {
				continue;
			}

			for (let i = 0; i < GroupSize && this.herd.length < (isCalled ? total : size); i++) {
				const [gx, gz] = [px + (this.random() - 0.5) * 5 * scale, pz + (this.random() - 0.5) * 5 * scale];

				// by the water the group stands closer
				this.add(...(around.allows(gx, gz) ? [gx, gz] : [px, pz]) as [number, number]);

				if (isCalled) {
					this.herd[this.herd.length - 1].goal = {...this.callFrom, left: CalledFor};
				} else if (isBehind) {
					this.herd[this.herd.length - 1].goal = {x, z, left: StalkFor};
				}
			}

			this.sinceGroup = 0;

			if (isPaced) {
				break;
			}
		}
	}

	/** Knocked over by a vehicle and getting up again (#546): not in the herd meanwhile */
	private readonly floored: Set<Dead> = new Set();

	/** Run into: it leaves the herd, for good or until `standUp`. A dead one counts as struck down */
	public runInto(target: Dead, isDead: boolean): void {
		const at = this.herd.indexOf(target);

		if (at === -1) {
			return;
		}

		this.herd.splice(at, 1);

		if (!isDead) {
			this.floored.add(target);
		}
	}

	/** On its feet again where it came to lie, still reeling */
	public standUp(target: Dead, x: number, z: number, heading: number): void {
		if (this.floored.delete(target)) {
			Object.assign(target, {x, z, heading, stagger: 1, lunge: 0, wait: 1});
			this.herd.push(target);
		}
	}

	/** Nobody bitten, nobody about: another day begins (?debug) */
	public reset(): void {
		this.herd = [];
		this.floored.clear();
		this.isQuiet = false;
		this.called = 0;
		this.time = 0;
		this.sinceGroup = Infinity;
		this.sick.clear();
		this.gone.clear();
		this.fled.clear();
	}

	/** So many more at once, a few steps in front of somebody who looks along `yaw` (0 is +x), and coming their way */
	public bring({x, z, scale, allows}: Pick<Around, 'x' | 'z' | 'scale' | 'allows'>, count: number, yaw: number): void {
		for (let i = 0, tries = 0; i < count; tries++) {
			// in front if there is room, else anywhere around, at last on top of whatever stands there
			const angle = yaw + (this.random() - 0.5) * (tries < 40 ? 0.9 : Math.PI * 2);
			const distance = (BroughtNear + this.random() * (BroughtFar - BroughtNear)) * scale;
			const px = x + Math.cos(angle) * distance;
			const pz = z + Math.sin(angle) * distance;

			if (allows(px, pz) || tries > 120) {
				this.add(px, pz);
				this.herd[this.herd.length - 1].goal = {x, z, left: CalledFor};
				i++;
			}
		}
	}

	/** On its feet or about to be: neither struck down nor left behind */
	public isUp(dead: Dead): boolean {
		return this.herd.includes(dead) || this.floored.has(dead);
	}

	/** Somebody the player knows turns right there (#1148): one of the herd with the same body */
	public rise(x: number, z: number, look: number, heading: number, more: DeadVariety = {}): Dead {
		this.add(x, z);
		const dead = this.herd[this.herd.length - 1];

		return Object.assign(dead, {look, heading, tall: 1}, more);
	}

	/** Looks and tints still to hand out: shuffled bags, so one group never wears the same twice (#406) */
	private lookBag: number[] = [];
	private tintBag: number[] = [];

	private draw(bag: number[], count: number): number {
		if (!bag.length) {
			bag.push(...Array.from({length: count}, (_, i) => i));

			for (let i = bag.length - 1; i > 0; i--) {
				const j = Math.floor(this.random() * (i + 1));

				[bag[i], bag[j]] = [bag[j], bag[i]];
			}
		}

		return bag.pop();
	}

	private add(x: number, z: number): void {
		this.herd.push(createDead(x, z, this.draw(this.lookBag, this.looks), this.random() * Math.PI * 2, {
			phase: this.random(),
			pace: 0.72 + this.random() * 0.56,
			tall: 0.92 + this.random() * 0.16,
			tint: this.draw(this.tintBag, DeadTints),
			drift: (this.random() - 0.5) * 0.24,
			runner: this.random() < Tuning.game.runnerShare
		}));
	}

	/** Those whose lunge at the player has just reached (#543) */
	public grabbed: Dead[] = [];

	/** One step; who takes hold of the player is left in `grabbed` */
	public update(around: Around): void {
		const {x, z, scale, seconds, crowd, player} = around;
		this.sendOut();
		this.struckAgo += seconds;
		this.time += player ? seconds : 0;
		this.sinceGroup += seconds;
		this.called = Math.max(0, this.called - seconds / CallFades);

		const near = (walker: Walker): boolean => !walker.hidden && around.isOut(walker) &&
			Math.hypot(walker.x - x, walker.z - z) < PreyRange * scale;
		const neighbours = crowd.walkers.filter(walker => walker.resident && near(walker) && !this.sick.has(walker.resident.id) &&
			!this.fled.has(walker.resident.id));
		const prey: Prey[] = neighbours.map(walker => ({x: walker.x, z: walker.z, noise: walker.walking ? Tuning.game.walkNoise / 2 : StillNoise}));

		if (player) {
			const noise = this.struckAgo < 2 ? this.struckNoise : player.noise ?? (player.moving ? Tuning.game.walkNoise : StillNoise);
			// walls hide from the eyes, not from the ears
			prey.push({x, z, noise, hidden: player.indoors, grabbable: true});
		}

		const world: DeadWorld = {
			scale, prey, light: around.light, night: around.night, allows: () => true, grabbed: [], isEarly: this.time < RunnerAfter,
			manner: around.manner, lures: around.lures, lead: around.lead
		};
		this.grabbed = world.grabbed;
		const before = new Map(this.herd.map(dead => [dead, {x: dead.x, z: dead.z}]));
		const bitten = updateDead(this.herd, world, seconds, this.random);
		for (const at of bitten) {
			// the player is never among them: taken hold of instead
			if (around.hasRefuge) {
				this.fled.add(neighbours[at].resident.id);
				neighbours[at].isHurried = true;
			} else {
				this.sick.set(neighbours[at].resident.id, around.day);
			}
		}

		// before the walls, which have the last word
		separate(this.herd, player && {x, z}, scale);

		for (const dead of this.herd) {
			Object.assign(dead, around.push(dead.x, dead.z, Body * scale, before.get(dead) ?? dead, dead));
		}

		this.flee(neighbours, scale);
		this.turn(around);

		if (this.guest) {
			this.herd.push(this.guest.dead);
		}
	}

	private flee(neighbours: Walker[], scale: number): void {
		for (const walker of neighbours) {
			const dead = this.herd.find(other => Math.hypot(other.x - walker.x, other.z - walker.z) < FleeFrom * scale);

			if (dead) {
				walker.heading = Math.atan2(walker.x - dead.x, walker.z - dead.z);
				walker.turning = undefined;
				walker.showing = undefined;
				walker.walking = true;
			}
		}
	}

	private turn({crowd, seconds, x, z, scale}: Around): void {
		for (const [id, left] of this.sick) {
			if (left > seconds) {
				this.sick.set(id, left - seconds);
				continue;
			}

			this.sick.delete(id);
			this.gone.add(id);
			const at = crowd.walkers.findIndex(walker => walker.resident?.id === id);

			if (at !== -1) {
				const walker = crowd.walkers[at];

				if (!walker.hidden) {
					this.add(walker.x, walker.z);
				}

				crowd.remove(at, x, z, scale);
			}
		}
	}

	/** A blow was swung or a shot fired, hit or miss: for a while the player is heard this far off, metres. `calls`: how many more it brings */
	public noise(reach: number, x: number, z: number, calls: number = CalledByShot): void {
		this.struckAgo = 0;
		this.struckNoise = reach;

		if (reach >= LoudNoise) {
			this.called = Math.min(MaxCalled, this.called + calls);
			this.callFrom = {x, z};
		}
	}

	/** A blow landing on one of the herd. True when it is down */
	public strike(target: Dead, weapon: Weapon, x: number, z: number, scale: number, isHeadShot: boolean = false): boolean {
		if (this.isGuest(target)) {
			target.hits++;
			this.guest.onStruck(isHeadShot);

			// it is he who knows when it is enough
			return false;
		}

		return strikeDead(this.herd, target, weapon, x, z, scale, isHeadShot);
	}
}
