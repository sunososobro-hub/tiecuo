// The survival story (#1148) in the running game: keeps how far it has come, and shows it on the phone, in what the
// neighbours say and at the shops. PeopleSystem has one only with `?story=survival`; the rules are in lib/game/story.
import '../../../../../partmoor/caption.js';
import Menu from "../../../menu/menuState";
import {Goods, ShopNames} from "../../../../lib/game/foraging";
import type {Health} from "../../../../lib/game/health";
import {isDead, Survivor} from "../../../../lib/game/hunger";
import {dayToTime, storyClock, timeToDay} from "../../../../lib/game/story/clock";
import {advanceStory, createStory, getDay, getEvents, Story} from "../../../../lib/game/story/progress";
import type {LinePerson, LineWish} from "../../../../lib/game/story/shopLine";
import {Bought, buyGoods, createBought, createSold, describeCounter, lookAtShops} from "../../../../lib/game/story/shopping";
import {getSurvival} from "../../../../lib/game/story/survival";
import {createKnocks} from "../../../../lib/game/story/knocks";
import {createStreet} from "../../../../lib/game/story/streetDead";
import {fillAll, getLine, getLineTalk, getWords, Mood, moodOf, Words} from "../../../../lib/game/story/words";
import type {Game} from "../../../../lib/game/save";
import type {Stash} from "../../../../lib/game/stash";
import {gameSupplies, getInitialSupplies, getSupplies, shopSite} from "../../../../lib/game/supplies";
import {distanceAndBearing, getPlaces, Place} from "../../../../lib/game/survival";
import type {Owned} from "../../../systems/RideSystem";
import CounterCard, {CardView} from "./CounterCard";
import getVideo from "./getVideo";
import HomeLife, {HomeLifePlace} from "./HomeLife";
import createPlaceKeeper from "./keepPlaces";
import Phone from "./Phone";
import ShopCrowd, {ShopCrowdPlace} from "./ShopCrowd";
import StreetDead, {StreetNow, StreetPlace} from "./StreetDead";
import Station, {StationNow, StationPlace} from "./Station";

/** The keys of the goods, as the other games have them */
const GoodsKeys: Record<Goods, string> = {water: 'Y', food: 'T', medicine: 'B'};

/** The player and the town in this frame */
export interface Here {
	x: number;
	z: number;
	lat: number;
	lon: number;
	/** Map units per metre */
	scale: number;
	seconds: number;
	survivor: Survivor;
	health: Health;
	driven: Owned | null;
	/** Height of the feet; null when not on foot */
	feet: number | null;
	/** 1 is whole (#543) */
	hp: number;
	stash: Stash;
	/** Those in the house have missed a meal */
	isHungry: boolean;
	useHome(): void;
}

/** What the parts of the story ask of the town; who is what and where a shop is, is answered here */
export type SurvivalPlace = ShopCrowdPlace & StationPlace & Omit<HomeLifePlace, 'findShop' | 'say' | 'report' | 'getSeed'> & Omit<StreetPlace, 'report' | 'isPhone'>;

/** So near to the middle of the house one sees its rooms and no others, metres */
const LampNear = 16;

const Bearings = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];

const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;

export default class SurvivalGame {
	public readonly scenario = getSurvival();
	/** How far it has come: getEvents, getBelievers and the others of lib/game/story/progress.ts read it */
	public progress: Story;
	/** The tank, and the cars before the filling station: RideSystem and StreetSystem read it */
	public readonly station: Station;
	private readonly words = getWords();
	private readonly read: string[] = [];
	private readonly phone: Phone;
	private readonly caption = Partmoor.createCaption({bottom: 64, paused: () => Menu.open});
	private readonly card = new CounterCard();
	private readonly shopCrowd: ShopCrowd;
	private readonly keepPlaces = createPlaceKeeper();
	/** The house, who comes there and who lives there (W4) */
	public readonly home: HomeLife;
	/** The dead out there, the lamp and the front door (W5) */
	public readonly street: StreetDead;
	/** With what the neighbours wrote about those who came: Phone reads it anew each time */
	private readonly phoneWords: Words;
	private at: {lat: number; lon: number} = null;
	private bought: Bought;
	/** How often each neighbour has been met, and how much was heard at the shops */
	private readonly met: Map<string, number> = new Map();
	private heard: number = 0;
	private step: number = -1;
	/** The day asked for has not been reached yet (?debug) */
	private toJump: boolean = false;
	/** What goes on where the player lives */
	private events: string[] = [];

	public constructor(place: SurvivalPlace, saved?: Game['survival'], seed: number = Math.floor(Math.random() * 2 ** 31)) {
		const {outbreak} = this.scenario;
		this.progress = saved?.progress ?? createStory(this.scenario, seed);
		this.bought = saved?.bought ?? createBought();
		this.read.push(...saved?.read ?? []);
		this.phoneWords = {...this.words, posts: [...this.words.posts]};
		this.phone = new Phone({
			words: this.phoneWords, read: this.read,
			stamp: (day): string => storyClock(this.scenario, dayToTime(this.scenario, day)),
			getVideo
		});
		this.home = new HomeLife(this.scenario, this.words, this.area, {
			...place,
			findShop: (): string | null => this.findShop(),
			getSeed: (): number => this.progress.seed,
			say: (text, who): void => {
				this.caption.say(text, who ? {who} : {});
			},
			report: (text): void => {
				this.caption.say(text, {wait: true});
			}
		}, saved?.knocks ?? createKnocks());
		this.street = new StreetDead(this.scenario, this.words, this.area, {
			...place, isPhone: isPhone(),
			report: (text): void => {
				this.caption.say(text, {wait: true});
			}
		}, this.home, saved?.street ?? createStreet());
		this.shopCrowd = new ShopCrowd(place);
		this.station = new Station(place, outbreak.fuel, this.words.fuel, saved?.tank ?? outbreak.fuel.start);
		gameSupplies.sold = createSold(outbreak, () => this.progress.areas[this.area].shelves);
	}

	/** Seconds of the game's clock at which a new one opens: sunrise of day 0 */
	public get start(): number {
		return dayToTime(this.scenario, 0);
	}

	/** Where the player lives, as an area of outbreak.json */
	public get area(): string {
		return this.scenario.outbreak.homeArea;
	}

	/** Those before a shop: drawn as the people of the crowd are */
	public get line(): LinePerson[] {
		return this.shopCrowd.people;
	}

	public clock(time: number): string {
		return storyClock(this.scenario, time);
	}

	/** The day as the clock says it, from 0 */
	public getToday(time: number): number {
		return Math.floor(timeToDay(this.scenario, time));
	}

	/** Every frame one is there */
	public update(time: number, isOnFoot: boolean, {x, z, scale, survivor, stash}: Pick<Here, 'x' | 'z' | 'scale' | 'survivor' | 'stash'>): void {
		advanceStory(this.scenario, this.progress, timeToDay(this.scenario, time));
		this.phone.show(isOnFoot);

		if (this.toJump) {
			this.toJump = false;
			this.home.jump(this.progress);
			this.street.jump(this.progress);
		}

		if (!isOnFoot) {
			this.leaveShops();
		}

		if (this.step !== this.progress.step) {
			this.step = this.progress.step;
			this.events = getEvents(this.scenario, this.progress, this.area).map(({id}) => id);
			this.home.pass(this.progress, x, z, scale, survivor, stash);

			if (!isDead(survivor)) {
				this.street.pass(this.progress);
			}

			this.ring();
		}
	}

	/** What has begun, and what the neighbours have written about those who came to the door */
	private ring(): void {
		const {posts, days} = this.home.getPosts();

		this.phoneWords.posts = [...this.words.posts, ...posts];
		this.phone.update({...this.progress.areas[this.area].begun, ...days});
	}

	/** The lamp of the house, where it hangs; null until the house is there. `isNear`: the rooms one sees are its own */
	public get lamp(): {x: number; z: number; floor: number; scale: number; isOn: boolean; isNear: boolean} | null {
		const {scene} = this.home;
		const {now, kept} = this.street;

		if (scene.floorHeight === null || !now) {
			return null;
		}

		const {scale} = scene.frame;

		return {
			...scene.lamp, floor: scene.floorHeight, scale, isOn: kept.isLampOn,
			isNear: Math.hypot(now.x - scene.middle.x, now.z - scene.middle.z) < LampNear * scale
		};
	}

	/** Every frame, before the dead take a step */
	public walkStreet(now: StreetNow): void {
		this.street.update(now, this.progress);
	}

	/** Every frame one walks or drives: the shops, those before them, and the filling station (W3) */
	public visit(here: Here): void {
		const {x, z, scale, seconds, survivor, driven, lat, lon} = here;
		const now = this.getStationNow();

		this.keepPlaces(lat, lon, seconds);
		this.shopCrowd.update(x, z, scale, seconds, id => this.getWish(id));
		this.station.update(x, z, scale, seconds, now, driven);
		this.at = {lat, lon};
		this.home.update(here, this.progress);
		this.card.show(isDead(survivor) ? null : this.describeHere(here, now));

		const {full, stash} = this.words.knock.home;

		if (driven) {
			const tank = this.station.getTank(driven);
			this.card.showTank(tank, this.words.fuel.tank, tank === 0 ? this.words.fuel.dry : '');
		} else {
			// on foot one's own tank: in this story one does get hungry (W4)
			const {meals, water, medicine} = here.stash;
			this.card.showTank(isDead(survivor) ? null : survivor.food, full, this.home.isInside(x, z) ?
				fillAll(stash, {meals: Math.floor(meals), water, medicine}) : '', true);
		}
	}

	private describeHere(here: Here, now: StationNow): CardView | null {
		const {x, z, scale, driven} = here;
		const attack = driven ? null : this.street.describeAttack(x, z);

		if (attack) {
			return attack;
		}

		const atHome = driven ? null : this.home.describe(here, this.progress, id => this.moodOf(id));
		// the lamp and a door to be mended come after everything but hunger
		const house = !driven && (!atHome || this.home.isMinor) ? this.street.describeHouse(x, z, this.home.isDownstairs(here.feet, scale)) : null;

		if (house) {
			return {...house, buttons: [...house.buttons, ...atHome?.buttons ?? []]};
		}

		// what is put away stands beside the door too
		const lamp = atHome && !atHome.isSplit && this.home.isDownstairs(here.feet, scale) ? this.street.getSwitchAt(x, z) : null;
		const home = lamp ? {...atHome, buttons: [...atHome.buttons, lamp]} : atHome;

		// at the door of a shop one can buy what there is against hunger
		return home && !this.home.isMinor ? home : !driven && this.describeShop(here) || this.station.describe(x, z, scale, now, driven) || home;
	}

	/** 「南邊 80 公尺的超市」: the nearest one known that still has something */
	private findShop(): string | null {
		const {lat, lon} = this.at ?? this.scenario.outbreak.home;
		const [found] = getPlaces().filter(place => ShopNames[place.shop] && SurvivalGame.isSelling(place))
			.map(place => ({place, ...distanceAndBearing(lat, lon, place.lat, place.lon)}))
			.sort((a, b) => a.distance - b.distance);

		return found ? `${Bearings[Math.round(found.bearing / 45) % 8]}邊 ${Math.round(found.distance / 10) * 10} 公尺的${ShopNames[found.place.shop]}` : null;
	}

	private getStationNow(): StationNow {
		const {cars, phoneCars} = this.scenario.outbreak.queue;

		return {hasQueue: this.has('fuelQueue'), isGone: this.has('fuelGone'), most: isPhone() ? phoneCars : cars};
	}

	private has(event: string): boolean {
		return this.events.includes(event);
	}

	/** Who is to be seen before the shop with this number on the map; null when it sells nothing */
	private getWish(id: number): LineWish | null {
		const place = getPlaces().find(one => one.id === id && one.shop);

		if (!place) {
			return null;
		}

		const {people, phonePeople} = this.scenario.outbreak.queue;
		const most = isPhone() ? phonePeople : people;
		// in the dark nobody stands in line any more once there is something in the street (W5)
		const share = this.street.isHomeBound('panics') ? 0 : this.has('panicBuying') ? 1 : this.has('hoarding') ? 0.6 : 0;
		const isSelling = SurvivalGame.isSelling(place);

		return {people: isSelling ? Math.round(most * share) : 0, isSelling, isQuarrel: this.has('queueFights')};
	}

	private static isSelling(place: Place): boolean {
		const site = shopSite(place);
		const [first, left] = [getInitialSupplies(site, gameSupplies.worldSeed), getSupplies(gameSupplies, site)];

		return (['meal', 'snack', 'drink', 'medicine'] as const).some(kind => first[kind] > 0 && left[kind] > 0);
	}

	private describeShop({lat, lon, survivor, health}: Here): CardView | null {
		const day = getDay(this.progress);
		const ration = this.has('rationing') ? this.scenario.outbreak.ration : null;
		const counter = lookAtShops(getPlaces(), gameSupplies, lat, lon, this.bought, day, ration);

		if (!counter) {
			return null;
		}

		const {title, bag, note, shelves} = describeCounter(counter, survivor, health, this.words.shop);

		return {
			title, aside: bag, note,
			buttons: shelves.map(({goods, label, note: seen, level, canTake}) => ({
				key: GoodsKeys[goods], title: label, note: seen, level,
				run: canTake ? (): void => {
					buyGoods(gameSupplies, counter, survivor, health, goods, this.bought, day);
				} : null
			}))
		};
	}

	/** What those before a shop say, when one is near enough. True when something was said */
	public overhear(x: number, z: number, scale: number): boolean {
		const talk = this.shopCrowd.isHeard(x, z, scale) ? getLineTalk(this.words, this.events, this.heard) : null;

		if (!talk) {
			return false;
		}

		this.heard++;
		this.caption.say(talk.text, {who: talk.who});

		return true;
	}

	/** One of those who live in the house, when one stands before them. True when something was said */
	public talkAtHome(x: number, z: number, scale: number, isHungry: boolean): boolean {
		const talk = this.home.talk(x, z, scale, this.progress, isHungry);

		if (talk) {
			this.caption.say(talk.text, {who: talk.who});
		}

		return talk !== null;
	}

	private leaveShops(): void {
		this.card.show(null);
		this.card.showTank(null, '', '');
		this.shopCrowd.clear();
		this.station.clear();
	}

	/** Nobody is there: behind the home page, or high above the town */
	public hide(): void {
		this.phone.show(false);
		this.caption.clear();
		this.leaveShops();
	}

	/** Another day (?debug): the story as it would have come there by itself */
	public jump(): void {
		this.progress = createStory(this.scenario, this.progress.seed);
		this.bought = createBought();
		this.toJump = true;
		this.step = -1;
		this.phone.restart();
		this.leaveShops();
	}

	/** To the day asked for, 0 at the first sunrise */
	public timeOf(day: number): number {
		return dayToTime(this.scenario, day);
	}

	public moodOf(id: string): Mood {
		return moodOf(this.scenario, this.progress, this.area, id);
	}

	/** Goes in now, and stays there until it is light (W5) */
	public isHomeBound(id: string | undefined): boolean {
		return id !== undefined && this.street.isHomeBound(this.moodOf(id));
	}

	/** Covers the face, keeps away from others and has both hands full */
	public isCareful(id: string | undefined): boolean {
		return id !== undefined && this.moodOf(id) === 'panics';
	}

	public talk(id: string, name: string): void {
		const time = this.met.get(id) ?? 0;

		this.met.set(id, time + 1);
		this.caption.say(this.home.getColdLine(id, this.progress, time) ?? getLine(this.words, id, this.moodOf(id), time), {who: name});
	}

	public write(driven: Owned | null): Game['survival'] {
		return {progress: this.progress, read: this.read, bought: this.bought, tank: this.station.getKept(driven), knocks: this.home.knocks, street: this.street.kept};
	}
}
