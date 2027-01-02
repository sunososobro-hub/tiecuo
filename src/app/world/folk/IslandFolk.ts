import Cast, {Eye, PeopleDetail} from "../people/Cast";
import {PhoneLike} from "../people/modelPeople";
import readPerson from "../people/readPerson";
import openPicture from "../openPicture";
import {Folk, FolkFile, getHour, getMost, getPlace, getReach, isOut, pickBody, planRound, Round} from "~/lib/scenery/folk";
import {IslandRise, IslandScale, toIsland, toMap} from "~/lib/scenery/island";
import type {Opened} from "../people/neighbour";
import type WalkCollision from "~/app/controls/WalkCollision";

/** What they need of the map they are on */
export interface FolkGround {
	/** In map units; null where no tile has come yet */
	getHeight(x: number, z: number): number | null;
	getCollision(): WalkCollision | null;
	say(line: string, name: string): void;
}

/** Meters from the middle of the town: who is nearer asks for the file, as the town itself does */
const AskWithin = 2700;
const RetryAfter = 30;
/** Nobody is shown farther away, meters */
const ShownWithin = PhoneLike ? 38 : 60;
/** How often it is looked who is near, seconds */
const LookEvery = 0.5;
/** Who is passed this close looks up, and may say something. Meters */
const NoticeWithin = 4;
const TalkPause = 7;
const CallSeconds = 5.5;
const SameAgainAfter = 25;
/** Of those who come and go not everybody talks to strangers: one in so many */
const TalksOneIn = 3;
/** Somebody in the way is waited for, so close and so long */
const WaitWithin = 1.2;
const WaitSeconds = 4;
/** How fast a walker turns into the next stretch of the way, shares of what is left in a second */
const TurnRate = 5;
/** Whoever is walked into is not there: one would look at them from the inside. Meters */
const Yield = 0.45;
/** Paving lies this little above or below where the file has somebody, hills a little more; what is farther is another floor. Meters */
const FloorReach = 0.45;
const GroundReach = 1.5;
/** With the eyes on what they do */
const Absorbed = ['kneel', 'kneelStill', 'toss', 'meditate', 'strike', 'chant', 'bow', 'burn'];

/** Somebody of the file, and what they are at */
interface Shown {
	folk: Folk;
	look: number;
	round: Round | null;
	/** Seconds on their way */
	time: number;
	waited: number;
	said: number;
	quietUntil: number;
	/** Behind a stall one waves while calling out */
	callsUntil: number;
	away: number;
	reach: ReturnType<typeof getReach>;
	place: {x: number; y: number; z: number; turn: number; isWalking: boolean};
}

/** In somebody's hands or on the head, for whoever draws it (three/folkThings.ts) */
export interface HeldThing {
	name: string;
	man: PartmoorMan;
	bones: PartmoorPerson['bones'];
}

/** From this site until the library has it (meshmoor#555); then it is one more line in `people/characters.ts` */
async function loadRobe(): Promise<Opened> {
	const response = await fetch('./reserved/town/monk_robe.glb');

	if (!response.ok) {
		throw new Error(String(response.status));
	}

	const person = readPerson(await response.arrayBuffer());

	return {person, bitmaps: await Promise.all(person.pictures.map(blob => openPicture(blob, {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}, 64)))};
}

/** The people of the island (#1194): only the nearest are there, all of them by the hour of the day */
export default class IslandFolk {
	/** Null until somebody is near the island */
	public file: FolkFile = null;
	private all: Shown[] = [];
	private near: Shown[] = [];
	private wait: number = 0;
	private lookIn: number = 0;
	private clock: number = 0;
	private talkWait: number = 0;
	private bodies: {sex: string; age: number}[] = [];
	public held: HeldThing[] = [];
	/** The player, in the island's own meters, and the hour there */
	public me: {x: number; z: number} = {x: Infinity, z: Infinity};
	/** Nobody says anything for now */
	public isHushed: boolean = false;
	private hour: number = 12;

	public constructor(private readonly ground: FolkGround) {}

	public getDistance(x: number, z: number): number {
		return Math.hypot(this.me.x - x, this.me.z - z);
	}

	public isHour(hours?: number[]): boolean {
		return isOut({hours}, this.hour);
	}

	private load(cast: Cast): void {
		this.wait = RetryAfter;
		loadRobe().then(robe => cast.robe = robe).catch(e => console.warn('The monks wear what everybody wears', e));
		fetch('./reserved/town/folk.json').then(async response => {
			if (!response.ok) {
				throw new Error(String(response.status));
			}

			this.file = await response.json();
			this.all = this.file.people.map(folk => ({
				folk, look: pickBody(folk.who, folk.seed, this.bodies), round: folk.line ? planRound(folk) : null, time: 0, waited: 0,
				said: folk.seed, quietUntil: 0, callsUntil: 0, away: Infinity, reach: getReach(folk), place: null
			}));

			for (const one of this.all) {
				one.time = (one.folk.start ?? 0) * (one.round?.seconds ?? 0);
			}
		}).catch(e => console.error('Nobody is on the island', e));
	}

	/** @param x, z of the player on the map. `height`: map units above the sea. `time`: milliseconds since 1970, of the sky */
	public update(cast: Cast, x: number, z: number, height: number, time: number, deltaTime: number): void {
		const me = toIsland(x, z);
		const up = height / IslandRise;

		this.held = [];
		this.me = me;
		this.hour = getHour(time);
		this.clock += deltaTime;
		this.wait -= deltaTime;

		if (Math.hypot(me.x, me.z) > AskWithin) {
			return;
		}

		if (!this.file) {
			this.bodies = cast.bodies;

			if (this.wait <= 0) {
				this.load(cast);
			}

			return;
		}

		this.lookIn -= deltaTime;

		if (this.lookIn <= 0) {
			this.lookIn = LookEvery;
			this.pickNear(me.x, me.z, up);
		}

		const eyes: Eye = {x, y: height, z};

		for (const one of this.near) {
			this.move(one, me.x, me.z, deltaTime);
			this.show(cast, one, eyes, Math.hypot(one.place.x - me.x, one.place.z - me.z), Math.abs(one.place.y - up));
		}

		this.talk(me.x, me.z, up, deltaTime);
	}

	private pickNear(x: number, z: number, up: number): void {
		const found: Shown[] = [];

		for (const one of this.all) {
			if (Math.hypot(one.reach.x - x, one.reach.z - z) > one.reach.radius + ShownWithin || !this.isHour(one.folk.hours)) {
				continue;
			}

			this.move(one, x, z, 0);
			one.away = Math.hypot(one.place.x - x, one.place.z - z, one.place.y - up);

			if (one.away < ShownWithin) {
				found.push(one);
			}
		}

		found.sort((a, b) => a.away - b.away);

		const most = getMost(PeopleDetail.near, PhoneLike);
		let crowd = 0;

		this.near = found.filter(({folk}) => !folk.crowd || crowd++ < most.crowd).slice(0, most.all);
	}

	private move(one: Shown, x: number, z: number, deltaTime: number): void {
		const {folk: {at}, round} = one;

		if (!round) {
			one.place ??= this.stand({x: at[0], y: at[1], z: at[2], turn: at[3], isWalking: false});
			return;
		}

		const last = one.place;
		const ahead = last?.isWalking && Math.hypot(x - last.x, z - last.z) < WaitWithin &&
			(x - last.x) * Math.sin(last.turn) + (z - last.z) * Math.cos(last.turn) > 0;

		// waits for a moment, then goes on: nobody gets stuck behind somebody who reads a board
		one.waited = ahead ? one.waited + deltaTime : 0;

		if (!ahead || one.waited > WaitSeconds) {
			one.time += deltaTime;
		}

		const place = getPlace(round, one.time);

		// around a corner in a few steps, not at once
		if (last && deltaTime > 0) {
			const off = Math.atan2(Math.sin(place.turn - last.turn), Math.cos(place.turn - last.turn));

			place.turn = last.turn + off * Math.min(1, deltaTime * TurnRate);
		}

		one.place = this.stand(place);
	}

	/** On what is really there: the paving or the ground a little above or below the height in the file */
	private stand(place: Shown['place']): Shown['place'] {
		const {x, z} = toMap(place.x, place.z);
		const feet = place.y * IslandRise;
		const floor = this.ground.getCollision()?.getFloorHeight(x, z, feet) ?? null;
		const ground = this.ground.getHeight(x, z);
		let y = feet;

		if (floor !== null && Math.abs(floor - feet) < FloorReach) {
			// whoever sits is higher than the floor by the cushion
			y = place.isWalking ? floor : Math.max(floor, feet);
		} else if (ground !== null && Math.abs(ground - feet) < GroundReach && (place.isWalking || ground > feet)) {
			y = ground;
		}

		return {...place, y: y / IslandRise};
	}

	private show(cast: Cast, one: Shown, eyes: Eye, away: number, above: number): void {
		const {folk, place, look} = one;

		if (away < Yield && above < 2) {
			return;
		}

		const {x, z} = toMap(place.x, place.z);
		const pose = place.isWalking ? folk.carry ?? null : folk.do === 'serve' && one.callsUntil > this.clock ? 'call' : folk.do ?? null;
		const man = cast.putFolk(folk, look, {wear: folk.wear, isBald: !!folk.bald}, {
			// the map turns what looked south to the west
			x, y: place.y * IslandRise, z, turn: place.turn - Math.PI / 2, scale: IslandScale * (folk.small ?? 1)
		}, pose, place.isWalking, (folk.round ? 0 : folk.start ?? 0), folk.shift ?? 0);

		man.look = away < NoticeWithin && above < 2 && !(pose && Absorbed.includes(pose)) ? eyes : null;

		for (const name of folk.holds ?? []) {
			this.held.push({name, man, bones: cast.getBones(look)});
		}
	}

	private talk(x: number, z: number, up: number, deltaTime: number): void {
		this.talkWait -= deltaTime;

		if (this.talkWait > 0 || this.isHushed) {
			return;
		}

		const speaker = this.near.filter(({folk, place, quietUntil}) => (
			folk.says && quietUntil < this.clock && Math.hypot(place.x - x, place.z - z) < NoticeWithin && Math.abs(place.y - up) < 2
		)).sort((a, b) => Number(!!a.folk.crowd) - Number(!!b.folk.crowd) || Math.hypot(a.place.x - x, a.place.z - z) - Math.hypot(b.place.x - x, b.place.z - z))[0];

		if (!speaker) {
			return;
		}

		const {folk} = speaker;
		const lines = typeof folk.says === 'string' ? this.file.lines[folk.says] : folk.says;

		speaker.quietUntil = this.clock + SameAgainAfter;
		speaker.said++;

		if (folk.crowd && speaker.said % TalksOneIn) {
			return;
		}

		speaker.callsUntil = this.clock + CallSeconds;

		// somebody with a name begins with their first line
		const turn = typeof folk.says === 'string' ? speaker.said : speaker.said - folk.seed - 1;

		this.ground.say(lines[turn % lines.length], folk.name ?? '');
		this.talkWait = TalkPause;
	}
}
