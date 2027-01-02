// The neighbourhood watch before the player's house in the survival story (#1148, W8): they come along the road, one of them talks at the
// front, the others stand behind with what they carry, and they go again. When, who and what is kept of it is in lib/game/story/patrol.ts
import {share} from "../../../../lib/game/ledger";
import {DoorAlong, getHouseFrame, HouseFrame, placeAtHouse, placeTowards} from "../../../../lib/game/story/house";
import {pickLooks} from "../../../../lib/game/story/looks";
import type {Footprint} from "../../../../lib/game/footprint";
import {pushOutOf} from "../../../../lib/game/story/jam";
import {
	Answer, answerPatrol, getMembers, getPatrolWay, getVisit, PatrolKept, sayLess, skipPatrol, Visit
} from "../../../../lib/game/story/patrol";
import {getDay, isDark, Story} from "../../../../lib/game/story/progress";
import type {Scenario} from "../../../../lib/game/story/scenario";
import type {LinePerson, Spot} from "../../../../lib/game/story/shopLine";
import {fillAll, PatrolWords} from "../../../../lib/game/story/words";
import type {Stash} from "../../../../lib/game/stash";
import type {CardView} from "./CounterCard";

const WalkSpeed = 1.25;
const StrideLength = 1.4;
const TurnSpeed = 5;
/** Metres from the front: there they are first seen, and there nobody looks after them any more */
const ComesFrom = 46;
const GoesTo = 52;
/** So near to the house the player has to be for them to come, and so far off they do not wait, metres */
const AtHome = 32;
const Lost = 95;
/** To the one who talks, metres: also from behind the shutter, which stays shut (`PatrolSpots`) */
const TalkReach = 5.6;
/** Somebody stands this wide, metres */
const Body = 0.35;
/** Days until they try again, when something came between */
const TryAgain = 0.05;
/** Before the front, and to the right as seen from the street, metres: the one who talks, then the others. Clear of the car and of the way to the door */
export const PatrolSpots: [number, number][] = [[1.5, DoorAlong], [2.9, DoorAlong + 1.3], [3.1, DoorAlong - 1.1], [4.3, DoorAlong + 0.3]];
/** Where the water is put down */
const PutDown: [number, number] = [1, DoorAlong + 0.9];

interface Member extends LinePerson {
	way: Spot[];
	/** Puts down what it carries at the end of its way, and then goes off */
	isCarrying: boolean;
}

export interface PatrolPlace {
	lookOf(id: string): number;
	nameOf(id: string, look: number): string;
	isInView(x: number, z: number): boolean;
	say(text: string, who?: string): void;
	report(text: string): void;
	save(): void;
}

export interface PatrolNow {
	x: number;
	z: number;
	scale: number;
	seconds: number;
	isOnFoot: boolean;
	/** Nobody else is at the door and none of the dead is near */
	isFree: boolean;
	/** What is put away at home */
	stash: Stash;
	/** Vehicles that stand about */
	blocks: readonly Footprint[];
}

export default class Patrol {
	private readonly frame: HouseFrame;
	private members: Member[] = [];
	private visit: Visit = null;
	private state: 'comes' | 'talks' | 'goes' = 'comes';
	/** Days they have stood there */
	private stood: number = 0;
	private before: number = null;
	private notBefore: number = 0;

	public constructor(
		private readonly scenario: Scenario, private readonly area: string, private readonly words: PatrolWords,
		private readonly place: PatrolPlace, public kept: PatrolKept
	) {
		this.frame = getHouseFrame(scenario.outbreak.home);
	}

	/** They take the places of as many of the crowd */
	public get people(): LinePerson[] {
		return this.members;
	}

	public clear(): void {
		this.members = [];
		this.visit = null;
		this.before = null;
	}

	/** Another day was asked for (?debug) */
	public jump(story: Story): void {
		this.clear();
		this.notBefore = 0;
		this.kept = skipPatrol(this.scenario, story, this.area);
	}

	private at([out, right]: [number, number]): Spot {
		return placeAtHouse(this.frame, out, right);
	}

	/** Every frame one is there */
	public update(now: PatrolNow, story: Story): void {
		const day = getDay(story);
		const passed = this.before === null ? 0 : Math.max(0, day - this.before);
		const away = Math.hypot(now.x - this.frame.x, now.z - this.frame.z) / now.scale;

		this.before = day;

		if (!this.visit) {
			if (away < AtHome && now.isOnFoot && now.isFree && day >= this.notBefore) {
				this.come(getVisit(this.scenario, story, this.area, this.kept), story, now);
			}

			return;
		}

		if (away > Lost) {
			this.clear();
			this.notBefore = day + TryAgain;
			return;
		}

		if (this.state !== 'goes' && (!now.isFree || this.state === 'comes' && isDark(this.scenario, day))) {
			// whatever it is that comes there, they do not wait for it
			this.leave(story);
			this.notBefore = day + TryAgain;
		}

		if (this.state === 'comes' && this.members.every(({way}) => !way.length)) {
			this.state = 'talks';
			this.stood = 0;
			this.place.say(this.words[this.visit].hello, this.leader);
		}

		if (this.state === 'talks') {
			this.stood += passed;

			// by dark they are all at home
			if (this.stood * 24 > this.scenario.outbreak.patrol.waitHours || isDark(this.scenario, day)) {
				this.place.say(this.words.nobody, this.leader);
				this.answer('ignored', story, now.stash);
			}
		}

		this.members = this.members.filter(one => this.move(one, now));

		if (!this.members.length) {
			this.clear();
		}
	}

	private get leader(): string {
		const [id] = getMembers(this.scenario, this.seed);

		return this.place.nameOf(id, this.place.lookOf(id));
	}

	private seed: number = 0;

	private come(visit: Visit | null, {seed}: Story, {scale}: PatrolNow): void {
		if (!visit) {
			return;
		}

		this.seed = seed;
		const {from} = this.scenario.outbreak.home;
		const first = from.indexOf(getPatrolWay(this.scenario, seed, visit));
		const sides = from.map((_, i) => from[(first + i) % from.length]);
		// from the other side when they would come out of nothing on this one
		const way = sides.find(side => {
			const {x, z} = placeTowards(this.frame, side, ComesFrom);

			return !this.place.isInView(x, z);
		}) ?? sides[0];

		this.visit = visit;
		this.state = 'comes';
		const ids = getMembers(this.scenario, seed);
		const looks = pickLooks(ids, this.place.lookOf);

		this.members = ids.map((id, i): Member => {
			const spot = this.at(PatrolSpots[i]);
			const start = placeTowards(this.frame, way, ComesFrom + Math.floor(i / 2) * 1.6);
			// two and two beside each other
			const aside = (i % 2 ? 0.55 : -0.55) * scale;

			return {
				id, look: looks[i], x: start.x + this.frame.fx * aside, z: start.z + this.frame.fz * aside,
				heading: Math.atan2(spot.x - start.x, spot.z - start.z), walking: true, phase: share(`${id} phase`), role: 'waits',
				hasBags: visit === 'help' && i > 0, next: 0, isCarrying: false, way: [this.at([7 + i * 0.4, PatrolSpots[i][1]]), spot]
			};
		});
		this.place.report(this.words[visit].comes);
	}

	private leave({seed}: Story): void {
		this.state = 'goes';
		const {from} = this.scenario.outbreak.home;
		const off = placeTowards(this.frame, from[Math.floor(share(`${seed} patrol ${this.visit} off`) * from.length)], GoesTo);

		for (const [i, one] of this.members.entries()) {
			one.way = one.isCarrying ? [this.at(PutDown), this.at([7, PutDown[1]]), off] : [this.at([7 + i * 0.4, PatrolSpots[i][1]]), off];
		}
	}

	private answer(answer: Answer, story: Story, stash: Stash): void {
		const {visit} = this;
		const {water} = this.scenario.outbreak.patrol;

		answerPatrol(this.scenario, this.kept, visit, answer, getDay(story), stash);

		if (answer === 'helped') {
			// it is the player's from here on, whatever becomes of those who carry it
			stash.water += water;
			this.members.forEach(one => one.isCarrying = one.hasBags);
			this.place.report(fillAll(this.words.carried, {n: water}));
		}

		this.leave(story);
		this.place.save();
	}

	/** What they want, and what one can say to it. Null: nobody asks */
	public describe({x, z, scale, stash}: Pick<PatrolNow, 'x' | 'z' | 'scale' | 'stash'>, story: Story): CardView | null {
		const [leader] = this.members;

		if (this.state !== 'talks' || !leader || Math.hypot(leader.x - x, leader.z - z) > TalkReach * scale) {
			return null;
		}

		const {title, help, ledger} = this.words;
		const goods = {meals: Math.floor(stash.meals), water: Math.floor(stash.water)};
		const say = (answer: Answer, reply: string) => (): void => {
			this.place.say(reply, this.leader);
			this.answer(answer, story, stash);
		};
		const words = this.visit === 'help' ? help : ledger;
		const numbers = this.visit === 'help' ? {n: this.scenario.outbreak.patrol.water} : goods;
		const options = this.visit === 'help' ?
			[['Y', 'helped', help.accept, numbers], ['B', 'declined', help.decline, numbers]] as const :
			[['Y', 'honest', ledger.honest, goods], ['T', 'less', ledger.less, sayLess(this.scenario, goods)], ['B', 'silent', ledger.silent, goods]] as const;

		return {
			title, aside: this.leader, lead: `「${words.ask}」`, note: '', isSplit: true,
			buttons: options.map(([key, answer, [text, note, reply], values]) => ({key, title: text, note: fillAll(note, {...values}), run: say(answer, reply)}))
		};
	}

	/** False when one is gone */
	private move(one: Member, {x, z, scale, seconds, blocks}: PatrolNow): boolean {
		const [next] = one.way;

		if (!next) {
			if (this.state === 'goes') {
				return false;
			}

			one.walking = false;
			one.phase = (one.phase + seconds / 4) % 1;
			Patrol.turn(one, Math.atan2(x - one.x, z - one.z), seconds);

			return true;
		}

		const [dx, dz] = [next.x - one.x, next.z - one.z];
		const left = Math.hypot(dx, dz);
		const step = Math.min(left, WalkSpeed * scale * seconds);

		one.walking = true;
		one.phase = (one.phase + WalkSpeed * seconds / StrideLength) % 1;

		if (left > 1e-6) {
			Patrol.turn(one, Math.atan2(dx, dz), seconds);
			const [px, pz] = [one.x + dx / left * step, one.z + dz / left * step];
			const to = pushOutOf(blocks, px, pz, Body, scale);
			// straight against the side of a car one goes along it
			const isHeld = Math.hypot(to.x - one.x, to.z - one.z) < step * 0.2;

			Object.assign(one, isHeld ? pushOutOf(blocks, to.x + dz / left * step, to.z - dx / left * step, Body, scale) : to);
		}

		if (left - step < 0.3 * scale) {
			one.way.shift();

			if (one.isCarrying) {
				one.isCarrying = one.hasBags = false;
			}
		}

		return true;
	}

	private static turn(one: Member, heading: number, seconds: number): void {
		const off = Math.atan2(Math.sin(heading - one.heading), Math.cos(heading - one.heading));

		one.heading += Math.sign(off) * Math.min(Math.abs(off), TurnSpeed * seconds);
	}
}
