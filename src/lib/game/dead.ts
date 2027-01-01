// The dead (#4): one slow one is not much, a group of them is. They find people by sight and by sound.
// Pure numbers: no drawing. Positions are map units, `scale` is map units per metre. Every number is 估.
import {Tuning} from "./tuning";

export interface Dead {
	x: number;
	z: number;
	/** atan2(dx, dz), as the instance shader wants it */
	heading: number;
	look: number;
	/** Fraction of the walking motion */
	phase: number;
	/** How fast this one shambles, compared with the rest (#406: a herd must not move as one) */
	pace: number;
	/** How tall this one is, compared with its look */
	tall: number;
	/** Which clothes tint it wears, see Cast */
	tint: number;
	/** Radians off the straight line to its goal, so a herd fans out instead of forming a row */
	drift: number;
	walking: boolean;
	/** Runs at the player once it has noticed them (#614) */
	runner?: boolean;
	/** Blows taken */
	hits: number;
	/** Where it is going, and for how many more seconds it keeps at it */
	goal: {x: number; z: number; left: number; run?: boolean; flank?: boolean; lure?: 'call' | 'echo'} | null;
	/** Where it keeps to while nothing draws it (#1148); `isStill`: it stands there, else it wanders about */
	haunt?: {x: number; z: number; isStill?: boolean};
	/** Seconds left of this rush, and of the rest after one: only with `DeadWorld.manner` */
	rush?: number;
	tired?: number;
	/** Seconds until it can bite again */
	wait: number;
	/** Seconds it still reels from a blow: it does not walk (#532) */
	stagger: number;
	/** Seconds until its lunge lands, and whether it has hold of the player (#543) */
	lunge?: number;
	holding?: boolean;
	/** Seconds it still stumbles after lunging at nothing (#713) */
	stumble?: number;
}

export interface Prey {
	x: number;
	z: number;
	/** How far off the steps or blows are heard, metres */
	noise: number;
	/** Behind walls: not to be seen, only heard */
	hidden?: boolean;
	/** The player: lunged at and taken hold of, not bitten outright (#543) */
	grabbable?: boolean;
}

/** How they are at this hour, in a game whose days and nights are not alike (#1148). Metres a second, metres, seconds */
export interface DeadManner {
	walk: number;
	/** 0: none of them runs */
	run: number;
	/** They run for so long, and then walk for so long before they can again */
	runSeconds: number;
	restSeconds: number;
	sight: number;
	/** Times how far a noise carries */
	hearing: number;
}

/** A noise or a light that draws those who notice nobody: to the place it comes from */
export interface Lure {
	x: number;
	z: number;
	/** Metres; of a noise as they hear it */
	reach: number;
	/** Those this near are not drawn by it, metres */
	from?: number;
	/** `echo`: only others of the dead at work there: one comes along, and has no reason of its own */
	kind: 'call' | 'echo';
}

export interface DeadWorld {
	scale: number;
	prey: Prey[];
	/** A lit window at night, or null */
	light: {x: number; z: number} | null;
	night: boolean;
	/** The first moments in the street: nobody runs yet (#614) */
	isEarly?: boolean;
	/** Without it they are at every hour as tuning.game says */
	manner?: DeadManner;
	lures?: Lure[];
	/** The next place on the way to where that one wants to go: round a house, or along a wall it got stuck at */
	lead?(dead: Dead, to: {x: number; z: number}): {x: number; z: number};
	allows(x: number, z: number): boolean;
	/** Filled in by the step: who has just started a lunge, and whose lunge has reached */
	lunged?: Dead[];
	grabbed?: Dead[];
}

/** Half of what they see, radians */
export const SightHalfAngle = 1.2;
export const BiteReach = 0.9;
const Interest = 6;
export const BitePause = 3;
const Stride = 1;
/** A running step covers more ground, or the legs would blur */
const RunStride = 3;
/** 估：跑的時候各隻快慢只差走路的一半，最快的才不會快到來不及開槍 */
const RunSpread = 0.5;

/** How many clothes tints the dead are handed out in (#406) */
export const DeadTints = 8;

/** And one more, green all over: where the living run beside them, the dead are told apart from afar (#728) */
export const SickTint = DeadTints;
/** What that multiplies the colours by, linear */
export const SickColor: [number, number, number] = [0.42, 0.68, 0.34];

export interface DeadVariety {
	phase?: number;
	pace?: number;
	tall?: number;
	tint?: number;
	drift?: number;
	runner?: boolean;
}

export const createDead = (x: number, z: number, look: number, heading: number = 0, variety: DeadVariety = {}): Dead => ({
	x, z, look, heading, phase: variety.phase ?? 0, pace: variety.pace ?? 1, tall: variety.tall ?? 1,
	tint: variety.tint ?? 0, drift: variety.drift ?? 0, runner: variety.runner ?? false, walking: true, hits: 0, goal: null, wait: 0, stagger: 0
});

/** Whether this one notices the prey */
export function notices(dead: Dead, prey: Prey, world: DeadWorld): boolean {
	const dx = prey.x - dead.x;
	const dz = prey.z - dead.z;
	const distance = Math.hypot(dx, dz) / world.scale;

	if (distance <= prey.noise * (world.manner?.hearing ?? 1)) {
		return true;
	}

	if (prey.hidden) {
		return false;
	}

	const off = Math.atan2(Math.sin(Math.atan2(dx, dz) - dead.heading), Math.cos(Math.atan2(dx, dz) - dead.heading));

	return distance <= (world.manner?.sight ?? (world.night ? Tuning.game.sightNight : Tuning.game.sightDay)) && Math.abs(off) <= SightHalfAngle;
}

/** The nearest of the lures that this one notices, or null */
function findLure(dead: Dead, {lures = [], scale}: DeadWorld): Lure | null {
	let found: Lure = null;
	let least = Infinity;

	for (const lure of lures) {
		const distance = Math.hypot(lure.x - dead.x, lure.z - dead.z) / scale;

		// what calls by itself comes before what only others make of it
		if (distance <= lure.reach && distance >= (lure.from ?? 0) && distance + (lure.kind === 'echo' ? 1e6 : 0) < least) {
			found = lure;
			least = distance + (lure.kind === 'echo' ? 1e6 : 0);
		}
	}

	return found;
}

/** Whether this one is running now. Where days and nights differ it can for a while only, and has to rest then */
function isRushing(dead: Dead, {manner, isEarly}: DeadWorld, seconds: number): boolean {
	const wants = dead.runner && dead.goal?.run && !isEarly;

	if (!manner) {
		return wants;
	}

	dead.tired = Math.max(0, (dead.tired ?? 0) - seconds);

	if (!wants || manner.run <= 0 || dead.tired > 0) {
		dead.rush = undefined;

		return false;
	}

	dead.rush = (dead.rush ?? manner.runSeconds) - seconds;

	if (dead.rush <= 0) {
		dead.rush = undefined;
		dead.tired = manner.restSeconds;
	}

	return true;
}

/** Nearer than this to where it keeps to it stands still, or wanders, metres */
const StillWithin = 0.5;
const WanderWithin = 5;

function getHaunt({haunt, x, z}: Dead, scale: number): Dead['haunt'] | null {
	return haunt && Math.hypot(haunt.x - x, haunt.z - z) > (haunt.isStill ? StillWithin : WanderWithin) * scale ? haunt : null;
}

/**
 * One step of all of them
 * @returns which of the prey were bitten, by their place in `world.prey`
 */
export function updateDead(herd: Dead[], world: DeadWorld, seconds: number, random: () => number = Math.random): number[] {
	const {scale} = world;
	const bitten: Set<number> = new Set();
	const calls: Dead[] = [];

	for (const dead of herd) {
		let best: Prey = null;
		let bestDistance = Infinity;

		for (const prey of world.prey) {
			const distance = Math.hypot(prey.x - dead.x, prey.z - dead.z);

			if (distance < bestDistance && notices(dead, prey, world)) {
				best = prey;
				bestDistance = distance;
			}
		}

		if (best) {
			// what was heard from far off is walked to all the way
			dead.goal = {x: best.x, z: best.z, left: Math.max(Interest, bestDistance / scale / (world.manner?.walk ?? Tuning.game.shambleSpeed))};

			if (best.grabbable) {
				dead.goal.run = true;
			}
			calls.push(dead);
		} else if (!dead.goal && world.light && world.night &&
			Math.hypot(world.light.x - dead.x, world.light.z - dead.z) <= Tuning.game.lightReach * scale) {
			dead.goal = {...world.light, left: Interest};
		} else if (world.lures && (!dead.goal || dead.goal.lure)) {
			const lure = findLure(dead, world);
			dead.goal = lure ? {x: lure.x, z: lure.z, left: Interest, lure: lure.kind} : dead.goal;
		}
	}

	for (const dead of herd) {
		dead.wait = Math.max(0, dead.wait - seconds);

		if (dead.holding) {
			// it stays at it: the bite is played over and over
			dead.wait = dead.wait || 1;
			dead.walking = false;
			continue;
		}

		// those that heard the others go along
		if (!dead.goal) {
			const call = calls.find(c => Math.hypot(c.x - dead.x, c.z - dead.z) <= Tuning.game.callReach * scale);
			dead.goal = call ? {...call.goal} : null;
		}

		if (dead.stumble > 0) {
			dead.stumble = Math.max(0, dead.stumble - seconds);
			dead.stagger = Math.max(0, dead.stagger - seconds);
			// its own weight carries it on the way it was going, then it stands
			const lurch = dead.stumble > Tuning.game.dodgeStumble - LurchSeconds ? LurchSpeed * scale * seconds : 0;
			const [lx, lz] = [dead.x + Math.sin(dead.heading) * lurch, dead.z + Math.cos(dead.heading) * lurch];

			if (world.allows(lx, lz)) {
				dead.x = lx;
				dead.z = lz;
			}

			dead.walking = false;
			continue;
		}

		const haunt = dead.goal ? null : getHaunt(dead, scale);
		const isResting = !dead.goal && !haunt && dead.haunt?.isStill;

		if (dead.goal || haunt) {
			const to = dead.goal ?? haunt;
			const next = world.lead?.(dead, to) ?? to;

			// whoever has to go through a door does not fan out
			dead.heading = Math.atan2(next.x - dead.x, next.z - dead.z) + (next === to ? dead.drift : 0);

			if (dead.goal) {
				dead.goal.left -= seconds;
			}
		} else if (!isResting) {
			dead.heading += (random() - 0.5) * seconds;
		}

		const near = isResting || dead.goal && Math.hypot(dead.goal.x - dead.x, dead.goal.z - dead.z) < BiteReach * 0.92 * scale;
		dead.stagger = Math.max(0, dead.stagger - seconds);
		const running = isRushing(dead, world, seconds);
		const speed = running ? (world.manner?.run ?? Tuning.game.runSpeed) * (1 + (dead.pace - 1) * RunSpread) :
			(world.manner?.walk ?? Tuning.game.shambleSpeed) * dead.pace;
		const step = near || dead.stagger > 0 || dead.lunge > 0 ? 0 : speed * (dead.goal || haunt ? 1 : 0.4) * scale * seconds;
		const x = dead.x + Math.sin(dead.heading) * step;
		const z = dead.z + Math.cos(dead.heading) * step;

		dead.walking = step > 0;

		if (world.allows(x, z)) {
			dead.x = x;
			dead.z = z;
		} else {
			dead.heading += Math.PI;
		}

		dead.phase = (dead.phase + seconds * (dead.walking ? speed / (running ? RunStride : Stride) : 0.2)) % 1;

		if (dead.goal && dead.goal.left <= 0) {
			dead.goal = null;
		}

		if (dead.lunge > 0) {
			dead.lunge = dead.stagger > 0 ? 0 : Math.max(0, dead.lunge - seconds);

			if (dead.lunge === 0 && dead.stagger === 0) {
				const reached = world.prey.some(prey => prey.grabbable &&
					Math.hypot(prey.x - dead.x, prey.z - dead.z) <= (prey.hidden ? BiteReach / 2 : BiteReach) * scale);

				if (reached) {
					world.grabbed?.push(dead);
				} else {
					dead.wait = 1;
				}
			}
		} else if (dead.wait === 0) {
			// no biting through walls: one indoors is only reached by one that is just as close
			const at = world.prey.findIndex(prey => (
				Math.hypot(prey.x - dead.x, prey.z - dead.z) <= (prey.hidden ? BiteReach / 2 : BiteReach) * scale
			));

			if (at !== -1 && world.prey[at].grabbable) {
				if (dead.stagger === 0) {
					dead.lunge = Tuning.game.lungeSeconds;
					// the bite's snarl and motion are the warning
					dead.wait = BitePause;
					world.lunged?.push(dead);
				}
			} else if (at !== -1) {
				bitten.add(at);
				dead.wait = BitePause;
			}
		}
	}

	return Array.from(bitten);
}

/** 估：打幾下才倒。槍打身體的下數在 tuning.game（#550） */
export const BlowsToFell = {
	hand: 6, billhook: 3, knife: 3, tool: 2, bat: 2,
	get pistol(): number {
		return Tuning.game.pistolBody;
	},
	get rifle(): number {
		return Tuning.game.rifleBody;
	},
	get worn_pistol(): number {
		return Tuning.game.pistolBody;
	},
	get worn_carbine(): number {
		return Tuning.game.rifleBody;
	},
	get smg(): number {
		return Tuning.game.smgBody;
	},
	get mg3(): number {
		return Tuning.game.mg3Body;
	}
};
export type Weapon = keyof typeof BlowsToFell;

/** 估：頭從腳底算起多高到多高、左右半寬，公尺 */
const HeadBottom = 1.45;
const HeadTop = 1.85;
const HeadHalf = 0.18;
const HeadSlack = 0.01;

/**
 * Whether the middle of the picture lies on that one's head (#550)
 * @param eye map units, `y` up. `yaw` 0 looks towards +x, a quarter turn towards +z; `pitch` positive looks down
 * @param feet height of the ground that one stands on
 */
export function aimsAtHead(
	eye: {x: number; y: number; z: number}, yaw: number, pitch: number,
	target: {x: number; z: number; tall?: number}, feet: number, scale: number
): boolean {
	const distance = Math.hypot(target.x - eye.x, target.z - eye.z);

	if (distance === 0) {
		return false;
	}

	const turn = Math.atan2(target.z - eye.z, target.x - eye.x) - yaw;
	const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
	const height = (eye.y - distance * Math.tan(pitch) - feet) / scale / (target.tall ?? 1);

	return off <= Math.atan2(HeadHalf * scale, distance) + HeadSlack && height >= HeadBottom && height <= HeadTop;
}

/** 估：身體左右半寬，公尺；瞄準線離身體多少弧度還算打中 */
const BodyHalf = 0.28;
const BodySlack = 0.012;

/** The same for the whole body, for a gun whose rounds each go their own way (#571). `slack` in radians helps a thumb */
export function aimsAtBody(
	eye: {x: number; y: number; z: number}, yaw: number, pitch: number,
	target: {x: number; z: number; tall?: number}, feet: number, scale: number, slack: number = BodySlack
): boolean {
	const distance = Math.hypot(target.x - eye.x, target.z - eye.z);

	if (distance === 0) {
		return true;
	}

	const turn = Math.atan2(target.z - eye.z, target.x - eye.x) - yaw;
	const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
	const height = (eye.y - distance * Math.tan(pitch) - feet) / scale / (target.tall ?? 1);
	const above = slack * distance / scale;

	return off <= Math.atan2(BodyHalf * scale, distance) + slack && height >= -above && height <= HeadTop + above;
}

export const StrikeReach = 1.6;
export const StrikePause = 0.8;
export const Stagger = 0.6;
/** 估：兩隻之間、殭屍和人之間最少隔多遠，公尺 */
export const DeadApart = 0.6;
export const PlayerApart = 0.75;

/** Bodies are solid (#532): the dead make way for each other, and for whoever walks into them */
export function separate(herd: Dead[], me: {x: number; z: number} | null, scale: number, between: number = DeadApart): void {
	const apart = (one: Dead, x: number, z: number, least: number, share: number, other?: Dead): void => {
		const dx = one.x - x;
		const dz = one.z - z;
		const distance = Math.hypot(dx, dz);
		const short = least * scale - distance;

		if (short <= 0) {
			return;
		}

		// exactly on top of each other: any way will do
		const [ux, uz] = distance > 0 ? [dx / distance, dz / distance] : [1, 0];
		one.x += ux * short * share;
		one.z += uz * short * share;

		if (other) {
			other.x -= ux * short * share;
			other.z -= uz * short * share;
		}
	};

	for (let i = 0; i < herd.length; i++) {
		for (let j = i + 1; j < herd.length; j++) {
			apart(herd[i], herd[j].x, herd[j].z, between, 0.5, herd[j]);
		}

		if (me) {
			apart(herd[i], me.x, me.z, PlayerApart, 1);
		}
	}
}

/** 估：撲空往前衝多快、多久；正跑過來的多近算正要撲，公尺 */
const LurchSpeed = 3.5;
const LurchSeconds = 0.3;
const AboutToLunge = 2.5;

/** The player steps aside from `me` (#713): those lunging or about to run into them miss, and stumble on. How many */
export function dodgeLunges(herd: Dead[], me: {x: number; z: number}, scale: number): number {
	let missed = 0;

	for (const dead of herd) {
		const isCharging = dead.runner && dead.goal?.run && dead.walking &&
			Math.hypot(dead.x - me.x, dead.z - me.z) <= AboutToLunge * scale;

		if (dead.holding || dead.stumble > 0 || !(dead.lunge > 0 || isCharging)) {
			continue;
		}

		dead.heading = Math.atan2(me.x - dead.x, me.z - dead.z);
		dead.lunge = 0;
		dead.walking = false;
		dead.stumble = dead.stagger = dead.wait = Tuning.game.dodgeStumble;
		missed++;
	}

	return missed;
}

/** The nearest one within reach of an arm, or null */
export function findTarget(herd: Dead[], x: number, z: number, scale: number): Dead | null {
	let best: Dead = null;
	let bestDistance = StrikeReach * scale;

	for (const dead of herd) {
		const distance = Math.hypot(dead.x - x, dead.z - z);

		if (distance <= bestDistance) {
			best = dead;
			bestDistance = distance;
		}
	}

	return best;
}

/** How far a blow drives one back, metres. 估 */
const BlowPush = 0.6;

/** One blow, which also drives it back. True when it is down, and gone from the herd. A shot in the head fells at once */
export function strikeDead(
	herd: Dead[], target: Dead, weapon: Weapon, x: number, z: number, scale: number, isHeadShot: boolean = false
): boolean {
	const away = Math.atan2(target.x - x, target.z - z);

	// eleven a second: each one only a step back, but it gets no nearer (#712)
	const isBurst = weapon === 'smg' || weapon === 'mg3';
	const push = isBurst ? Tuning.game.hitPush : BlowPush;

	target.x += Math.sin(away) * push * scale;
	target.z += Math.cos(away) * push * scale;
	target.wait = StrikePause * 2;
	target.stagger = Math.max(target.stagger, isBurst ? Tuning.game.hitStop : Stagger);
	target.hits++;

	if (!isHeadShot && target.hits < BlowsToFell[weapon]) {
		return false;
	}

	herd.splice(herd.indexOf(target), 1);

	return true;
}
