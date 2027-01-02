// The living who hide in the furniture of the houses (#773, #815): under a bed, in a wardrobe, behind a shower curtain
// (`Places`). Whoever is the first of the dead walks in and turns it over. Pure numbers: no drawing, no sound card. Every number is 估
// 自己寫 hiding：partmoor 沒有躲藏和翻找的零件；規則只有這個模式用
import {turnToFit} from "./reach";
import {freeNear, Human, Infection, InfectionWorld, stand} from "./infection";
import {openness, OpenTime} from "./lids";

/**
 * The list of hiding places (#815, used by #812): furniture of the rooms that an adult fits in or under.
 * `model`: of the library. `ask`: the button. `out`: how far in front of the middle one stands after being pulled out, metres
 */
export const Places = {
	bed: {model: 'double_bed', name: '床底', ask: '掀床單', out: 1.5},
	wardrobe: {model: 'wardrobe', name: '衣櫃', ask: '開衣櫃', out: 1.0},
	table: {model: 'round_table', name: '圓桌下', ask: '掀桌巾', out: 1.1},
	buffet: {model: 'buffet_table', name: '長桌下', ask: '掀桌巾', out: 1.1},
	shower: {model: 'shower_stall', name: '淋浴間', ask: '拉浴簾', out: 1.2},
	cupboard: {model: 'kitchen_cupboard', name: '廚房下櫃', ask: '開櫥櫃', out: 0.9},
	locker: {model: 'staff_locker', name: '置物櫃', ask: '開置物櫃', out: 0.85},
	cage: {model: 'roll_cage', name: '籠車', ask: '開籠車', out: 1.0},
	cart: {model: 'laundry_cart', name: '洗衣車', ask: '翻洗衣車', out: 1.0},
	trunk: {model: 'prop_trunk', name: '大木箱', ask: '掀箱蓋', out: 0.95},
	rack: {model: 'costume_rack', name: '衣架後', ask: '撥開衣服', out: 0.9}
} as const;

export type SpotKind = keyof typeof Places;

/** A piece of furniture somebody fits in or under. Map units; `heading` as atan2(dx, dz) of its front */
export interface Spot {
	kind: SpotKind;
	x: number;
	z: number;
	floor: number;
	heading: number;
	/** The front door of its house and the way in (#812). Without one nobody runs there */
	door?: {x: number; z: number; inX: number; inZ: number};
	/** Its house, for the hunter's ears (#864) */
	home?: Home;
}

/** The outline of a house: walls as its tile has them, `x` and `z` where the tile lies; `floor` to `top` in height */
export interface Home {
	walls: {ax: number; az: number; bx: number; bz: number}[];
	x: number;
	z: number;
	floor: number;
	top: number;
	/** The windows of its ground floor one can get out by (#812) */
	exits?: Exit[];
	/** The stairs from its ground floor up (#812) */
	stairs?: Stairs;
}

/** A flight as one runs it: where one stands before and behind it, and the floor it leads to */
export interface Stairs {
	foot: {x: number; z: number};
	head: {x: number; z: number};
	floor: number;
}

/** A window: where one stands before it, where one lands outside, and how high the sill is */
export interface Exit {
	inside: {x: number; z: number};
	outside: {x: number; z: number};
	sill: number;
	/** No window but the stairs (#812): the floor at `outside` */
	up?: number;
}

/** Getting out by a window when somebody of the house is found (#812). Seconds */
export const Bolt = {
	/** Frozen for a moment before running */
	wait: 0.4,
	/** Over the sill */
	vault: 0.6,
	/** Up the stairs */
	climb: 2
};

export interface Bolter {
	human: Human;
	spot: Spot;
	exit: Exit;
	/** Seconds still frozen */
	wait: number;
	/** Seconds over the sill */
	over: number;
	stuck: number;
}

/** Running indoors (#812). Metres and seconds */
export const Run = {
	/** A door this near is one to run for */
	reach: 22,
	/** and not one the player stands this near to */
	clear: 4,
	/** So many crowd into one house */
	nest: 4,
	/** Someone already in there counts as this much nearer */
	company: 8,
	outside: 0.9,
	inside: 1.2,
	arrive: 0.8,
	speed: 2.6,
	/** Stuck indoors for so long: down where one is meant to be */
	giveUp: 1.5
};

export interface Runner {
	human: Human;
	spot: Spot;
	/** Seconds indoors, and those without getting nearer */
	time: number;
	stuck: number;
	/** Through the doorway */
	isIn: boolean;
}

/** Which models of the library one hides in or under */
export const SpotModels: Record<string, SpotKind> = Object.fromEntries(
	(Object.keys(Places) as SpotKind[]).map(kind => [Places[kind].model, kind])
);

/** Metres and seconds */
export const Hide = {
	/** Of the pieces in the open houses round about one in so many has somebody, never fewer than `fewest` or more than `most` */
	share: 3,
	fewest: 3,
	most: 10,
	/** Nobody slips into hiding this near the player, nor in sight nearer than `unseen` */
	near: 9,
	unseen: 25,
	/** One searches from this near the middle of the piece */
	reach: 1.9,
	/** Out of the hiding place, then frozen with the arms up, then backing away */
	drag: 0.7,
	shock: 1.1,
	crawl: 1.6,
	crawlSpeed: 0.7,
	/** The clues: how near they are heard or seen, and how long between two */
	hear: 7,
	breathEvery: 3.5,
	shakeEvery: 6,
	shake: 0.6
};

export type Phase = 'hidden' | 'dragged' | 'shock' | 'crawl';

export interface Hider {
	human: Human;
	spot: Spot;
	phase: Phase;
	/** Seconds in this phase */
	time: number;
	/** Seconds until the next breath and the next shake of the furniture; `shaking`: seconds of this one left */
	breath: number;
	shake: number;
	shaking: number;
	/** Where to one is dragged */
	to?: {x: number; z: number};
}

export interface Hiding {
	hiders: Hider[];
	/** Places turned over already: nobody gets back in */
	searched: Set<string>;
	/** Those being opened or standing open, by place */
	opening: Map<string, Opening>;
	wait: number;
	/** On the way to a piece of furniture (#812) */
	runners: Runner[];
	/** On the way out by a window */
	bolting: Bolter[];
	/** The house somebody got out of, by who: they do not run back in */
	left: WeakMap<Human, string>;
}

export interface Opening {
	/** Seconds since it was started */
	time: number;
	/** The side of a bed: -1 or 1, by the sign of x of the model */
	side: number;
	isKnown: boolean;
}

export type HidingEvent = {kind: 'breath' | 'shake' | 'out' | 'fled'; hider: Hider} |
	/** It is open: who was in there, or null */
	{kind: 'opened'; hider: Hider | null};

export const createHiding = (): Hiding => ({hiders: [], searched: new Set(), opening: new Map(), wait: 0, runners: [], bolting: [], left: new WeakMap()});

export const spotKey = ({x, z}: {x: number; z: number}): string => `${Math.round(x)}:${Math.round(z)}`;

const distance = (a: {x: number; z: number}, b: {x: number; z: number}): number => Math.hypot(a.x - b.x, a.z - b.z);

/** How many hide at once with this many pieces about */
export const mostHidden = (pieces: number): number => Math.max(Hide.fewest, Math.min(Hide.most, Math.ceil(pieces / Hide.share)));

const homeKey = ({door}: Spot): string => door ? spotKey(door) : '';

/** How many are in this house or on the way to it */
const company = (hiding: Hiding, home: string): number => (
	home ? [...hiding.hiders, ...hiding.runners].filter(({spot}) => homeKey(spot) === home).length : 0
);

const taken = (hiding: Hiding): Set<string> => new Set([...hiding.hiders, ...hiding.runners, ...hiding.bolting].map(({spot}) => spotKey(spot)));

/** In front of the door, or just inside it */
export const atDoor = ({door}: Spot, metres: number, scale: number): {x: number; z: number} => (
	{x: door.x + door.inX * metres * scale, z: door.z + door.inZ * metres * scale}
);

/** Those on the run make for a house (#812), the same one where they can */
export function runHome(hiding: Hiding, game: Infection, spots: Spot[], me: {x: number; z: number}, world: InfectionWorld): void {
	const {scale} = world;
	game.homes = spots.some(spot => spot.door);

	for (let i = hiding.runners.length - 1; i >= 0; i--) {
		const {human} = hiding.runners[i];

		// bitten, gone, or the way was shut off
		if (!game.humans.includes(human) || !human.held && !human.refuge) {
			human.refuge = null;
			hiding.runners.splice(i, 1);
		}
	}

	for (const human of game.humans) {
		// the one of the first bite stays out in the open (#860)
		if (human.easy || human.held || human.down || human.refuge || human.mood !== 'flee') {
			continue;
		}

		const used = taken(hiding);
		let best: Spot = null;
		let least = Infinity;

		for (const spot of spots) {
			if (!spot.door || used.has(spotKey(spot)) || hiding.searched.has(spotKey(spot)) || hiding.left.get(human) === homeKey(spot)) {
				continue;
			}

			const door = atDoor(spot, -Run.outside, scale);
			const far = distance(human, door);

			if (far > Run.reach * scale || distance(door, me) <= Run.clear * scale || far > distance(me, door) * 1.5) {
				continue;
			}

			const others = company(hiding, homeKey(spot));
			const score = far - Math.min(others, Run.nest) * Run.company * scale;

			// asked last: it is the dear part
			if (others < Run.nest && score < least && world.canSee(human, door)) {
				[best, least] = [spot, score];
			}
		}

		if (best) {
			human.refuge = atDoor(best, -Run.outside, scale);
			human.goal = null;
			hiding.runners.push({human, spot: best, time: 0, stuck: 0, isIn: false});
		}
	}
}

/** Down into the piece of furniture */
function settleIn(hiding: Hiding, {human, spot}: Runner, random: () => number): void {
	Object.assign(human, {
		x: spot.x, z: spot.z, held: 'hidden', refuge: null, walking: false, mood: 'hide', goal: null, heading: spot.heading
	});
	hiding.hiders.push({
		human, spot, phase: 'hidden', time: 0, breath: random() * Hide.breathEvery, shake: random() * Hide.shakeEvery, shaking: 0
	});
}

/** From the street in at the door and across the room. The doors that were gone in at */
export function stepRunners(
	hiding: Hiding, me: {x: number; z: number}, world: InfectionWorld, seconds: number, random: () => number = Math.random
): Spot[] {
	const {scale} = world;
	const entered: Spot[] = [];

	for (let i = hiding.runners.length - 1; i >= 0; i--) {
		const runner = hiding.runners[i];
		const {human, spot} = runner;

		if (human.held !== 'enter') {
			if (human.refuge && distance(human, human.refuge) <= Run.arrive * scale) {
				human.held = 'enter';
				entered.push(spot);
			}

			continue;
		}

		const to = runner.isIn ? spot : atDoor(spot, Run.inside, scale);
		const far = distance(human, to);
		const reach = Math.min(far, Run.speed * scale * seconds);
		human.heading = Math.atan2(to.x - human.x, to.z - human.z);
		human.walking = true;
		human.phase = (human.phase + seconds) % 1;

		if (reach > 0) {
			const next = {x: human.x + (to.x - human.x) / far * reach, z: human.z + (to.z - human.z) / far * reach};
			// in at the door whatever its leaf does; the walls inside are walls
			const at = runner.isIn ? world.push(human, next.x, next.z, 0.2 * scale) : next;
			runner.stuck = far - distance(at, to) < reach * 0.3 ? runner.stuck + seconds : 0;
			Object.assign(human, {x: at.x, z: at.z});
		}

		const isThere = distance(human, to) <= (runner.isIn ? Places[spot.kind].out : 0.2) * scale;

		if (!runner.isIn) {
			runner.isIn = isThere;
		} else if (hiding.searched.has(spotKey(spot))) {
			// turned over before anybody got there: out again and on
			Object.assign(human, {held: undefined, refuge: null});
			hiding.runners.splice(i, 1);
		} else if (isThere || runner.stuck > Run.giveUp || !world.canSee(me, spot)) {
			// out of the player's sight nobody sees the last steps
			settleIn(hiding, runner, random);
			hiding.runners.splice(i, 1);
		}
	}

	return entered;
}

/** Once a second one of the living who is not looked at slips into a free piece of furniture */
export function slipAway(
	hiding: Hiding, game: Infection, spots: Spot[], me: {x: number; z: number}, world: InfectionWorld, seconds: number,
	random: () => number = Math.random
): Hider | null {
	hiding.wait -= seconds;

	if (hiding.wait > 0 || hiding.hiders.length >= mostHidden(spots.length)) {
		return null;
	}

	hiding.wait = 1;
	const {scale} = world;
	const used = taken(hiding);
	const free = spots.filter(spot => (
		company(hiding, homeKey(spot)) < Run.nest && !used.has(spotKey(spot)) && !hiding.searched.has(spotKey(spot)) && distance(spot, me) > Hide.near * scale
	));
	const unseen = game.humans.filter(human => (
		!human.held && human.mood !== 'flee' && distance(human, me) > Hide.near * scale &&
		(distance(human, me) > Hide.unseen * scale || !world.canSee(me, human))
	));
	// somebody always stays out in the open for the first bite
	if (free.length === 0 || unseen.length === 0 || game.humans.filter(human => !human.held).length <= 3) {
		return null;
	}

	// the nearest pieces first, so that the first house one walks into has somebody, and company draws company
	const near = (one: Spot): number => distance(one, me) - company(hiding, homeKey(one)) * Run.company * scale;
	const spot = free.sort((a, b) => near(a) - near(b))[Math.floor(random() * Math.min(3, free.length))];
	const human = unseen[Math.floor(random() * unseen.length)];
	const hider: Hider = {
		human, spot, phase: 'hidden', time: 0, breath: random() * Hide.breathEvery, shake: random() * Hide.shakeEvery, shaking: 0
	};
	Object.assign(human, {x: spot.x, z: spot.z, held: 'hidden', walking: false, mood: 'hide', goal: null, heading: spot.heading, stands: spot.floor});
	hiding.hiders.push(hider);

	return hider;
}

/** Where one stands after being pulled out */
const frontOf = ({kind, x, z, heading}: Spot, scale: number): {x: number; z: number} => (
	{x: x + Math.sin(heading) * Places[kind].out * scale, z: z + Math.cos(heading) * Places[kind].out * scale}
);

/** Turns and distances round the front of a piece, the plain one first */
const Turns = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2, Math.PI];
const Farther = [0, 0.3, -0.25, 0.6];

/** Somewhere clear of walls and furniture to be pulled out to, in sight of who pulls: in front if there is room (#821) */
function outTo(spot: Spot, me: {x: number; z: number; stands?: number}, world: InfectionWorld): {x: number; z: number} {
	const {scale} = world;
	// from a piece in a house not out through its wall, where upstairs there is nothing to stand on (#1189)
	const isIndoors = world.floor?.(spot.x, spot.z, spot.floor) !== undefined;
	const isOnFloor = ({x, z}: {x: number; z: number}): boolean => !isIndoors || world.floor(x, z, spot.floor) !== undefined;

	for (const more of Farther) {
		for (const turn of Turns) {
			const far = (Places[spot.kind].out + more) * scale;
			const to = {
				x: spot.x + Math.sin(spot.heading + turn) * far, z: spot.z + Math.cos(spot.heading + turn) * far, stands: spot.floor
			};

			if (isOnFloor(to) && distance(world.push(to, to.x, to.z, 0.3 * scale), to) < 0.01 * scale && world.canSee(to, {...me, stands: spot.floor}) &&
				// and for the legs, sat on the floor a moment later
				turnToFit(to, Math.atan2(me.x - to.x, me.z - to.z), 'sitting', world).count === 0) {
				return to;
			}
		}
	}

	const front = frontOf(spot, scale);

	// a narrow room may have its wall nearer than the front of the piece
	const from = isOnFloor(front) ? front : spot;

	return freeNear({x: from.x, z: from.z, stands: spot.floor}, world);
}

/**
 * The piece within reach, on this floor and in the same room: not through a wall (#793). One already turned over is left out.
 * A tall piece may hide its own middle, so seeing the place in front of it counts too
 */
export function reachable(
	spots: Spot[], me: {x: number; z: number}, feet: number, world: InfectionWorld, searched: Set<string> = new Set()
): Spot | null {
	const {scale} = world;
	const near = spots.filter(spot => (
		distance(spot, me) <= Hide.reach * scale && Math.abs(spot.floor - feet) < 1.5 * scale && !searched.has(spotKey(spot))
	)).sort((a, b) => distance(a, me) - distance(b, me));

	return near.find(spot => world.canSee(me, spot) || world.canSee(me, frontOf(spot, scale))) ?? null;
}

/** The side of the piece that is nearer to one standing there */
export const sideOf = ({x, z, heading}: Spot, me: {x: number; z: number}): number => (
	(me.x - x) * Math.cos(heading) - (me.z - z) * Math.sin(heading) < 0 ? -1 : 1
);

/** Starts to turn it over. Whether somebody was in there is known when it is open: `updateHiding` says so */
export function search(hiding: Hiding, spot: Spot, side: number = 1): void {
	const key = spotKey(spot);

	if (!hiding.searched.has(key)) {
		hiding.searched.add(key);
		hiding.opening.set(key, {time: 0, side, isKnown: false});
	}
}

/** How far open the piece at a place stands, 0 to 1 */
export const openShare = (hiding: Hiding, key: string): number => openness(hiding.opening.get(key)?.time ?? 0);

/**
 * Out by the window of the house that is farthest from the player, or up the stairs where there is no window or the
 * stairs lead farther from them (#812). False where there is neither to get to: then one does as before
 */
function bolt(hiding: Hiding, human: Human, spot: Spot, me: {x: number; z: number}, world: InfectionWorld, wait: number): boolean {
	const {scale} = world;
	const isInSight = (to: {x: number; z: number}): boolean => world.canSee({...spot, stands: spot.floor}, {...to, stands: spot.floor});
	let exit: Exit = (spot.home?.exits ?? [])
		.filter(one => distance(one.outside, me) > Hide.reach * scale && isInSight(one.inside))
		.sort((a, b) => distance(b.outside, me) - distance(a.outside, me))[0];
	const stairs = spot.home?.stairs;

	// only from the ground floor, and not past the player to get there
	if (stairs && Math.abs(spot.floor - spot.home.floor) < 0.5 * scale && distance(stairs.foot, me) > Hide.reach * scale &&
		(!exit || distance(stairs.head, me) > distance(exit.outside, me)) && isInSight(stairs.foot)) {
		exit = {inside: stairs.foot, outside: stairs.head, sill: 0, up: stairs.floor};
	}

	if (!exit) {
		return false;
	}

	Object.assign(human, {held: 'enter', refuge: null, goal: null, mood: 'flee', stands: spot.floor});
	hiding.left.set(human, homeKey(spot));
	hiding.bolting.push({human, spot, exit, wait, over: 0, stuck: 0});

	return true;
}

/** Somebody of the house is found: the others in it do not wait their turn */
function boltHousemates(hiding: Hiding, found: Hider, me: {x: number; z: number}, world: InfectionWorld): HidingEvent[] {
	const events: HidingEvent[] = [];
	const home = homeKey(found.spot);

	for (let i = hiding.hiders.length - 1; i >= 0; i--) {
		const hider = hiding.hiders[i];
		const key = spotKey(hider.spot);

		if (!home || hider === found || hider.phase !== 'hidden' || homeKey(hider.spot) !== home || hiding.searched.has(key) ||
			!bolt(hiding, hider.human, hider.spot, me, world, Bolt.wait)) {
			continue;
		}

		// their piece flies open as they burst out of it
		hiding.searched.add(key);
		hiding.opening.set(key, {time: 0, side: 1, isKnown: true});
		hiding.hiders.splice(i, 1);
		events.push({kind: 'fled', hider});
	}

	return events;
}

/** How long the sill or the stairs take, seconds */
const overTime = ({up}: Exit): number => up === undefined ? Bolt.vault : Bolt.climb;

/** How high over the floor one is who is getting over a sill or up the stairs */
export const vaultHeight = ({exit, over, spot}: Bolter): number => {
	const share = Math.min(1, over / overTime(exit));

	return exit.up === undefined ? Math.sin(share * Math.PI) * exit.sill : (exit.up - spot.floor) * share;
};

/** Across the room, over the sill, and away */
function stepBolting(
	hiding: Hiding, game: Infection, me: {x: number; z: number}, world: InfectionWorld, seconds: number
): void {
	const {scale} = world;

	for (let i = hiding.bolting.length - 1; i >= 0; i--) {
		const one = hiding.bolting[i];
		const {human, exit} = one;

		// bitten, or taken meanwhile
		if (!game.humans.includes(human) || human.held !== 'enter') {
			hiding.bolting.splice(i, 1);
			continue;
		}

		one.wait -= seconds;

		if (one.wait > 0) {
			continue;
		}

		const {inside, outside} = exit;
		let isDone = false;
		human.walking = true;
		human.phase = (human.phase + seconds) % 1;

		if (one.over > 0 || distance(human, inside) <= 0.2 * scale) {
			one.over += seconds;
			const share = Math.min(1, one.over / overTime(exit));
			human.x = inside.x + (outside.x - inside.x) * share;
			human.z = inside.z + (outside.z - inside.z) * share;
			human.heading = Math.atan2(outside.x - inside.x, outside.z - inside.z);
			isDone = share === 1;

			if (exit.up !== undefined) {
				human.stands = one.spot.floor + vaultHeight(one);
			}
		} else {
			const far = distance(human, inside);
			const reach = Math.min(far, Run.speed * scale * seconds);
			human.heading = Math.atan2(inside.x - human.x, inside.z - human.z);
			const at = world.push(human, human.x + (inside.x - human.x) / far * reach, human.z + (inside.z - human.z) / far * reach, 0.2 * scale);
			one.stuck = far - distance(at, inside) < reach * 0.3 ? one.stuck + seconds : 0;
			Object.assign(human, {x: at.x, z: at.z});
			// something is in the way: on foot from here
			isDone = one.stuck > Run.giveUp;
		}

		if (isDone) {
			Object.assign(human, {
				held: undefined, startle: 0.01, safe: 0, think: 0, way: Math.atan2(human.x - me.x, human.z - me.z)
			});
			stand(human, world);
			hiding.bolting.splice(i, 1);
		}
	}
}

/** Those that are open: pulls out whoever is in there */
function open(hiding: Hiding, me: {x: number; z: number}, world: InfectionWorld, seconds: number): HidingEvent[] {
	const events: HidingEvent[] = [];

	for (const [key, opening] of hiding.opening) {
		opening.time += seconds;

		if (opening.isKnown || opening.time < OpenTime) {
			continue;
		}

		opening.isKnown = true;
		const hider = hiding.hiders.find(one => one.phase === 'hidden' && spotKey(one.spot) === key) ?? null;

		if (hider) {
			Object.assign(hider, {phase: 'dragged', time: 0, shaking: 0});
			hider.human.held = 'out';
		}

		events.push({kind: 'opened', hider});

		if (hider) {
			events.push(...boltHousemates(hiding, hider, me, world));
		}
	}

	return events;
}

export function updateHiding(
	hiding: Hiding, game: Infection, me: {x: number; z: number}, world: InfectionWorld, seconds: number
): HidingEvent[] {
	// before anybody new: those already on the way move on
	stepBolting(hiding, game, me, world, seconds);
	const events: HidingEvent[] = open(hiding, me, world, seconds);
	const {scale} = world;

	for (let i = hiding.hiders.length - 1; i >= 0; i--) {
		const hider = hiding.hiders[i];
		const {human, spot} = hider;

		// bitten meanwhile
		// or taken by the tongue (#788)
		if (!game.humans.includes(human) || human.held === 'tongue') {
			hiding.hiders.splice(i, 1);
			continue;
		}

		hider.time += seconds;

		if (hider.phase === 'hidden') {
			// no more clues from a place that is being opened
			if (hiding.searched.has(spotKey(spot))) {
				continue;
			}

			const isNear = distance(spot, me) <= Hide.hear * scale;
			hider.breath -= seconds;
			hider.shake -= seconds;
			hider.shaking = Math.max(0, hider.shaking - seconds);

			if (isNear && hider.breath <= 0) {
				hider.breath = Hide.breathEvery;
				events.push({kind: 'breath', hider});
			}

			if (isNear && hider.shake <= 0) {
				hider.shake = Hide.shakeEvery;
				hider.shaking = Hide.shake;
				events.push({kind: 'shake', hider});
			}
		} else if (hider.phase === 'dragged') {
			const share = Math.min(1, hider.time / Hide.drag);
			// out of the piece itself, which would otherwise be in the way
			hider.to = hider.to ?? outTo(spot, me, world);
			Object.assign(human, {x: spot.x + (hider.to.x - spot.x) * share, z: spot.z + (hider.to.z - spot.z) * share});

			if (share === 1) {
				Object.assign(hider, {phase: 'shock', time: 0});
				human.upright = false;
				events.push({kind: 'out', hider});
			}
		} else {
			human.heading = Math.atan2(me.x - human.x, me.z - human.z);

			// sat on the floor: as near to that as the legs have room, or else backing away on the feet (#821)
			if (hider.phase === 'crawl' && human.stands !== undefined && !human.upright) {
				const fit = turnToFit(human, human.heading, 'sitting', world);
				human.heading = fit.heading;
				human.upright = fit.count > 0;
			}

			if (hider.phase === 'shock' && hider.time >= Hide.shock) {
				Object.assign(hider, {phase: 'crawl', time: 0});
			} else if (hider.phase === 'crawl') {
				const step = Hide.crawlSpeed * scale * seconds;
				Object.assign(human, world.push(human, human.x - Math.sin(human.heading) * step, human.z - Math.cos(human.heading) * step, 0.3 * scale));
				stand(human, world);

				if (hider.time >= Hide.crawl) {
					Object.assign(human, {held: undefined, mood: 'flee', startle: 0.01, safe: 0, think: 0, way: human.heading + Math.PI});
					hiding.hiders.splice(i, 1);
					// out by a window where the house has one, not round the room
					bolt(hiding, human, spot, me, world, 0);
					events.push({kind: 'fled', hider});
				}
			}
		}
	}

	return events;
}
