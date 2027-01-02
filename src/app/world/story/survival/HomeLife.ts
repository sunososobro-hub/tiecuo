// Life in the player's house in the survival story (#1148, W4): who knocks, the three choices, who eats there, and what is to be read
// about it. The rules are in lib/game/story/knocks.ts, the bodies in HomeScene.ts; the cards are CounterCard.ts
import {eat, isDead, Survivor, wantsFood} from "~/lib/game/hunger";
import type {Health} from "~/lib/game/health";
import {share} from "~/lib/game/ledger";
import {moveAtHome, Stash} from "~/lib/game/stash";
import {
	bring, choose, Choice, countLodgers, countSentAway, getArms, getPerson, getShutHours, getWaiting, getWho, Guest, Happened, hold, isBehindDoor, isCold, isLodger,
	isUpset, Knocks, letOut, passKnocks, Person, scareOff, shutIn, skipKnocks
} from "~/lib/game/story/knocks";
import {getDay, getDaySeconds, Story} from "~/lib/game/story/progress";
import type {Scenario} from "~/lib/game/story/scenario";
import {fillAll, getNoteDays, getNotePosts, KnockWords, Mood, pick, Post, Words} from "~/lib/game/story/words";
import type {CardView} from "./CounterCard";
import HomeScene, {HomePlace, HouseBody} from "./HomeScene";

/** Metres: to talk through the front door, through the inner one, to somebody in the room, and to use what is put away */
const DoorReach = 4.4;
const RoomReach = 2.8;
const TalkReach = 1.7;
const StashReach = 1.9;
/** Metres from the middle of the house: a knock is heard */
const HomeReach = 13;
/** 估：沒人應門的時候，隔幾秒再敲一次 */
const KnockAgain = 9;
/** 估：變之前這幾成的時間講話就不對勁了；沒事的人也有幾成聽起來一樣 */
const FadingShare = 0.35;
const TiredShare = 0.3;
const NeighbourEvery = 0.3;
/** Seconds until somebody behind a neighbour's door has made up their mind */
const AnswerAfter = 1.3;

export interface HomeLifePlace extends HomePlace {
	/** A name that fits the body */
	nameOf(id: string, look: number): string;
	/** A house of somebody else whose shut door one stands at: whether anybody is in */
	findNeighbour(x: number, z: number): {id: string; isIn: boolean} | null;
	/** The nearest shop that still has something, told as the way to it; null when there is none */
	findShop(): string | null;
	say(text: string, who?: string): void;
	/** After whatever is being said right now */
	report(text: string): void;
	save(): void;
	/** Of the story: it settles who comes */
	getSeed(): number;
}

/** What is asked of the player and the house in this frame */
export interface HomeNow {
	x: number;
	z: number;
	/** Height of the feet; null when not on foot */
	feet: number | null;
	scale: number;
	seconds: number;
	survivor: Survivor;
	health: Health;
	/** 1 is whole (#543) */
	hp: number;
	stash: Stash;
	/** Those in the house have missed a meal */
	isHungry: boolean;
	/** Meals in the boots of cars (W8) */
	carried?: number;
	useHome(): void;
}

export default class HomeLife {
	public readonly scene: HomeScene;
	private readonly words: KnockWords;
	/** Seconds until the next knock is heard */
	private knockWait: number = 0;
	private neighbourWait: number = 0;
	private neighbour: {id: string; isIn: boolean} = null;
	private answer: {left: number; text: string} = null;
	private met: number = 0;
	/** The last card was only about hunger: whatever else is right there comes first */
	public isMinor: boolean = false;

	public constructor(
		private readonly scenario: Scenario, private readonly allWords: Words, private readonly area: string,
		private readonly place: HomeLifePlace, public knocks: Knocks
	) {
		this.words = allWords.knock;
		this.scene = new HomeScene(scenario, place);
	}

	public get bodies(): HouseBody[] {
		return this.scene.bodies;
	}

	/** The middle of the player's house, map units */
	public get middle(): {x: number; z: number} {
		return this.scene.middle;
	}

	public get houseId(): number | null {
		return this.scene.houseId;
	}

	public get isFrontShut(): boolean {
		return this.scene.isFrontShut;
	}

	public isInside(x: number, z: number): boolean {
		return this.scene.isInside(x, z);
	}

	/** Where the bags of what is put away stand, and the floor there */
	public get stash(): {x: number; y: number; z: number} | null {
		const {stash, floorHeight} = this.scene;

		return stash && {...stash, y: floorHeight};
	}

	/** Mouths to feed besides the player's */
	public get lodgers(): number {
		return countLodgers(this.knocks);
	}

	/** What was written about those who came, as posts and the days they came */
	public getPosts(): {posts: Post[]; days: Record<string, number>} {
		const {notes} = this.knocks;

		return {posts: getNotePosts(this.allWords, notes, id => this.nameOf(id)), days: getNoteDays(notes)};
	}

	/** Another day was asked for (?debug) */
	public jump(story: Story): void {
		this.knocks = skipKnocks(this.scenario, story, this.area);
		this.scene.clear();
	}

	/** What somebody who came to the door is called */
	public nameOf(id: string): string {
		const who = getWho(this.place.getSeed(), id);

		return this.place.nameOf(who, this.place.lookOf(who));
	}

	/** Every time the clock of the story has moved on, wherever the player is. True when there is something new on the phone */
	public pass(story: Story, x: number, z: number, scale: number, survivor: Survivor, stash: Stash): boolean {
		if (isDead(survivor)) {
			return false;
		}

		const {middle} = this.scene;
		const isHome = Math.hypot(x - middle.x, z - middle.z) < HomeReach * scale;
		const written = this.knocks.notes.length;

		for (const one of passKnocks(this.scenario, story, this.area, this.knocks, isHome)) {
			this.tell(one, isHome, stash);
		}

		return this.knocks.notes.length > written;
	}

	private tell(one: Happened, isHome: boolean, stash: Stash): void {
		const {news} = this.words;
		const {guest} = one;
		const name = this.nameOf(guest.id);

		switch (one.news) {
			case 'knocks':
				this.knockWait = 0;
				break;
			case 'left':
				if (isHome) {
					this.place.report(pick(this.words.replies.left, 0));
				}

				break;
			case 'turned':
				if (isHome) {
					this.place.report(guest.isShut ? news.turnedShut : news.turned);
				}

				break;
			case 'fled':
				if (isHome) {
					this.place.report(fillAll(news.fled, {name}));
				}

				break;
			case 'fetched':
				bring(stash, one, this.scenario);
				this.place.report(fillAll(news[one.goods], {name, n: this.scenario.outbreak.knock.fetch}));
				break;
			case 'tip': {
				const shop = this.place.findShop();
				this.place.report(fillAll(shop ? news.tip : news.tipNone, {name, shop: shop ?? ''}));
				break;
			}
			default:
		}

		this.place.save();
	}

	/** Every frame one is there */
	public update({x, z, scale, seconds}: HomeNow, story: Story): void {
		const day = getDay(story);

		for (const guest of this.scene.update(x, z, seconds, this.knocks.guests, story.seed)) {
			guest.state = 'down';
			guest.since = day;
			this.place.save();
		}

		const waiting = getWaiting(this.knocks);
		const isNear = Math.hypot(x - this.middle.x, z - this.middle.z) < HomeReach * scale;

		if (waiting && this.scene.find(waiting.id) && !this.scene.isAtDoor(waiting.id)) {
			// still on the way from the road: that is not time spent at the door (W7)
			hold(waiting, seconds, getDaySeconds(this.scenario));
		} else if (waiting && isNear && this.scene.find(waiting.id)) {
			this.knockWait -= seconds;

			if (this.knockWait <= 0 && waiting.asked === 0) {
				this.knockWait = KnockAgain;
				this.place.playAt('door_knock', this.scene.door.x, this.scene.door.z, 1);
				this.place.say(this.words.heard);
			}
		}

		if (this.answer) {
			this.answer.left -= seconds;

			if (this.answer.left <= 0) {
				this.place.say(this.answer.text);
				this.answer = null;
			}
		}
	}

	/** One of the dead near the door: whoever waits there runs (W5) */
	public scareVisitor(day: number): void {
		const waiting = getWaiting(this.knocks);

		if (waiting) {
			this.scene.scare(waiting.id);
			scareOff(waiting, day);
			this.place.report(this.words.scared);
			this.place.save();
		}
	}

	/** What is heard of those who ran when the door gave way (W5) */
	public tellFled(guests: Guest[]): void {
		for (const {id} of guests) {
			this.place.report(fillAll(this.words.news.fled, {name: this.nameOf(id)}));
		}
	}

	/** On the ground floor or before it, and not from upstairs */
	public isDownstairs(feet: number | null, scale: number): boolean {
		const floor = this.scene.floorHeight;

		return feet !== null && floor !== null && Math.abs(feet - floor) < 1.2 * scale;
	}

	/** What there is to read and to press right here; null when there is nothing of the house */
	public describe(now: HomeNow, story: Story, mood: (id: string) => Mood): CardView | null {
		const {x, z, feet, scale} = now;
		const isDownstairs = this.isDownstairs(feet, scale);
		const isAt = (spot: {x: number; z: number} | null, reach: number): boolean => (
			isDownstairs && spot !== null && Math.hypot(spot.x - x, spot.z - z) < reach * scale
		);
		const waiting = getWaiting(this.knocks);
		this.isMinor = false;

		if (waiting && this.scene.isAtDoor(waiting.id)) {
			if (isAt(this.scene.door, DoorReach)) {
				hold(waiting, now.seconds, getDaySeconds(this.scenario));

				return this.describeVisitor(waiting, story);
			}

			if (Math.hypot(this.middle.x - x, this.middle.z - z) < HomeReach * scale) {
				return {title: this.words.heard, aside: '', note: this.words.goSee, buttons: []};
			}
		}

		const kept = this.knocks.guests.find(isBehindDoor);

		if (kept && isAt(this.scene.innerDoor, RoomReach)) {
			return this.describeRoom(kept, story);
		}

		// not through the door from the arcade
		if (isAt(this.scene.stash, StashReach) && this.scene.isInside(x, z)) {
			return this.describeStash(now);
		}

		const lodger = !kept && this.knocks.guests.find(guest => guest.state === 'livesHere' && isAt(this.scene.find(guest.id), TalkReach));

		if (lodger) {
			return {title: this.nameOf(lodger.id), aside: '', note: '', buttons: [{
				key: 'T', title: this.words.room.shut[0], note: this.words.room.shut[1], run: (): void => {
					shutIn(lodger, getDay(story));
					this.place.save();
				}
			}]};
		}

		const neighbour = this.describeNeighbour(now, mood);

		if (neighbour) {
			return neighbour;
		}

		this.isMinor = true;

		return this.describeHunger(now);
	}

	private getSeen({signs, draw}: Person, id: string, seed: number): string {
		const {seen} = this.words;
		const {kind, cover} = getArms(getPerson(this.scenario, seed, id), seed, id);
		const list = [
			...(['cough', 'sweat', 'hideArm'] as const).filter(sign => signs.includes(sign)).map(sign => pick(seen[sign], draw)),
			...(cover === 'open' && kind === 'cut' ? [pick(seen.cut, draw)] : [])
		];

		return `${(list.length ? list : [pick(seen.none, draw)]).join('。')}。`;
	}

	private describeVisitor(guest: Guest, story: Story): CardView {
		const {buttons, stories, replies, title} = this.words;
		const person = getPerson(this.scenario, story.seed, guest.id);
		const {plea, asks} = pick(stories, person.draw);
		const name = this.nameOf(guest.id);
		const isTaken = this.knocks.guests.some(isBehindDoor);
		const decide = (choice: Choice, reply: 'letIn' | 'shutIn' | 'sendAway') => (): void => {
			choose(guest, choice, getDay(story));
			this.place.say(pick(replies[reply], share(`${guest.id} ${story.seed} reply`)), name);
			this.place.save();
		};

		if (guest.asked === 0) {
			guest.asked = 1;
			this.place.say(plea, name);
		}

		// the plea counts as the first
		const next = guest.asked - 1;
		const ask = asks[next];

		return {
			title, aside: name, lead: this.getSeen(person, guest.id, story.seed), note: '', isSplit: true,
			buttons: [
				{key: 'Y', title: buttons.letIn[0], note: buttons.letIn[1], run: decide('livesHere', 'letIn')},
				{key: 'T', title: buttons.shutIn[0], note: isTaken ? this.words.full : buttons.shutIn[1], run: isTaken ? null : decide('shutIn', 'shutIn')},
				{key: 'B', title: buttons.sendAway[0], note: buttons.sendAway[1], run: decide('sentAway', 'sendAway')},
				{
					key: 'J', title: ask ? ask.ask : buttons.ask[0], note: ask ? fillAll(buttons.ask[1], {n: asks.length - next}) : '',
					run: ask ? (): void => {
						guest.asked++;
						this.place.say(person.signs.includes('slip') && person.slipAt === next ? ask.slip : ask.ok, name);
					} : null
				}
			]
		};
	}

	private describeRoom(guest: Guest, story: Story): CardView {
		const {room, inside} = this.words;
		const day = getDay(story);
		const name = this.nameOf(guest.id);
		const hours = getShutHours(guest, day);
		const [h, m] = [Math.floor(hours), Math.floor(hours % 1 * 60 / 5) * 5];
		const time = fillAll(room.time[h > 0 ? 0 : 1], {h, m});
		const isTurned = guest.state === 'turned';
		const [title, note] = isTurned ? room.openTurned : room.open;

		return {
			title: room.title, aside: fillAll(room.since, {name, time}), lead: isTurned ? room.banging : room.calm, note: '',
			buttons: [
				{key: 'Y', title, note, run: (): void => {
					const isLong = isUpset(this.scenario, guest, day);
					letOut(guest, day);
					this.scene.openInner();

					if (!isTurned) {
						this.place.say(pick(isLong ? inside.upset : inside.freed, share(`${guest.id} freed`)), name);
					}

					this.place.save();
				}},
				{key: 'J', title: room.ask[0], note: room.ask[1], run: isTurned ? null : (): void => {
					this.place.say(this.getAnswer(guest, story), name);
				}}
			]
		};
	}

	/** Near the end they do not sound well; some of those who only are tired do not either */
	private isFading(guest: Guest, story: Story): boolean {
		const {turnsIn} = getPerson(this.scenario, story.seed, guest.id);
		const hours = (getDay(story) - guest.came) * 24;

		return turnsIn === null ? share(`${guest.id} ${Math.floor(hours / 3)} tired`) < TiredShare : hours > turnsIn * (1 - FadingShare);
	}

	private getAnswer(guest: Guest, story: Story): string {
		const {answers} = this.words.room;
		const lines = this.isFading(guest, story) ? answers.unwell : isUpset(this.scenario, guest, getDay(story)) ? answers.long : answers.well;

		return lines[this.met++ % lines.length];
	}

	/** What one of those in the house says to whoever stands before them; null when nobody does */
	public talk(x: number, z: number, scale: number, story: Story, isHungry: boolean): {who: string; text: string} | null {
		const guest = this.knocks.guests.find(one => {
			const body = one.state === 'livesHere' && this.scene.find(one.id);

			return body && !body.walking && Math.hypot(body.x - x, body.z - z) < TalkReach * scale;
		});

		if (!guest) {
			return null;
		}

		const {inside} = this.words;
		const lines = isHungry ? inside.hungry : this.isFading(guest, story) ? inside.unwell : inside.well;

		return {who: this.nameOf(guest.id), text: lines[this.met++ % lines.length]};
	}

	private describeStash(now: HomeNow): CardView {
		const {home} = this.words;
		const {survivor, health, stash, isHungry} = now;
		const move = moveAtHome(stash, survivor, health);
		const meals = survivor.meals + Math.floor(stash.meals);
		const [store, take] = [home.store, home.take];

		return {
			title: home.title, aside: fillAll(home.stash, {meals: Math.floor(stash.meals), water: stash.water, medicine: stash.medicine}),
			note: isHungry ? home.nothing : this.lodgers > 0 ? fillAll(home.mouths, {n: this.lodgers + 1}) : '',
			buttons: [
				this.getEating(now, meals),
				...move ? [{key: 'H', title: (move === 'store' ? store : take)[0], note: (move === 'store' ? store : take)[1], isDocked: true, run: now.useHome}] : []
			]
		};
	}

	/** The key G is the dock's own: it is there on every place */
	private getEating(now: HomeNow, meals: number): CardView['buttons'][0] {
		const {eat: [title, note]} = this.words.home;
		// not one that would go to waste
		const canEat = meals >= 1 && now.survivor.food <= 0.8;

		return {key: 'G', title, note: fillAll(note, {n: meals}), isDocked: true, run: canEat ? (): void => {
			this.eat(now);
		} : null};
	}

	/** Out of the bag, or at home of what is put away. True when there was something */
	public eat({survivor, stash, x, z}: Pick<HomeNow, 'survivor' | 'stash' | 'x' | 'z'>): boolean {
		if (survivor.meals < 1 && stash.meals >= 1 && this.scene.isInside(x, z)) {
			stash.meals--;
			survivor.meals++;
		}

		return eat(survivor);
	}

	/** Nothing of the house near: only when one is hungry */
	private describeHunger(now: HomeNow): CardView | null {
		const {survivor, stash, x, z} = now;
		const {home} = this.words;
		const meals = survivor.meals + (this.scene.isInside(x, z) ? Math.floor(stash.meals) : 0);

		if (isDead(survivor) || !(wantsFood({...survivor, meals: 1}))) {
			return null;
		}

		if (meals >= 1) {
			return {title: home.hungry, aside: '', note: '', buttons: [this.getEating(now, meals)]};
		}

		return survivor.food < 0.25 ? {title: home.hungry, aside: '', note: stash.meals >= 1 ? home.hungryNote : (now.carried ?? 0) >= 1 ? home.inTrunk : home.none, buttons: []} : null;
	}

	/** Somebody else's shut door: whoever bleeds is not let in (W4), and neither is anybody else by now */
	private describeNeighbour({x, z, seconds, hp, health}: HomeNow, mood: (id: string) => Mood): CardView | null {
		this.neighbourWait -= seconds;

		if (this.neighbourWait <= 0) {
			this.neighbourWait = NeighbourEvery;
			this.neighbour = this.place.findNeighbour(x, z);
		}

		const {neighbour} = this;

		if (!neighbour) {
			return null;
		}

		const {title, knock, hurt, calm, afraid, nobody} = this.words.neighbour;

		return {title, aside: '', note: '', buttons: [{key: 'J', title: knock[0], note: knock[1], run: this.answer ? null : (): void => {
			const feeling = mood(neighbour.id);
			const lines = hp < 1 || health.wound !== 'none' ? hurt : feeling === 'unheard' || feeling === 'unsure' ? calm : afraid;

			this.place.playAt('door_knock', x, z, 0.8);
			this.answer = {left: AnswerAfter, text: neighbour.isIn ? lines[this.met++ % lines.length] : nobody};
		}}]};
	}

	/** What a neighbour in the street has to say about those who were sent away; null for one who does not hold it against the player */
	public getColdLine(id: string, story: Story, time: number): string | null {
		const {cold} = this.words;

		// every other time: they have other worries too
		return time % 2 === 0 && isCold(this.scenario, countSentAway(this.scenario, story.seed, this.knocks), id) ?
			cold[Math.floor(share(`${id} cold`) * cold.length + time / 2) % cold.length] : null;
	}

	/** Those who eat here, for whoever wants to know how many there are (W5, W7) */
	public get household(): Guest[] {
		return this.knocks.guests.filter(isLodger);
	}
}
