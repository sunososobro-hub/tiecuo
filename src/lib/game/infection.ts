// The rules of playing the first of the dead (#728): the living flee and hide, the bitten turn and join the hunt.
// Pure numbers: no drawing. Positions are map units, `scale` is map units per metre. Every number is 估.
// 自己寫 infection：partmoor 沒有逃跑、躲藏、圍捕的零件；規則只有這個模式用
import {layDown} from "./reach";
import {BitePause, createDead, Dead, separate, SickTint} from "./dead";
import {Tuning} from "./tuning";

export interface Point {
	x: number;
	z: number;
	/** Height of the floor one stands on, map units, when indoors; without it the ground (#821) */
	stands?: number;
	/** No room to lie or sit here (#821): drawn on the feet instead */
	upright?: boolean;
}

export interface InfectionWorld {
	scale: number;
	/** Ground one can stand on: loaded, not deep water, not under a roof */
	allows(x: number, z: number, stands?: number): boolean;
	/** Out of the walls and not into deep water. `from`: where it stood before this step */
	push(from: Point, x: number, z: number, radius: number): Point;
	/** No wall between the two */
	canSee(from: Point, to: Point): boolean;
	/** The floor of a house under the point, the one nearest to `stands`; nothing in the open */
	floor?(x: number, z: number, stands?: number): number | undefined;
	/** The middle of the doorway of a front door within a hand's reach of one, shut or open; null for none (#820) */
	door?(at: Point): Point | null;
}

/** The player, map units. `yaw` 0 looks towards +x */
export interface Hunter extends Point {
	yaw: number;
	/** Metres a second */
	speed: number;
	/** Metres the engine of what he drives is heard, over any walls (#813) */
	engine?: number;
	/** Height of his feet, indoors or up on a roof */
	feet?: number;
}

/** `hide`: down behind cover. `rest`: on the feet in the open, looking round */
export type Mood = 'calm' | 'flee' | 'hide' | 'rest';

/** One of the living */
export interface Human extends Point {
	/** atan2(dx, dz), like everybody on the street */
	heading: number;
	look: number;
	walking: boolean;
	/** Fraction of the current motion, for the still pictures of the old engine */
	phase: number;
	mood: Mood;
	/** Seconds until the legs follow the fright; 0 when there is none */
	startle: number;
	/** Seconds until the next look around */
	think: number;
	/** Seconds of running, less those of rest */
	ran: number;
	/** Seconds since one of the dead was last noticed */
	safe: number;
	/** Where to, while running to a hiding place */
	goal: Point | null;
	/** Which way it goes otherwise, as `heading` */
	way?: number;
	/** Seconds of the current stroll or rest that are left */
	mind: number;
	/** Metres a second it really moved lately: against a wall this falls */
	pace: number;
	/** Where one looks, standing by a wall indoors: away from it */
	open?: number;
	/** Seconds left of going round what one walked into */
	round?: number;
	/** Run into by a vehicle (#813): seconds still on the ground, and where the tumble ends. Alive, never bitten by it */
	down?: {left: number; to: Point};
	/** In a hiding place, or just pulled out of it: `hiding.ts` moves it then. 'down': under the player's leap (`leap.ts`). Nobody finds a hidden one but the player's search */
	held?: 'hidden' | 'out' | 'enter' | 'tongue' | 'down';
	/** Height of the feet while dragged by the tongue (#788) */
	y?: number;
	/** The front door one runs for, to hide indoors (#812). Kept through every new fright */
	refuge?: Point | null;
	/** Who screamed since last asked, for the sound */
	cried?: boolean;
	/** The one of the first bite (#860): strolls off with the back turned and notices late */
	easy?: boolean;
	/** Seconds still bent over, out of breath */
	winded?: number;
}

/** One of the turned */
export interface Turned extends Dead {
	/** As `Point.upright` */
	upright?: boolean;
	/** Seconds until it is on its feet */
	rising: number;
	/** Seconds until the next look around, and those it still goes round something */
	think: number;
	detour: number;
	pace: number;
	/** As `Point.stands` */
	stands?: number;
	/** As `Human.open` */
	open?: number;
	/** Its goal is of its own wandering: given up for another at a wall (#820) */
	roams?: boolean;
	/** What it does on one spot between two walks (#820): looks round, sniffs the air, bangs on the wall */
	act?: {kind: 'look' | 'sniff' | 'bang'; left: number; way: number};
	/** Times it has walked into a wall on the way to somebody */
	stuck?: number;
	/** Having walked into something on the way round (#851): straight after them until this second of the game */
	noFlank?: number;
	/** Height of the feet while off the ground (#770) */
	y?: number;
	/** The way up a wall or in at a window that it goes after the player, and the next point of it */
	trail?: {points: {x: number; z: number; feet: number}[]; next: number};
}

export interface Infection {
	humans: Human[];
	turned: Turned[];
	/** How many of the living there were */
	total: number;
	/** Seconds since the first look at the street; stands still once it is over */
	time: number;
	/** The middle of the hunting ground: nobody runs farther than `Rules.ground` from it */
	centre: Point;
	/** Seconds until the player can bite again */
	wait: number;
	/** The player has never bitten anybody (#918): the others of the dead leave that to him, and his teeth reach farther */
	first?: boolean;
	/** Bitten by the player's own mouth, the score of the list (#868): the others' bites are not in it */
	mine: number;
	/** Where the next of the living are, when none is there in person (#820) */
	scent?: Point | null;
	/** There are houses about to hide in (#812): then nobody gets down by a wall in the street */
	homes?: boolean;
	/** What the others of the dead may do by themselves (#878), `help.ts`: how many more they may take, and how soon,
	 * a second, one with somebody in reach bites. Without it they bite at once, as many as they reach */
	companions?: {spare: number; rate: number};
	/** Where the player has been lately, oldest first: the way round the houses for those left behind (#820) */
	crumbs?: Point[];
	isOver: boolean;
}

/** Metres, seconds and metres a second */
export const Rules = {
	humans: 14,
	spawnNear: 14,
	spawnFar: 48,
	/** Two of them at least this far apart */
	spawnApart: 5,
	ground: 65,
	stroll: 1.2,
	/** The first dash, faster than the dead */
	flee: 4.7,
	/** After running this long, seconds, one is out of breath: slower than the player, who runs one down */
	breath: 3,
	tired: 3,
	/** One who has stopped to look round pants for so long first, seconds */
	pant: 3.5,
	turnedHunt: 3.3,
	/** With nobody in sight; the fewer are left, the nearer to `turnedHunt` */
	turnedSmell: 2.1,
	/** With none of the living there to go for, this far of the player at the most and the least, metres */
	roam: 28,
	roamNear: 4,
	/** Those with nobody to go for keep off the player this far, and off the camera behind him this far, metres */
	keepOff: 3,
	keepClear: 8,
	/** Between two of the turned on their feet, middle to middle, metres */
	turnedApart: 0.95,
	/** They come from all sides, this far beside the one they smell */
	surround: 14,
	/** With nothing to do one stays this far from the middle of a doorway, metres (#820). 估 */
	doorway: 1.3,
	/** Share of the usual walk and run of the player: 3.9 m/s at a run */
	playerShare: 0.6,
	sight: 20,
	/** Half of what one sees, radians */
	sightHalf: 1.15,
	/** One who hides keeps the head down and notices late */
	hiddenSight: 3.5,
	startle: 0.4,
	hiddenStartle: 0.9,
	/** A scream is heard this far */
	scream: 9,
	/** A window that breaks, farther */
	alarm: 14,
	bite: 1.9,
	/** One this near is bitten wherever the player looks */
	biteAnyway: 1.1,
	biteHalf: 1.1,
	bitePause: 0.7,
	turnedBite: 1,
	rise: 2.6,
	/** So long out of sight before one looks for a place to hide */
	hideAfter: 3,
	hideReach: 22,
	/** A wall or other cover this near is one to get down behind */
	coverNear: 1.5,
	/** Out in the open one stands and looks round for so long, seconds, before the day goes on */
	lookout: 8,
	/** A vehicle that is driven is heard this far (#813): the car well before the scooter, both before steps. 估 */
	carHeard: 30,
	scooterHeard: 15,
	/** Run into, one lies so long, seconds, clear of the side of the vehicle by so much, and is there so fast (#813). 估 */
	knockedFor: 3,
	knockClear: 0.6,
	knockSpeed: 8
};

const Body = 0.3;
const Ahead = 5;
const Ways = 12;
/** Seconds between two looks around */
const ThinkEvery = 0.3;
const TurnSpeed = 9;
const Stride = 1.4;
const Stuck = 0.35;
/** Seconds: a turn about takes nearly one */
const RoundFor = 1.6;
/** The same on the run: the turn is quick then, and the dead are near */
const DodgeFor = 0.8;
/** Metres of the step a way out is tried with */
const DodgeReach = 0.8;
/** Where the first step of that way is tried, metres */
const FirstSteps = [0.05, 0.15];

/** Farther apart than this in height is another storey, metres */
const Storey = 1.8;
/** A wall or a piece of furniture this near in front is one that somebody stands face to, metres */
const FaceWall = 1;

/** Nearer to a wall than this is in it, as the body looks, metres */
const Clear = 0.2;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Room for the body as one sees it */
const isClearAt = (at: Point, world: InfectionWorld): boolean => (
	distance(world.push(at, at.x, at.z, Clear * world.scale), at) < 0.02 * world.scale
);

/** Feet on the floor of the house one is in (#821) */
export function stand(one: Point, world: InfectionWorld): void {
	const floor = world.floor?.(one.x, one.z, one.stands);

	if (floor !== undefined || one.stands !== undefined) {
		one.stands = floor;
	}
}

export const isSameStorey = (a: Point, b: Point, scale: number): boolean => (
	a.stands === undefined || b.stands === undefined || Math.abs(a.stands - b.stands) < Storey * scale
);

/** How far one gets that way, up to `FaceWall` and a little, map units */
function roomAhead(one: Point, heading: number, world: InfectionWorld): number {
	for (let far = 0.3; far <= FaceWall * 2; far += 0.25) {
		const to = {x: one.x + Math.sin(heading) * far * world.scale, z: one.z + Math.cos(heading) * far * world.scale};

		if (distance(world.push(one, to.x, to.z, Clear * world.scale), to) > 0.02 * world.scale) {
			return far - 0.25;
		}
	}

	return FaceWall * 2;
}

/**
 * A way that is open to the body and to the eye. In a tight spot nothing may pass the whole look: then a shorter one, and at
 * last the far end alone, past the corner of whatever is beside one (#1198)
 */
const OpenLooks: [reach: number, shares: number[]][] = [[0.7, [0.45, 0.75, 1]], [0.6, [0.45, 0.75, 1]], [0.6, [1]]];

function isOpenTo(one: Point, way: number, world: InfectionWorld, [reach, shares]: typeof OpenLooks[number]): boolean {
	const at = (far: number): Point => (
		{x: one.x + Math.sin(way) * far * world.scale, z: one.z + Math.cos(way) * far * world.scale, stands: one.stands}
	);

	// on the way there too: what is low is seen over, and the far end may be clear behind it (#1189)
	return shares.every(share => isClearAt(at(reach * share), world)) && world.canSee(one, at(reach));
}

/** The nearest such way round from where one looks */
function openWay(one: Point & {heading: number}, world: InfectionWorld): number | undefined {
	const ways = Array.from({length: Ways}, (_, i) => one.heading + i / Ways * Math.PI * 2);

	for (const look of OpenLooks) {
		const way = ways.find(way => isOpenTo(one, way, world, look));

		if (way !== undefined) {
			return way;
		}
	}

	return undefined;
}

/** Standing about indoors with a wall before one's nose: the way with the most room */
function lookAway(one: Point & {heading: number; open?: number}, world: InfectionWorld): void {
	if (one.stands === undefined || roomAhead(one, one.open ?? one.heading, world) >= FaceWall) {
		return;
	}

	const ways = Array.from({length: Ways}, (_, i) => one.heading + i / Ways * Math.PI * 2);
	const rooms = ways.map(way => roomAhead(one, way, world));
	const most = Math.max(...rooms);

	// hemmed in on every side: where one can at least see out
	one.open = (most < FaceWall / 2 ? openWay(one, world) : undefined) ?? ways[rooms.indexOf(most)];
}
const toward = (from: Point, to: Point): number => Math.atan2(to.x - from.x, to.z - from.z);
const between = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export const createInfection = (centre: Point): Infection => ({
	humans: [], turned: [], total: 0, time: 0, centre: {x: centre.x, z: centre.z}, wait: 0, mine: 0, isOver: false
});

export const createHuman = (at: Point, look: number, random: () => number): Human => ({
	x: at.x, z: at.z, look, heading: random() * Math.PI * 2, walking: random() < 0.5, phase: random(), mood: 'calm',
	startle: 0, think: random() * ThinkEvery, safe: 0, ran: 0, goal: null, mind: 1 + random() * 4, pace: 1
});

/** Puts more of the living on the street, up to `Rules.humans`: call it until there are enough. How many are still missing */
export function populate(game: Infection, world: InfectionWorld, looks: number, random: () => number = Math.random, tries: number = 12): number {
	const {scale} = world;

	for (let i = 0; i < tries && game.humans.length < Rules.humans; i++) {
		const angle = random() * Math.PI * 2;
		const far = (Rules.spawnNear + Math.sqrt(random()) * (Rules.spawnFar - Rules.spawnNear)) * scale;
		const at = {x: game.centre.x + Math.sin(angle) * far, z: game.centre.z + Math.cos(angle) * far};

		if (!world.allows(at.x, at.z) || game.humans.some(other => distance(other, at) < Rules.spawnApart * scale)) {
			continue;
		}

		const free = world.push(at, at.x, at.z, Body * scale);

		// inside something: elsewhere then
		if (distance(free, at) > 0.05 * scale) {
			continue;
		}

		game.humans.push(createHuman(at, game.humans.length % looks, random));
	}

	game.total = game.humans.length + game.turned.length;

	return Rules.humans - game.total;
}

/** How far off the steps of one of the dead are heard, metres */
const loudness = (speed: number): number => speed < 0.3 ? 0 : speed < 1.1 ? 1.2 : speed < 2.4 ? 3 : 8;

interface Threat extends Point {
	speed: number;
	engine?: number;
}

const notices = (human: Human, threat: Threat, world: InfectionWorld): boolean => {
	const far = distance(human, threat) / world.scale;

	const isHiding = human.mood === 'hide';

	// its mind is elsewhere until somebody is right by it
	if (human.easy && human.mood !== 'flee') {
		return far <= Tuning.firstBite.notice && world.canSee(human, threat);
	}

	// whoever hides already stays down and lets it pass
	if (!isHiding && far <= (threat.engine ?? 0)) {
		return true;
	}

	// one's own breath is loud in a hiding place
	if (far <= loudness(threat.speed) * (isHiding ? 0.4 : 1)) {
		return true;
	}

	const sight = isHiding ? Rules.hiddenSight : Rules.sight;

	// one who runs looks over the shoulder
	return far <= sight && (human.mood === 'flee' || between(toward(human, threat), human.heading) <= Rules.sightHalf) &&
		world.canSee(human, threat);
};

const scare = (human: Human): void => {
	if (human.mood !== 'flee') {
		human.startle = human.easy ? Tuning.firstBite.startle : human.mood === 'hide' ? Rules.hiddenStartle : Rules.startle;
		human.mood = 'flee';
		human.think = 0;
		human.round = 0;
	}

	human.safe = 0;
	human.goal = null;
};

/** Whoever is near enough to hear it runs too */
export const scream = (game: Infection, from: Point, scale: number): void => {
	for (const other of game.humans) {
		if (!other.held && !other.easy && (other.mood === 'calm' || other.mood === 'rest') && distance(other, from) <= Rules.scream * scale) {
			scare(other);
		}
	}
};

/** Can one get there on foot, straight on, without leaving the hunting ground */
const isOpen = (game: Infection, from: Point, to: Point, world: InfectionWorld): boolean => (
	world.allows(to.x, to.z, from.stands) && world.canSee(from, to) &&
	(distance(to, game.centre) <= Rules.ground * world.scale || distance(to, game.centre) < distance(from, game.centre))
);

/** The way with the most room between oneself and the dead */
function pickWay(game: Infection, human: Human, threats: Threat[], world: InfectionWorld, random: () => number): number {
	const {scale} = world;
	let best = human.heading;
	let bestScore = -Infinity;

	for (let i = 0; i < Ways; i++) {
		const heading = i / Ways * Math.PI * 2 + human.heading;
		const to = {x: human.x + Math.sin(heading) * Ahead * scale, z: human.z + Math.cos(heading) * Ahead * scale};
		// the nearest one counts the most
		let score = Math.min(...threats.map(threat => distance(to, threat) / scale));
		score += threats.reduce((sum, threat) => sum + distance(to, threat) / scale, 0) / threats.length * 0.3;
		score -= between(heading, human.heading) * 0.5;
		score += random() * 0.5;

		if (score > bestScore) {
			// asked last: it is the dear part
			if (!isOpen(game, human, to, world)) {
				score -= 12;
			}

			if (score > bestScore) {
				[best, bestScore] = [heading, score];
			}
		}
	}

	return best;
}

/** Of the ways round about, the one a short step really gets farthest in: out of a corner or a narrow place */
function wayOut(from: Point, world: InfectionWorld, random: () => number): number {
	const {scale} = world;
	const turn = random() * Math.PI * 2;
	let best = turn;
	let bestGot = -Infinity;

	for (let i = 0; i < Ways; i++) {
		const heading = turn + i / Ways * Math.PI * 2;
		const reach = DodgeReach * scale;
		const to = world.push(from, from.x + Math.sin(heading) * reach, from.z + Math.cos(heading) * reach, Body * scale);
		// not along a wall it was only shoved aside by, nor over a sliver of roof one cannot take the first step on to: as short
		// as a creeping one and as long as one on the run (#1198)
		const takesOff = (): boolean => FirstSteps.every(far => {
			const first = world.push(from, from.x + Math.sin(heading) * far * scale, from.z + Math.cos(heading) * far * scale, Body * scale);

			return world.allows(first.x, first.z, from.stands);
		});
		const got = (world.allows(to.x, to.z, from.stands) && takesOff()) || !world.allows(from.x, from.z, from.stands) ? (to.x - from.x) * Math.sin(heading) + (to.z - from.z) * Math.cos(heading) : -Infinity;

		if (got > bestGot + 0.05 * scale) {
			[best, bestGot] = [heading, got];
		}
	}

	return best;
}

/** Is there something to get behind, right here */
const isByCover = (at: Point, world: InfectionWorld): boolean => {
	for (let i = 0; i < 8; i++) {
		const angle = i / 8 * Math.PI * 2;
		const far = Rules.coverNear * world.scale;

		if (!world.canSee(at, {x: at.x + Math.sin(angle) * far, z: at.z + Math.cos(angle) * far})) {
			return true;
		}
	}

	return false;
};

/** Out of the running: down when something is between oneself and the dead, else on the feet */
function stop(human: Human, threats: Threat[], world: InfectionWorld, hasHomes: boolean = false): void {
	const isCovered = !hasHomes && isByCover(human, world) && threats.every(threat => !world.canSee(human, threat));

	human.goal = null;
	human.walking = false;
	human.mood = isCovered ? 'hide' : 'rest';
	human.mind = Rules.lookout;
}

/** Indoors one does not bend over with the head in a wall or a cupboard (#821) */
function turnToRoom(one: Human, world: InfectionWorld): void {
	if (one.stands !== undefined && !isOpenTo(one, one.open ?? one.heading, world, OpenLooks[0])) {
		one.open = openWay(one, world) ?? one.open;
	}
}

/** Out of breath, standing bent over */
export const isPanting = (human: Human): boolean => (
	(human.winded ?? 0) > 0 || (human.mood === 'rest' && human.mind > Rules.lookout - Rules.pant)
);

/** Still on the run, the legs giving out */
export const isStaggering = (human: Human): boolean => (
	human.mood === 'flee' && human.startle === 0 && !human.winded && !human.down && human.ran > Tuning.winded.after - Tuning.winded.fade
);

/** Metres a second on the run: the first dash eases into a jog, and near the end of the breath into a stagger */
export function fleeSpeed(human: Human): number {
	if (human.easy) {
		return Tuning.firstBite.run;
	}

	const {after, fade, stagger, ease} = Tuning.winded;
	const share = (from: number, long: number): number => Math.min(1, Math.max(0, (human.ran - from) / Math.max(long, 0.01)));
	const jog = Rules.flee + (Rules.tired - Rules.flee) * share(Rules.breath, ease);

	return jog + (stagger - jog) * share(after - fade, fade);
}

/** Somewhere near, by a wall, that none of the dead can see */
function findCover(game: Infection, human: Human, threats: Threat[], world: InfectionWorld, random: () => number): Point | null {
	for (let i = 0; i < 24; i++) {
		const angle = random() * Math.PI * 2;
		const far = (4 + random() * (Rules.hideReach - 4)) * world.scale;
		const spot = {x: human.x + Math.sin(angle) * far, z: human.z + Math.cos(angle) * far};

		if (isByCover(spot, world) && isOpen(game, human, spot, world) && threats.every(threat => (
			!world.canSee(spot, threat) && distance(spot, threat) > 8 * world.scale
		))) {
			return spot;
		}
	}

	return null;
}

/** Indoors: a place to go to from where one is only if it is no squeeze into a wall or a piece of furniture */
const isSqueezed = (from: Point, to: Point, world: InfectionWorld): boolean => (
	from.stands !== undefined && !isClearAt({x: to.x, z: to.z, stands: from.stands}, world) && isClearAt(from, world)
);

/** One step on foot, along the walls. Metres a second it came to */
function step(one: Point & {heading: number; pace: number}, speed: number, world: InfectionWorld, seconds: number): void {
	const {x, z} = one;
	const reach = speed * world.scale * seconds;
	const to = world.push({x, z, stands: one.stands}, x + Math.sin(one.heading) * reach, z + Math.cos(one.heading) * reach, Body * world.scale);

	// a roof or missing ground stops one like a wall
	if ((world.allows(to.x, to.z, one.stands) || !world.allows(x, z, one.stands)) && !isSqueezed({x, z, stands: one.stands}, to, world)) {
		const was = one.stands;
		one.x = to.x;
		one.z = to.z;
		stand(one, world);

		// a step up or down brings other walls into the way
		if (one.stands !== was) {
			Object.assign(one, world.push(one, one.x, one.z, Body * world.scale));
			stand(one, world);
		}
	}

	const share = Math.min(1, seconds * 4);
	one.pace += (distance(one, {x, z}) / world.scale / seconds - one.pace) * share;
}

const turnTo = (one: {heading: number}, heading: number, seconds: number): void => {
	const left = Math.atan2(Math.sin(heading - one.heading), Math.cos(heading - one.heading));
	one.heading += Math.sign(left) * Math.min(Math.abs(left), TurnSpeed * seconds);
};

function stepHuman(
	game: Infection, human: Human, threats: Threat[], world: InfectionWorld, seconds: number, random: () => number
): void {
	human.think -= seconds;
	human.safe += seconds;
	human.round = Math.max(0, (human.round ?? 0) - seconds);
	// bent over they win back no sprint: only the jog, until they have long been left alone
	if (!human.winded) {
		human.ran = Math.max(0, human.ran + (human.mood === 'flee' && human.startle === 0 ? seconds : -seconds));
	}

	human.winded = Math.max(0, (human.winded ?? 0) - seconds);

	if (human.down) {
		stepDown(human, world, seconds);
		return;
	}

	if (human.think <= 0) {
		human.think = ThinkEvery * (0.8 + random() * 0.4);

		if (!human.walking) {
			lookAway(human, world);
		}

		const seen = threats.filter(threat => distance(human, threat) <= Math.max(Rules.sight, threat.engine ?? 0) * world.scale)
			.sort((a, b) => distance(human, a) - distance(human, b)).slice(0, 4)
			.filter(threat => notices(human, threat, world));

		if (seen.length > 0) {
			const wasCalm = human.mood !== 'flee';
			scare(human);

			if (wasCalm) {
				human.cried = true;
				scream(game, human, world.scale);
			}

			// running on the spot: what stops the legs may be too low to stop the eyes, and would be picked again (#789)
			if (!wasCalm && human.startle === 0 && human.round === 0 && human.pace < Stuck) {
				human.way = wayOut(human, world, random);
				human.round = DodgeFor;
				human.pace = Rules.stroll;
			} else if (human.round === 0) {
				human.way = pickWay(game, human, seen, world, random);
			}
		} else if (human.mood === 'flee' && human.safe > Rules.hideAfter && !human.goal && !human.refuge) {
			human.goal = findCover(game, human, threats, world, random);

			// nowhere to go: stop where one is
			if (!human.goal && human.safe > Rules.hideAfter * 2) {
				stop(human, threats, world, game.homes);
			}
		} else if (human.mood === 'flee' && !human.goal && human.pace < Stuck && human.startle === 0) {
			human.way = random() * Math.PI * 2;
		}
	}

	if (human.startle > 0) {
		if (human.open !== undefined) {
			turnTo(human, human.open, seconds);
		}

		human.startle = Math.max(0, human.startle - seconds);
		human.walking = false;

		if (human.startle === 0) {
			human.pace = Rules.flee;
		}

		return;
	}

	if (human.ran > Tuning.winded.after) {
		// after the rest one jogs again, never sprints
		human.ran = Rules.breath + Tuning.winded.ease;
		human.winded = Tuning.winded.bent;
	}

	if (human.winded > 0) {
		human.walking = false;
		turnToRoom(human, world);
	} else if (human.mood === 'flee') {
		if (human.goal && (distance(human, human.goal) < 0.6 * world.scale || human.pace < Stuck)) {
			stop(human, threats, world, game.homes);
			return;
		}

		// the way to the door is shut off: on without it
		if (human.refuge && human.pace < Stuck) {
			human.refuge = null;
		}

		const aim = human.refuge ?? human.goal;
		turnTo(human, aim ? toward(human, aim) : human.way ?? human.heading, seconds);
		human.walking = true;
		step(human, fleeSpeed(human), world, seconds);
	} else if (human.mood === 'calm') {
		human.mind -= seconds;

		if (human.easy) {
			// straight on, away from where the player began
			human.walking = true;
		} else if (human.mind <= 0) {
			human.mind = 2 + random() * 5;
			human.walking = random() < 0.5;
			human.way = random() * Math.PI * 2;
			human.pace = Rules.stroll;
		}

		if (human.walking) {
			const ahead = {x: human.x + Math.sin(human.heading) * 1.5 * world.scale, z: human.z + Math.cos(human.heading) * 1.5 * world.scale};

			// against a wall or in a corner: about, and time to get there before home calls again, for the way there may
			// lead into that very wall (#789)
			if (human.round === 0 && human.pace < Stuck) {
				human.way = wayOut(human, world, random);
				human.round = RoundFor;
				human.pace = Rules.stroll;
			} else if (human.round === 0 && (!world.allows(ahead.x, ahead.z, human.stands) || distance(ahead, game.centre) > Rules.ground * world.scale)) {
				// at the water or the edge of the ground one turns back
				human.way = toward(human, game.centre) + (random() - 0.5);
			}

			turnTo(human, human.way ?? human.heading, seconds * 0.4);
			step(human, human.easy ? Tuning.firstBite.walk : Rules.stroll, world, seconds);
		}
	} else if (human.mood === 'rest') {
		human.walking = false;
		human.mind -= seconds;

		if (human.mind <= 0) {
			human.mood = 'calm';
		} else if (!isPanting(human) && human.open === undefined) {
			// over one shoulder, then the other
			human.way = human.way ?? human.heading;
			turnTo(human, human.way + Math.sin(human.mind * 2) * 1.4, seconds * 0.3);
		}
	} else {
		human.walking = false;
	}

	if (human.walking) {
		delete human.open;
	} else if (human.open !== undefined) {
		turnTo(human, human.open, seconds);
	}

	human.phase = (human.phase + seconds * (human.walking ? (human.mood === 'flee' ? Rules.flee / 3 : Rules.stroll) / Stride : 0.25)) % 1;
}

/** Thrown aside, lies, and is up and running again (#813) */
function stepDown(human: Human, world: InfectionWorld, seconds: number): void {
	const {down} = human;
	const far = distance(human, down.to);
	const share = far > 0 ? Math.min(1, Rules.knockSpeed * world.scale * seconds / far) : 0;
	human.x += (down.to.x - human.x) * share;
	human.z += (down.to.z - human.z) * share;
	human.walking = false;
	human.safe = 0;
	down.left -= seconds;

	if (down.left <= 0) {
		// it lay with the face to where the vehicle came by: off the other way
		human.way = human.heading + Math.PI;
		human.pace = Rules.flee;
		human.think = 0;
		human.down = undefined;
	}
}

/**
 * A vehicle runs into one of the living (#813): thrown clear to the side, so that nothing rolls over whoever lies there,
 * and up again after a moment. Never a bite. False for one who is down already or in a hiding place
 * @param halfWidth of the vehicle, metres
 */
export function knockDown(
	game: Infection, human: Human, vehicle: Point & {heading: number}, halfWidth: number, world: InfectionWorld
): boolean {
	if (human.held || human.down) {
		return false;
	}

	const {scale} = world;
	const [ax, az] = [Math.cos(vehicle.heading), -Math.sin(vehicle.heading)];
	const beside = (at: Point): number => ((at.x - vehicle.x) * ax + (at.z - vehicle.z) * az) / scale;
	const off = beside(human);
	const clear = halfWidth + Rules.knockClear;
	// to the side it was hit on; with a wall there, to the other
	const [to, side] = [Math.sign(off) || 1, -Math.sign(off) || -1].map(side => {
		const far = (side * clear - off) * side > 0 ? (side * clear - off) * scale : 0;

		return [world.push(human, human.x + ax * far, human.z + az * far, Body * scale), side] as const;
	}).sort(([a, one], [b, two]) => beside(b) * two - beside(a) * one)[0];

	scare(human);
	human.startle = 0;
	human.walking = false;
	// whatever door one ran for is thought of again once up
	human.refuge = null;
	human.heading = Math.atan2(-ax * side, -az * side);
	human.down = {left: Rules.knockedFor, to: {x: to.x, z: to.z}};
	human.cried = true;
	scream(game, human, scale);

	return true;
}

/** One of the dead, down for `rising` seconds yet */
export const createTurned = (at: Point, look: number, heading: number, rising: number, random: () => number): Turned => ({
	...createDead(at.x, at.z, look, heading, {
		phase: random(), pace: 0.92 + random() * 0.16, tall: 0.92 + random() * 0.14, tint: SickTint, drift: 0, runner: true
	}),
	walking: false, rising, think: 0, detour: 0, pace: 1
});

/** Bitten: off the list of the living, and up again as one of the dead */
export function turnOver(game: Infection, human: Human, world: InfectionWorld, random: () => number): Turned {
	game.humans.splice(game.humans.indexOf(human), 1);
	const {scale} = world;
	const turned = createTurned(human, human.look, human.heading, Rules.rise, random);
	turned.stands = human.stands;

	// bitten half out of a wardrobe: up again beside it, not in it
	if (turned.stands !== undefined && !isClearAt(turned, world)) {
		Object.assign(turned, freeNear(turned, world));
	}

	// down on the back before getting up: head and arms need their room (#821)
	turned.upright = !layDown(turned, 'lying', world);
	game.turned.push(turned);
	scream(game, human, scale);

	return turned;
}

/** Metres the player's teeth reach: farther for the very first bite (#918) */
export const biteReach = (game: Infection): number => game.first ? Math.max(Rules.bite, Tuning.firstBite.reach) : Rules.bite;

/** Would the teeth find this one now */
export function isInBite(game: Infection, me: Hunter, human: Human, world: InfectionWorld): boolean {
	const far = distance(me, human) / world.scale;
	const [anyway, half] = game.first ? [Rules.bite, Tuning.firstBite.reachHalf] : [Rules.biteAnyway, Rules.biteHalf];

	return human.held !== 'hidden' && human.held !== 'down' && isSameStorey(me, human, world.scale) && far <= biteReach(game) &&
		(far <= anyway || between(toward(me, human), Math.PI / 2 - me.yaw) <= half) && world.canSee(me, human);
}

/** The player's teeth. The new one of the dead, or null when nobody was in reach */
export function bite(game: Infection, me: Hunter, world: InfectionWorld, random: () => number = Math.random): Turned | null {
	if (game.wait > 0 || game.isOver) {
		return null;
	}

	game.wait = Rules.bitePause;
	const reached = game.humans.filter(human => isInBite(game, me, human, world)).sort((a, b) => distance(me, a) - distance(me, b));

	return reached.length > 0 ? turnOver(game, reached[0], world, random) : null;
}

/** Nearest of the living, for the nose of the dead */
export function findNearest(game: Pick<Infection, 'humans'>, from: Point, isSeenOnly: boolean = false): Human | null {
	let best: Human = null;

	for (const human of game.humans) {
		if (isSeenOnly && human.held === 'hidden') {
			continue;
		}

		if (!best || distance(human, from) < distance(best, from)) {
			best = human;
		}
	}

	return best;
}

/** Metres a second on somebody's trail: up walls and through windows */
const TrailSpeed = 3;

/** Point by point where the player went; at the end of it, on the ground, on its own again */
function followTrail(one: Turned, scale: number, seconds: number): void {
	const {points} = one.trail;
	let left = TrailSpeed * scale * seconds;
	one.walking = one.trail.next < points.length;
	one.goal = null;

	while (left > 0 && one.trail.next < points.length) {
		const to = points[one.trail.next];
		const y = one.y ?? points[0].feet;
		const far = Math.hypot(to.x - one.x, to.feet - y, to.z - one.z);
		const share = far <= left ? 1 : left / far;

		if (distance(one, to) > 0.05 * scale) {
			one.heading = toward(one, to);
		}

		one.x += (to.x - one.x) * share;
		one.z += (to.z - one.z) * share;
		one.y = y + (to.feet - y) * share;
		left -= far;

		if (share === 1) {
			one.trail.next++;
		}
	}

	one.phase = (one.phase + seconds * TrailSpeed / 3) % 1;
}

/** After the player on his trail, but never up against his back: it stays behind him, clear of the camera (#855) */
function followOn(one: Turned, me: Hunter | null, world: InfectionWorld, seconds: number): void {
	const {scale} = world;
	const feet = me?.feet ?? me?.stands;
	const isBehindHim = feet !== undefined && one.y !== undefined && Math.abs(one.y - feet) < 0.4 * scale &&
		distance(one, me) < Tuning.game.packBehind * scale;

	if (!isBehindHim) {
		followTrail(one, scale, seconds);
		return;
	}

	one.walking = false;

	// in the house with him: off the trail, and about its own ways
	if (me.stands !== undefined && Math.abs(one.y - me.stands) < 0.4 * scale) {
		offTrail(one, world, me);
	}
}

/** Here, or the nearest place about with room for a body: a window may give onto a cupboard (#821) */
export function freeNear(one: Point, world: InfectionWorld, keepFrom: Point | null = null): Point {
	const {scale} = world;
	// nobody is set down on top of the player (#855)
	const apart = keepFrom ? Rules.turnedApart * scale : 0;

	// where a whole body does not fit, as much of one as is seen
	for (const radius of [Body, Clear]) {
		for (let far = 0; far <= 2; far += 0.2) {
			for (let i = 0; i < (far ? Ways : 1); i++) {
				const angle = i / Ways * Math.PI * 2;
				const at = {x: one.x + Math.sin(angle) * far * scale, z: one.z + Math.cos(angle) * far * scale, stands: one.stands};

				// between two things the pushes of one radius may cancel out and look like room: a smaller one tells
				const isFree = [radius, Clear].every(r => distance(world.push(at, at.x, at.z, r * scale), at) < 0.01 * scale);

				if (isFree && (!keepFrom || distance(at, keepFrom) >= apart) && (far <= 0.6 || world.canSee(one, at))) {
					return at;
				}
			}
		}
	}

	return world.push(one, one.x, one.z, Body * scale);
}

/** At the end of a trail: down on the floor or the ground there, and clear of what stands there (#821) */
export function offTrail(one: Turned, world: InfectionWorld, keepFrom: Point | null = null): void {
	one.stands = one.y;
	delete one.trail;
	delete one.y;
	stand(one, world);
	Object.assign(one, freeNear(one, world, keepFrom));
	stand(one, world);
}

/** Right by the player, or between him and the camera */
const isInTheWay = (at: Point, me: Hunter, scale: number): boolean => {
	const far = distance(at, me) / scale;

	return far < Rules.keepOff || (far < Rules.keepClear && between(toward(me, at), Math.PI / 2 - me.yaw) > 2.4);
};

/** Nobody to go for (#820): on to the next place with the living, each its own way, and never far from the player */
function roam(
	game: Infection, one: Turned, me: Hunter | null, world: InfectionWorld, random: () => number, isStuck: boolean = false
): Turned['goal'] {
	const {scale} = world;
	// out of a corner from where it stands, else round the player
	const from = isStuck || !me ? one : me;
	// its own side of the way: they fan out instead of forming a row
	const side = ((game.turned.indexOf(one) * 0.618) % 1 - 0.5) * 2.4;
	let best: Point = null;

	for (let i = 0; i < 6; i++) {
		// the later tries look anywhere, out of a corner
		const isAhead = game.scent && i < 3 && !isStuck;
		const way = isAhead ? toward(from, game.scent) + side + (random() - 0.5) * 0.8 : random() * Math.PI * 2;
		const far = (Rules.roamNear + random() * (Rules.roam - Rules.roamNear)) * scale;
		const at = {x: from.x + Math.sin(way) * far, z: from.z + Math.cos(way) * far};

		if (world.allows(at.x, at.z) && distance(at, one) > 3 * scale && (i === 5 || world.canSee(one, at)) && !(me && isInTheWay(at, me, scale)) &&
			// nor to stand about in a doorway
			(i === 5 || !isInDoorway(at, world))) {
			best = at;
			break;
		}
	}

	return best && {x: best.x, z: best.z, left: 3 + random() * 5};
}

function isInDoorway(at: Point, world: InfectionWorld): boolean {
	const door = world.door?.(at);

	return !!door && distance(at, door) < Rules.doorway * world.scale;
}

/** A moment on one spot: short, so that nobody seems to have fallen asleep */
function startAct(one: Turned, me: Hunter | null, world: InfectionWorld, random: () => number): void {
	const reach = 1.1 * world.scale;
	// a door in reach is what one bangs on (#820), but not the one the player is at
	const door = world.door?.(one);
	const wall = door && !(me && distance(me, door) < Rules.keepOff * world.scale) ? toward(one, door) :
		[0, 1, -1, 2, -2].map(i => one.heading + i * 0.6).find(way => (
			!world.canSee(one, {x: one.x + Math.sin(way) * reach, z: one.z + Math.cos(way) * reach})
		));
	const pick = random();
	const kind = wall !== undefined && pick < 0.5 ? 'bang' : pick < 0.75 ? 'look' : 'sniff';
	// looking and sniffing indoors is not done with the nose to a wall (#821)
	delete one.open;
	lookAway(one, world);
	one.act = {kind, left: 1 + random() * 1.4, way: kind === 'bang' ? wall ?? one.heading : one.open ?? one.heading};
}

/** The player went on, or is where one stands: after him, or out of his way */
function keepWith(game: Infection, one: Turned, me: Hunter, world: InfectionWorld, random: () => number): void {
	const far = distance(one, me) / world.scale;
	const isBehind = far > Rules.roam + 4;

	// finding its way round something first
	if (one.detour > 0 || (!isBehind && !isInTheWay(one, me, world.scale))) {
		return;
	}

	const {goal} = one;

	// left behind and the player out of sight: the way he came
	const crumb = isBehind && !world.canSee(one, me) ? [...(game.crumbs ?? [])].reverse().find(at => (
		distance(at, one) > 2 * world.scale && world.canSee(one, at)
	)) : undefined;

	if (crumb) {
		one.goal = {x: crumb.x, z: crumb.z, left: 3};
		one.act = undefined;
	} else if (!goal || distance(goal, me) > (Rules.roam + 4) * world.scale || isInTheWay(goal, me, world.scale)) {
		one.goal = roam(game, one, me, world, random);
		one.act = undefined;
	}

	if (one.goal && isBehind) {
		one.goal.run = true;
	}
}

/** For some of the dead (#851) the spot ahead of one who runs, to cut the way off; null for going straight at him */
function cutOff(game: Infection, one: Turned, prey: Human, world: InfectionWorld): Turned['goal'] {
	const {flankShare, flankAhead, flankFrom} = Tuning.chase;
	const {scale} = world;

	if (one.goal && one.pace < Stuck) {
		one.noFlank = game.time + 8;
	}

	if (game.time < (one.noFlank ?? 0) || prey.mood !== 'flee' || (game.turned.indexOf(one) * 0.618) % 1 >= flankShare || distance(one, prey) <= flankFrom * scale) {
		return null;
	}

	const [sin, cos] = [Math.sin(prey.heading), Math.cos(prey.heading)];
	// still behind: round by its own side, not through him
	const isBehind = (one.x - prey.x) * sin + (one.z - prey.z) * cos < 0;
	const side = !isBehind ? 0 : ((one.x - prey.x) * cos - (one.z - prey.z) * sin < 0 ? -0.6 : 0.6);
	const ahead = {
		x: prey.x + (sin * flankAhead + cos * side * flankAhead) * scale, z: prey.z + (cos * flankAhead - sin * side * flankAhead) * scale
	};

	return world.allows(ahead.x, ahead.z, one.stands) && world.canSee(one, ahead) && world.canSee(prey, ahead) ?
		{...ahead, left: 2, run: true, flank: true} : null;
}

/** Glass breaks: whoever of the living is near gets out of there */
export function alarm(game: Infection, at: Point, scale: number): void {
	for (const human of game.humans) {
		if (!human.held && distance(human, at) <= Rules.alarm * scale) {
			scare(human);
			human.way = toward(at, human);
		}
	}
}

function stepTurned(
	game: Infection, one: Turned, me: Hunter | null, world: InfectionWorld, seconds: number, random: () => number
): void {
	const {scale} = world;
	one.wait = Math.max(0, one.wait - seconds);

	if (one.rising > 0) {
		one.rising = Math.max(0, one.rising - seconds);
		one.walking = false;
		return;
	}

	if (one.trail) {
		followOn(one, me, world, seconds);
		return;
	}

	one.think -= seconds;

	if (one.think <= 0 && !one.goal && !one.act) {
		lookAway(one, world);
	}

	// banging on a wall one faces it on purpose (#820)
	if (one.goal || one.act) {
		delete one.open;
	} else if (one.open !== undefined) {
		turnTo(one, one.open, seconds);
	}

	one.detour = Math.max(0, one.detour - seconds);

	if (one.think <= 0) {
		one.think = ThinkEvery * (0.8 + random() * 0.4);
		// the one set out for the player's first bite is not theirs (#918)
		const humans = game.first ? game.humans.filter(human => !human.easy) : game.humans;
		const near = humans.filter(human => human.held !== 'hidden' && distance(human, one) <= Rules.sight * scale)
			.sort((a, b) => distance(a, one) - distance(b, one)).slice(0, 3)
			// one who hides is walked past
			.find(human => distance(human, one) <= (human.mood === 'hide' ? Rules.hiddenSight : Rules.sight) * scale && world.canSee(one, human));

		if (near) {
			one.goal = cutOff(game, one, near, world) ?? {x: near.x, z: near.z, left: 4, run: true};
			one.detour = 0;
			one.roams = false;
			one.act = undefined;
		} else if (one.roams && me) {
			keepWith(game, one, me, world, random);
		}

		if (near) {
			one.stuck = 0;
		} else if (one.goal && one.roams && one.pace < Stuck) {
			one.goal = roam(game, one, me, world, random, true);
			one.pace = Rules.stroll;
			[one.detour, one.drift] = [1.5, 0];
		} else if (one.goal && !one.roams && one.pace < Stuck && (one.stuck = (one.stuck ?? 0) + 1) > 1) {
			// no way through to the one it smells: elsewhere for a while
			one.goal = roam(game, one, me, world, random, true);
			one.roams = true;
			one.stuck = 0;
		} else if (!one.goal && !one.act) {
			// nobody in sight: after the nose, each from another side, so that the way out is cut off
			const smelled = findNearest({humans}, one, true);
			one.roams = !smelled;

			if (smelled) {
				const angle = game.turned.indexOf(one) * 2.4;
				const aside = Math.min(Rules.surround * scale, distance(one, smelled) * 0.5);
				one.goal = {x: smelled.x + Math.sin(angle) * aside, z: smelled.z + Math.cos(angle) * aside, left: 1.5};
			} else {
				one.goal = roam(game, one, me, world, random);
			}
		}

		if (one.goal && !one.roams && one.detour === 0 && one.pace < Stuck) {
			one.detour = 1 + random() * 1.5;
			one.drift = (random() < 0.5 ? -1 : 1) * (1 + random() * 0.9);
		}
	}

	one.walking = one.goal !== null;

	if (one.act) {
		const {act} = one;
		act.left -= seconds;
		turnTo(one, act.kind === 'look' ? act.way + Math.sin(act.left * 3) * 1.3 : act.way, seconds * 0.5);

		// the lunge of a bite, at the wall or the door
		if (act.kind === 'bang' && one.wait === 0 && act.left > 0.5) {
			one.wait = BitePause;
		}

		one.phase = (one.phase + seconds / 4) % 1;

		if (act.left <= 0) {
			one.act = undefined;
			one.goal = roam(game, one, me, world, random);
		}
	}

	if (one.goal) {
		one.goal.left -= seconds;
		turnTo(one, toward(one, one.goal) + (one.detour > 0 ? one.drift : 0), seconds);
		const speed = (one.goal.flank ? Tuning.chase.flankSpeed : one.goal.run ? Rules.turnedHunt :
			Rules.turnedSmell + (Rules.turnedHunt - Rules.turnedSmell) * (1 - game.humans.length / game.total)) *
			// the player is by the one it is after: he gets there first
			(me && !one.roams && distance(me, one.goal) < Tuning.game.packNear * scale ? Tuning.game.packSlow : 1);
		step(one, speed, world, seconds);
		one.phase = (one.phase + seconds * speed / 3) % 1;

		if (one.goal.left <= 0 || distance(one, one.goal) < 0.4 * scale) {
			one.goal = null;

			if (one.roams && isInDoorway(one, world)) {
				// on out of the way of whoever wants through
				one.goal = roam(game, one, me, world, random, true);
			} else if (one.roams && random() < 0.7) {
				startAct(one, me, world, random);
			}
		}
	}
}

/** May one of the others, with somebody in reach, bite in this step (#878) */
function helps(companions: Infection['companions'], seconds: number, random: () => number): boolean {
	return !companions || companions.spare >= 1 &&
		(companions.rate === Infinity || random() < 1 - Math.exp(-companions.rate * seconds));
}

/** One step of everybody. Those who were bitten in it */
export function updateInfection(
	game: Infection, me: Hunter | null, world: InfectionWorld, seconds: number, random: () => number = Math.random
): Turned[] {
	if (game.isOver || seconds <= 0) {
		return [];
	}

	const {scale} = world;
	const bitten: Turned[] = [];
	game.time += seconds;
	game.wait = Math.max(0, game.wait - seconds);
	const threats: Threat[] = game.turned.filter(one => one.rising <= 0).map(one => (
		{x: one.x, z: one.z, stands: one.stands, speed: one.walking ? one.pace : 0}
	));

	if (me) {
		threats.push(me);
		const crumbs = game.crumbs ??= [];

		if (crumbs.length === 0 || distance(crumbs[crumbs.length - 1], me) > 3 * scale) {
			crumbs.push({x: me.x, z: me.z});
			crumbs.splice(0, crumbs.length - 40);
		}
	}

	for (const human of game.humans.filter(one => !one.held)) {
		// nor does the one for the first bite run from the others (#918)
		stepHuman(game, human, game.first && human.easy ? threats.filter(threat => threat === me) : threats, world, seconds, random);
	}

	for (const one of [...game.turned]) {
		stepTurned(game, one, me, world, seconds, random);

		if (game.first || one.rising > 0 || one.wait > 0 || one.y !== undefined) {
			continue;
		}

		const caught = game.humans.find(human => human.held !== 'hidden' && human.held !== 'down' &&
			// the last bite is the player's (#855)
			!(me && distance(me, human) < Tuning.game.packLeaveBite * scale && isSameStorey(me, human, scale)) && isSameStorey(one, human, scale) && distance(human, one) <= Rules.turnedBite * scale && world.canSee(one, human));

		if (caught && helps(game.companions, seconds, random)) {
			if (game.companions) {
				game.companions.spare--;
			}

			one.wait = BitePause;
			bitten.push(turnOver(game, caught, world, random));
		}
	}

	const standing = game.turned.filter(one => one.rising <= 0 && !one.trail);
	const before = standing.map(({x, z, stands}) => ({x, z, stands}));
	separate(standing, me, scale, Rules.turnedApart);
	standing.forEach((one, i) => {
		if (one.x !== before[i].x || one.z !== before[i].z) {
			const to = world.push(before[i], one.x, one.z, Body * scale);
			// shoved in under a roof: better on the spot, in the crowd, as with a step (#789)
			// indoors a shove is a small one, or it carries one through a piece of furniture
			const isShoved = (world.allows(to.x, to.z, before[i].stands) || !world.allows(before[i].x, before[i].z, before[i].stands)) &&
				!isSqueezed(before[i], to, world) && (before[i].stands === undefined || distance(before[i], to) < 0.1 * scale);
			Object.assign(one, isShoved ? to : before[i]);
			stand(one, world);

			// shoved a step up or down, the walls there may be in the way: better on the spot (#821)
			if (one.stands !== before[i].stands && !isClearAt(one, world)) {
				Object.assign(one, before[i]);
			}
		}
	});

	return bitten;
}

/** Everybody has turned, and the last one stands: it is over */
export function settle(game: Infection): boolean {
	if (!game.isOver && game.total > 0 && game.humans.length === 0 && game.turned.every(one => one.rising <= 0)) {
		game.isOver = true;
	}

	return game.isOver;
}

/** 「1:05」 */
export const formatSeconds = (seconds: number): string => (
	`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
);
