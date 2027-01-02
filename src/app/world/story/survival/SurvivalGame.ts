// The survival story (#1148) in the running game: keeps how far it has come, and shows it on the phone, in what the
// neighbours say and at the shops. PeopleSystem has one only with `?story=survival`; the rules are in lib/game/story.
import '../../../../../partmoor/caption.js';
import Menu from "../../../menu/menuState";
import {createOwnCar, getFootprint, Lane, place as placeVehicle, placeCar, Vehicle} from "../../../../lib/game/traffic";
import {Footprint, isOverlapping} from "../../../../lib/game/footprint";
import {Asking, createAsking, Plea, stepAsking} from "../../../../lib/game/giveWay";
import {Goods, ShopNames, ShopReach} from "../../../../lib/game/foraging";
import {share} from "../../../../lib/game/ledger";
import {getShopKind, ShopKindName} from "../../../../lib/game/shopKinds";
import {setOwnTuning, Tuning} from "../../../../lib/game/tuning";
import type {Waiting} from "../../../../lib/game/story/fuelLine";
import {getRoadKey, planJam} from "../../../../lib/game/story/jam";
import {
	drinkWater, getReceived, getShopFace, getShopLook, getThirst, hasPower, hasWater, isStillAbout, ShopFace, ShopLook
} from "../../../../lib/game/story/town";
import type {Health} from "../../../../lib/game/health";
import {isDead, Survivor} from "../../../../lib/game/hunger";
import {dayToTime, getStoryTuning, resumeTime, storyClock, timeToDay} from "../../../../lib/game/story/clock";
import weather from "../../weather/Weather";
import {getSky} from "../../../../lib/game/story/sky";
import {advanceStory, createStory, getDay, getDaySeconds, getEvents, getLightShare, getStage, isDark, Story} from "../../../../lib/game/story/progress";
import type {LinePerson, LineWish} from "../../../../lib/game/story/shopLine";
import {Bought, buyGoods, createBought, createSold, describeCounter, lookAtShops} from "../../../../lib/game/story/shopping";
import {countGoal, getGoal, GoalNow, GoalTarget, listGoals, passGoals} from "../../../../lib/game/story/goals";
import {getSurvival} from "../../../../lib/game/story/survival";
import {createKnocks, getWaiting} from "../../../../lib/game/story/knocks";
import {getEnding, isWonNow} from "../../../../lib/game/story/ending";
import {getHouseFrame, getParking} from "../../../../lib/game/story/house";
import {SleepNow, whyAwake, Woken} from "../../../../lib/game/story/sleep";
import {countTrunk, createTrunk, KeptCar} from "../../../../lib/game/story/trunk";
import {createStreet} from "../../../../lib/game/story/streetDead";
import {readRoadblock} from "../../../../lib/game/story/roadblock";
import {fillAll, getLine, getLineTalk, getWords, Mood, moodOf, Words} from "../../../../lib/game/story/words";
import type {Game, LeftCar} from "../../../../lib/game/save";
import type {Stash} from "../../../../lib/game/stash";
import {gameSupplies, getInitialSupplies, getSupplies, shopSite} from "../../../../lib/game/supplies";
import {distanceAndBearing, getPlaces, Place} from "../../../../lib/game/survival";
import MathUtils from "../../../../lib/math/MathUtils";
import type {Owned} from "../../../systems/RideSystem";
import CounterCard, {CardView} from "./CounterCard";
import getVideo from "./getVideo";
import GoalLine, {GoalView} from "./GoalLine";
import Guide from "./Guide";
import HomeLife, {HomeLifePlace} from "./HomeLife";
import createPlaceKeeper from "./keepPlaces";
import Phone from "./Phone";
import ShopCrowd, {ShopCrowdPlace} from "./ShopCrowd";
import StreetLife, {StreetLifeNow, StreetLifePlace} from "./StreetLife";
import StreetDead, {StreetNow, StreetPlace} from "./StreetDead";
import EndingCard from "./EndingCard";
import Patrol, {PatrolNow} from "./Patrol";
import Sleeper from "./Sleeper";
import Trunks, {TrunksPlace} from "./Trunks";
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
	/** Straight ahead, radians from north, clockwise: of the eyes, or of the car */
	bearing: number;
	useHome(): void;
}

/** What the parts of the story ask of the town; who is what and where a shop is, is answered here */
export type SurvivalPlace = {
	/** Every filling station the map is known to have around here */
	getStations(): {x: number; z: number}[];
	/** What one can lie down on in the player's house, and how high the floor is there (W8) */
	getBeds(): {x: number; z: number; floor: number}[];
	/** How hard the one that is driven is asked to go on or back, -1 to 1 (W9) */
	getThrottle(): number;
	/** A car would stand in deep water there, heading that way; null where the town is not there yet (W9) */
	isSunk(x: number, z: number, heading: number): boolean | null;
	/** A new game */
	restart(): void;
} & TrunksPlace & ShopCrowdPlace & StationPlace & StreetLifePlace & Omit<HomeLifePlace, 'findShop' | 'say' | 'report' | 'getSeed'> & Omit<StreetPlace, 'report' | 'isPhone'>;

/** So near to the middle of the house one sees its rooms and no others, metres */
const LampNear = 16;
/** From the player: farther off nobody sees whether the dead go round a car, metres */
const BlockReach = 90;

/** Metres: farther than the dead come from, and than the player is from the house meanwhile */
const HomeLand = 140;
/** Before and behind the roadblock no car is left standing, metres */
const ClearedRoad = 16;
/** Seconds between two looks at which cars stand around */
const JamEvery = 1;
/** Days: what began longer ago than this is not told any more, only known */
const ToldFor = 0.15;
/** Somebody without any water starves so many times as fast */
const Parched = 4;
const Thirsty = 0.5;

/** So many shops and filling stations, the nearest, are looked at for the shortest way (W9) */
const Nearest = 6;
/** Metres: a filling station of the map and the one that is drawn for it */
const SameStation = 60;

/** Metres: nearer than this no arrow is needed */
const Arrived = 15;
/** Seconds between two looks at what has been done, and where the next place is */
const GoalEvery = 0.5;

/** Share of a full stomach at which somebody who drives is told */
const VeryHungry = 0.25;
/** To lie down, metres: how near one stands to the bed; and how often it is looked for, seconds */
const BedReach = 1.9;
const BedEvery = 1;
/** None of the dead this near when somebody comes to the house by day, metres */
const DeadOff = 30;
/** Seconds the dead player is seen lying there before it is told how it went */
const EndAfter = 2.6;
/** Nobody comes out of nothing or goes into it before one's eyes nearer than this, metres */
const PopReach = 160;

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
	private readonly goalLine: GoalLine;
	/** Done so far */
	private readonly goals: string[];
	private goalWait: number = 0;
	private readonly targets: Partial<Record<GoalTarget, {x: number; z: number} | null>> = {};
	/** The maps, the way there, and what is known of the shops (W9) */
	public readonly guide: Guide;
	private readonly shopCrowd: ShopCrowd;
	private readonly keepPlaces = createPlaceKeeper();
	/** What comes by, lies there and is heard in the street (W6) */
	public readonly life: StreetLife;
	private homeShop: {x: number; z: number} = null;
	/** The house, who comes there and who lives there (W4) */
	public readonly home: HomeLife;
	/** The dead out there, the lamp and the front door (W5) */
	public readonly street: StreetDead;
	/** With what the neighbours wrote about those who came: Phone reads it anew each time */
	private readonly phoneWords: Words;
	private readonly place: SurvivalPlace;
	private at: {lat: number; lon: number} = null;
	private bought: Bought;
	/** How often each neighbour has been met, and how much was heard at the shops */
	private readonly met: Map<string, number> = new Map();
	private heard: number = 0;
	private step: number = -1;
	/** The day the weather on the screen is counted from, and the seconds of the game's clock now */
	private sky: number | null = null;
	private seconds: number = 0;
	/** The day asked for has not been reached yet (?debug) */
	private toJump: boolean = false;
	/** What goes on where the player lives */
	private events: string[] = [];
	/** How much one has drunk, 1 is enough: falls once the water is off (W6) */
	private water: number;
	/** The cars of those who fled */
	private jam: Waiting[] = [];
	private jamWait: number = 0;
	private readonly jamLines: Map<string, Waiting[]> = new Map();
	private readonly draws: WeakMap<Vehicle, number> = new WeakMap();
	/** Who of the traffic is there now, and how far each road is from the player's house, metres (W8) */
	private readonly about: WeakMap<Vehicle, boolean> = new WeakMap();
	private readonly fromHome: WeakMap<Lane, number> = new WeakMap();
	/** What is in the cars, the neighbourhood watch, sleeping and the end (W8) */
	public readonly trunks: Trunks;
	public readonly patrol: Patrol;
	private readonly sleeper: Sleeper;
	private readonly ending: EndingCard;
	/** The day on which it was won */
	private won: number | undefined;
	private deadFor: number = 0;
	private beds: {x: number; z: number; floor: number}[] = [];
	private bedWait: number = 0;
	/** Those kept with the game, until they stand in the street again */
	private cars: KeptCar[] | undefined;
	/** The light one carries is set for a town with power */
	private isLitTown: boolean = true;
	/** What stands in the way of the dead in this frame, see `walkStreet` */
	public blocks: Footprint[] = [];

	public constructor(place: SurvivalPlace, saved?: Game['survival'], seed: number = Math.floor(Math.random() * 2 ** 31)) {
		const {outbreak} = this.scenario;
		this.progress = saved?.progress ?? createStory(this.scenario, seed);
		this.bought = saved?.bought ?? createBought();
		this.read.push(...saved?.read ?? []);
		this.water = saved?.water ?? 1;
		this.goals = [...saved?.goals ?? []];
		this.goalLine = new GoalLine(this.words.goals);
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
		this.place = place;
		this.life = new StreetLife(place, outbreak.town, this.words.town, readRoadblock(saved?.roadblock));
		this.shopCrowd = new ShopCrowd(place);
		this.station = new Station(place, outbreak.fuel, this.words.fuel, saved?.tank ?? outbreak.fuel.start);
		this.guide = new Guide(
			outbreak.guide, this.words.guide, this.words.goals.distance, outbreak.home, this.home.scene.frame.scale,
			(x, z, heading) => place.isSunk(x, z, heading), {...saved?.known}
		);
		this.trunks = new Trunks(place, outbreak.trunk, this.words.trunk);
		this.cars = saved?.cars;
		this.won = saved?.won;
		this.sleeper = new Sleeper(this.scenario, this.words.sleep);
		this.ending = new EndingCard(this.words.ending, () => this.ending.hide(), () => place.restart());
		this.patrol = new Patrol(this.scenario, this.area, this.words.patrol, {
			...place,
			say: (text, who): void => {
				this.caption.say(text, who ? {who} : {});
			},
			report: (text): void => {
				this.caption.say(text, {wait: true});
			}
		}, saved?.patrol ?? {});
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

	private get begun(): Record<string, number> {
		return this.progress.areas[this.area].begun;
	}

	public get hasPower(): boolean {
		return hasPower(this.begun);
	}

	/** In the road, whoever is in them: before the filling station, and of those who flee */
	public get standing(): Waiting[] {
		return this.jam.length ? [...this.station.waiting, ...this.jam] : this.station.waiting;
	}

	/** Nobody sits in them any more */
	public get isJamLeft(): boolean {
		return this.begun.policeGone !== undefined;
	}

	/** Metres from the player's house to a road, the nearest of it */
	private getFromHome(lane: Lane): number {
		if (!this.fromHome.has(lane)) {
			const {x, z, scale} = getHouseFrame(this.scenario.outbreak.home);
			const {points} = lane.road;

			this.fromHome.set(lane, Math.min(...points.slice(1).map(([bx, bz], i) => {
				const [ax, az] = points[i];
				const [dx, dz] = [bx - ax, bz - az];
				const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

				return Math.hypot(ax + dx * t - x, az + dz * t - z) / scale;
			})));
		}

		return this.fromHome.get(lane);
	}

	/** Fewer and fewer drive, and few ever do on the roads out here where the player lives (W8) */
	public isAbout(lane: Lane, vehicle: Vehicle): boolean {
		const wanted = this.isWantedAbout(lane, vehicle);
		const is = this.about.get(vehicle) ?? wanted;

		if (is !== wanted && this.street.now) {
			const {x, z, scale} = this.street.now;
			const at = vehicle.type === 'car' ? placeCar(lane, vehicle, scale, false) : placeVehicle(lane, vehicle, scale, false);

			if (Math.hypot(at.x - x, at.z - z) < PopReach * scale && this.place.isInView(at.x, at.z)) {
				return is;
			}
		}

		this.about.set(vehicle, wanted);

		return wanted;
	}

	private isWantedAbout(lane: Lane, vehicle: Vehicle): boolean {
		if (this.begun.onlyDogs !== undefined) {
			return false;
		}

		if (!this.draws.has(vehicle)) {
			this.draws.set(vehicle, share(`${getRoadKey(lane)} ${lane.vehicles.indexOf(vehicle)} drives`));
		}

		const {home: {quiet}, town} = this.scenario.outbreak;
		const draw = this.draws.get(vehicle);

		// of those who drive at all: a road does not get busier again because it is out here
		return isStillAbout(town, getStage(this.scenario, this.progress).id, this.getFromHome(lane) < quiet.reach ? draw / Math.max(quiet.share, 1e-6) : draw);
	}

	private getFace(id: number, kind: ShopKindName): ShopFace {
		return getShopFace(this.scenario.outbreak.town, this.begun, getDay(this.progress), this.progress.seed, id, kind);
	}

	private getPlaceFace(place: Place): ShopFace {
		return this.getFace(place.id, getShopKind({shop: place.shop, amenity: place.shop}) ?? 'retail');
	}

	/** What is drawn of a shop now: StoreSystem asks for each of them */
	public getShopLook(id: number, kind: ShopKindName, model: string): ShopLook {
		const place = getPlaces().find(one => one.id === id && one.shop);

		return getShopLook(model, this.getFace(id, kind), place ? SurvivalGame.getLeft(place) : this.progress.areas[this.area].shelves);
	}

	/** Share of everything a shop had at first */
	private static getLeft(place: Place): number {
		const site = shopSite(place);
		const sum = (supplies: Record<string, number>): number => ['meal', 'snack', 'drink', 'medicine'].reduce((all, kind) => all + (supplies[kind] ?? 0), 0);

		return sum(getSupplies(gameSupplies, site)) / (sum(getInitialSupplies(site, gameSupplies.worldSeed)) || 1);
	}

	/** Those before a shop, and whoever else the story puts into the street: drawn as the people of the crowd are */
	public get line(): LinePerson[] {
		return [...this.shopCrowd.people, ...this.life.people, ...this.patrol.people];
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
		this.turnSky(time);

		if (this.toJump) {
			this.toJump = false;
			this.home.jump(this.progress);
			this.street.jump(this.progress);
			this.patrol.jump(this.progress);
		}

		if (!isOnFoot) {
			this.leaveShops();
		}

		if (this.step !== this.progress.step) {
			this.step = this.progress.step;
			this.events = getEvents(this.scenario, this.progress, this.area).map(({id}) => id);
			this.home.pass(this.progress, x, z, scale, survivor, stash);
			this.street.hasPower = this.hasPower;

			if (this.isLitTown !== this.hasPower) {
				this.isLitTown = this.hasPower;
				setOwnTuning(getStoryTuning(this.scenario, this.isLitTown));
			}

			if (!isDead(survivor)) {
				this.street.pass(this.progress);
			}

			this.ring();
		}
	}

	/** Blue sky at first, later grey with rain now and then (`weather` of outbreak.json). `?weather=` goes before it */
	private turnSky(time: number): void {
		this.seconds = time;

		const {plan, since} = getSky(this.scenario.outbreak.weather, getDay(this.progress));

		if (this.sky !== since && !weather.isAsked) {
			this.sky = since;
			weather.share(plan, this.progress.seed, () => this.seconds - dayToTime(this.scenario, since));
		}
	}

	/** What has begun, and what the neighbours have written about those who came to the door */
	private ring(): void {
		const {posts, days} = this.home.getPosts();

		this.phoneWords.posts = [...this.words.posts, ...posts];
		this.phone.update(getReceived({...this.begun, ...days}));
		this.tell();
	}

	/** From the radio, over the wall, or plain to see: once each (W6) */
	private tell(): void {
		for (const [event, text] of Object.entries(this.words.town.said)) {
			const key = `said ${event}`;

			if (this.begun[event] === undefined || this.read.includes(key)) {
				continue;
			}

			this.read.push(key);

			if (getDay(this.progress) - this.begun[event] < ToldFor) {
				this.caption.say(text, {wait: true});
			}
		}
	}

	/** Around the player's house: there they come from open country too (W7) */
	public isHomeLand(x: number, z: number): boolean {
		const {middle, scene: {frame}} = this.home;

		return Math.hypot(x - middle.x, z - middle.z) < HomeLand * frame.scale;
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
		const {scale} = now;
		const isNear = (at: {x: number; z: number}): boolean => Math.hypot(at.x - now.x, at.z - now.z) < BlockReach * scale;

		this.blocks = [
			...this.standing.filter(isNear).map(({vehicle, ...at}) => getFootprint(vehicle, at)),
			...this.place.getOwned().filter(({pose}) => isNear(pose) && !(now.car && Math.hypot(pose.x - now.car.x, pose.z - now.car.z) < 0.1))
				.map(({vehicle, pose}) => getFootprint(vehicle, pose)),
			...this.life.blocks.filter(isNear)
		];
		this.street.update(now, this.progress);
	}

	/** Every frame one walks or drives: the shops, those before them, and the filling station (W3) */
	public visit(here: Here): void {
		const {x, z, scale, seconds, survivor, driven, lat, lon} = here;
		const now = this.getStationNow();

		this.keepPlaces(lat, lon, seconds);
		this.keepJam(here);
		this.keepWater(here);
		this.shopCrowd.update(x, z, scale, seconds, id => this.getWish(id));
		this.station.update(x, z, scale, seconds, now, driven);
		this.at = {lat, lon};
		const street = this.getStreetNow(here);

		this.life.update(street);
		this.home.update(here, this.progress);
		this.street.rummage(here, seconds);
		const patrol = this.getPatrolNow(here);
		this.patrol.update(patrol, this.progress);
		this.passSleep(here);
		this.end(here);
		const isQuiet = isDead(survivor) || this.isStill;
		this.card.show(isQuiet ? null : this.describeBed(here, this.describeThirst(here, this.describeHere(here, now, street, patrol))));

		this.keepGoals(here);

		const {full, stash} = this.words.knock.home;

		this.warnHunger(here);
		this.askTheWay(here);

		if (driven) {
			const tank = this.station.getTank(driven);
			this.card.showTank(tank, this.words.fuel.tank, tank === 0 ? this.words.fuel.dry : '');
		} else {
			// on foot one's own tank: in this story one does get hungry (W4)
			const {meals, water, medicine} = here.stash;
			const notes = [
				...(hasWater(this.begun) ? [] : [fillAll(this.words.town.thirst.gauge, {n: Math.ceil(this.water * 100)})]),
				...(this.home.isInside(x, z) ? [fillAll(stash, {meals: Math.floor(meals), water, medicine})] : [])
			];
			this.card.showTank(isDead(survivor) ? null : survivor.food, full, notes.join('　'), true);
		}
	}

	/** At the wheel there is no card and the gauge is that of the tank: once one has to be told (W8) */
	private warnHunger({survivor: {food}, driven}: Here): void {
		const {hungry, hungryNote} = this.words.knock.home;

		if (driven && !this.isWarned && food > 0 && food < VeryHungry) {
			this.isWarned = true;
			this.caption.say(`${hungry}，${hungryNote}。`, {wait: true});
		} else if (food > VeryHungry * 1.5) {
			this.isWarned = false;
		}
	}

	private isWarned: boolean = false;
	private readonly asking: Asking = createAsking();
	/** Wedged in among the cars: those around let one through. StreetSystem reads it (W9) */
	public plea: Plea | null = null;

	/** Who pushes on for some seconds and does not get anywhere sounds the horn */
	private askTheWay({driven, seconds}: Here): void {
		const {giveWay: numbers} = this.scenario.outbreak.town;

		if (!driven) {
			Object.assign(this.asking, createAsking());
			this.plea = null;
			return;
		}

		const {x, z, heading, speed} = driven.pose;
		const throttle = this.place.getThrottle();

		if (stepAsking(this.asking, numbers, speed, throttle, seconds)) {
			this.place.playAt('horn', x, z, 0.9);
		}

		this.plea = this.asking.isAsking ? {x, z, heading: throttle < 0 ? heading + Math.PI : heading, reach: numbers.reach, aside: numbers.aside} : null;
	}

	/** What has been done, what comes next and the way there (W7) */
	private keepGoals(here: Here): void {
		const {x, z, scale, seconds, survivor, stash, driven, bearing} = here;
		const {goals: words} = this.words;
		const {goals} = this;

		if (isDead(survivor) || this.progress.over || this.isStill) {
			this.goalLine.show(null);
			this.guide.clear();
			return;
		}

		// not behind the loading screen, where it would run out unread
		if (!this.read.includes('intro') && !document.querySelector('.pm-load')) {
			this.read.push('intro');

			// who comes back to a game of before knows it already
			if (getDay(this.progress) < 0.5) {
				this.caption.say(words.intro, {seconds: 9});
			}
		}

		const day = getDay(this.progress);
		const isHome = this.home.isInside(x, z);
		const bought: GoalNow['bought'] = {};

		for (const shop of this.bought.day === Math.floor(day) ? Object.values(this.bought.shops) : []) {
			for (const [goods, count] of Object.entries(shop)) {
				bought[goods as Goods] = (bought[goods as Goods] ?? 0) + count;
			}
		}

		const away = (target: GoalTarget): number | null => {
			const at = this.targets[target];

			return at ? Math.hypot(at.x - x, at.z - z) / scale : null;
		};
		const trunk = this.trunks.total;
		const now: GoalNow = {
			hasPhone: this.phone.isUsed, away, bought, trunk: countTrunk(trunk), hasSlept: this.read.includes('slept'),
			have: {
				water: survivor.water + Math.floor(stash.water) + trunk.water, food: survivor.meals + Math.floor(stash.meals) + trunk.meals,
				medicine: here.health.medicine + Math.floor(stash.medicine) + trunk.medicine
			},
			isHome, isShut: isHome && this.home.isFrontShut && !(this.street.kept.isLampOn && this.hasPower),
			tank: this.station.getKept(driven),
			hasAnswered: this.home.knocks.guests.some(({state}) => state === 'livesHere' || state === 'shutIn' || state === 'sentAway')
		};

		this.goalWait -= seconds;

		if (this.goalWait <= 0) {
			this.goalWait = GoalEvery;
			this.findTargets(here);

			if (passGoals(this.scenario, this.progress, this.area, now, goals).length) {
				this.place.save();
			}
		}

		const goal = getGoal(this.scenario, this.progress, this.area, goals, driven !== null);
		const describe = (one: typeof goal): [string, string] => {
			const [text, note] = words.items[one.words ?? one.id];

			return [fillAll(text, countGoal(one, now)), note];
		};
		const at = goal?.target && !(goal.target === 'home' && isHome) ? this.targets[goal.target] : null;
		const {guide} = this;

		guide.goalText = goal ? describe(goal)[0] : '';
		guide.update({
			x, z, scale, seconds, bearing, isDriving: driven !== null, goal: at, next: this.targets.shop ?? null, home: this.targets.home,
			cars: this.place.getOwned().filter(owned => owned !== driven && (this.station.isOwn(owned) || !this.trunks.isEmpty(owned))).map(({pose}) => pose),
			hasSignal: this.begun.noSignal === undefined
		});

		const {way: lead, asks} = guide;
		let way: GoalView['way'] = null;

		if (lead && (asks || at)) {
			const isThere = (asks ? Math.hypot(asks.x - x, asks.z - z) / scale : away(goal.target)) < Arrived;

			way = isThere ? {turn: null, distance: words.here} : {turn: lead.turn, distance: guide.say(lead.metres)};
		}

		this.goalLine.show({
			text: asks ? fillAll(this.words.guide.to, {kind: this.words.guide.kinds[asks.kind]}) : goal ? describe(goal)[0] : words.none, way, isDriving: driven !== null,
			list: listGoals(this.scenario, this.progress, this.area, goals, driven !== null).map(({goal: one, state}) => {
				const [text, note] = describe(one);

				return {id: one.id, text, note, state};
			})
		});
	}

	/**
	 * The house; the shop and the filling station that are the shortest drive away, of those nothing is known against: that one is empty is
	 * found out there, not from the arrow (W9)
	 */
	private findTargets({x, z, lat, lon, scale}: Here): void {
		const {guide, targets} = this;

		this.lookAround({x, z, scale});
		targets.home = this.home.scene.door;

		const far = (at: {x: number; z: number}): number => Math.hypot(at.x - x, at.z - z);
		const shops = getPlaces().filter(({shop, id}) => ShopNames[shop] && !guide.isBad(id))
			.map(place => ({place, ...distanceAndBearing(lat, lon, place.lat, place.lon)})).sort((a, b) => a.distance - b.distance).slice(0, Nearest)
			.map(({place}) => MathUtils.degrees2meters(place.lat, place.lon)).map(at => ({x: at.x, z: at.y}));
		// those of the map, and where they are drawn once the town there has been built
		const drawn = this.place.getStations();
		const known = guide.stations.filter(one => guide.getNote(one) === null);
		const stations = (known.length ? known.map(one => drawn.find(at => Math.hypot(at.x - one.x, at.z - one.z) < SameStation * scale) ?? one) : drawn)
			.sort((a, b) => far(a) - far(b)).slice(0, Nearest);

		targets.shop = guide.pickNearest({x, z}, scale, shops, targets.shop ?? null);
		targets.station = guide.pickNearest({x, z}, scale, stations, targets.station ?? null);
	}

	/** Notes what one can see has become of the shops and filling stations around, and what the phone says */
	private lookAround({x, z, scale}: Pick<Here, 'x' | 'z' | 'scale'>): void {
		const {guide} = this;
		const isNear = (at: {x: number; z: number}): boolean => Math.hypot(at.x - x, at.z - z) < this.scenario.outbreak.guide.seenAt * scale;

		if (getReceived(this.begun).fuelGone !== undefined) {
			guide.hearOfFuel();
		}

		for (const place of getPlaces()) {
			const at = ShopNames[place.shop] && MathUtils.degrees2meters(place.lat, place.lon);

			if (at && isNear({x: at.x, z: at.y})) {
				guide.see(place.id, this.getPlaceFace(place) !== 'open' ? 'shut' : this.isSelling(place) ? null : 'empty');
			}
		}

		for (const station of guide.stations) {
			if (isNear(station)) {
				guide.see(station.id, this.begun.fuelGone === undefined ? null : 'dry');
			}
		}
	}

	private getStreetNow({x, z, scale, seconds, driven}: Pick<Here, 'x' | 'z' | 'scale' | 'seconds' | 'driven'>): StreetLifeNow {
		const day = getDay(this.progress);

		return {
			x, z, scale, seconds, isPhone: isPhone(), speed: driven ? Math.abs(driven.pose.speed) : null, day, light: getLightShare(this.scenario),
			isDark: isDark(this.scenario, day), stage: getStage(this.scenario, this.progress).id, begun: this.begun, seed: this.progress.seed,
			isLastNight: this.begun.silence !== undefined,
			standing: [
				...this.standing.map(({vehicle, ...at}) => getFootprint(vehicle, at)),
				...this.place.getOwned().filter(owned => owned !== driven).map(({vehicle, pose}) => getFootprint(vehicle, pose))
			],
			shop: this.life.roadblock ? null : this.getHomeShop(), home: this.home.middle,
			isPried: ({id, kind}) => this.getFace(id, kind) === 'pried',
			hasSeen: key => this.read.includes(key),
			see: (key): void => {
				this.read.push(key);
				this.place.save();
			},
			say: (text, who): void => {
				this.caption.say(text, who ? {who} : {});
			}
		};
	}

	/** Where one goes from home: the nearest shop on the map, once that is known */
	private getHomeShop(): {x: number; z: number} | null {
		if (!this.homeShop) {
			const {lat, lon} = this.scenario.outbreak.home;
			const [near] = getPlaces().filter(({shop}) => ShopNames[shop])
				.map(place => ({place, distance: distanceAndBearing(lat, lon, place.lat, place.lon).distance}))
				.sort((a, b) => a.distance - b.distance || a.place.id - b.place.id);

			if (near) {
				const {x, y} = MathUtils.degrees2meters(near.place.lat, near.place.lon);
				this.homeShop = {x, z: y};
			}
		}

		return this.homeShop;
	}

	/** Those who fled stand in the roads around, out of the way of what the player has parked */
	private keepJam({x, z, scale, seconds}: Here): void {
		this.jamWait -= seconds;

		if (this.jamWait > 0) {
			return;
		}

		this.jamWait = JamEvery;

		if (this.begun.exodus === undefined) {
			this.jam = [];
			return;
		}

		const {town} = this.scenario.outbreak;
		const own = this.place.getOwned().map(({vehicle, pose}) => getFootprint(vehicle, pose));

		this.jam = planJam(this.place.getLanes(), town, this.progress.seed, {x, z}, scale, isPhone() ? town.jam.phoneMost : town.jam.most, this.jamLines)
			// whoever put up the roadblock cleared the road before it
			.filter(({x: px, z: pz}) => !(this.life.roadblock && this.life.blocks.length && Math.hypot(px - this.life.roadblock.gap.x, pz - this.life.roadblock.gap.z) < ClearedRoad * scale))
			.filter(({vehicle, ...at}) => !own.some(other => isOverlapping(getFootprint(vehicle, at), other, scale, 0.5)));
	}

	/** Once the taps are dry one lives on what there is */
	private keepWater({seconds, survivor}: Here): void {
		const daySeconds = getDaySeconds(this.scenario);

		this.water = getThirst(this.scenario.outbreak.town, this.water, this.begun, seconds, daySeconds);

		if (this.water === 0 && !isDead(survivor)) {
			survivor.food = Math.max(0, survivor.food - Parched * seconds / (Tuning.game.daysWithoutFood * daySeconds));

			if (isDead(survivor)) {
				survivor.cause = 'thirst';
			}
		}
	}

	/** To drink stands on whatever card there is, and has one of its own when nothing else is to be read */
	private describeThirst({x, z, survivor, stash}: Here, card: CardView | null): CardView | null {
		const {town} = this.scenario.outbreak;
		const {title, none, drink} = this.words.town.thirst;
		const home = this.home.isInside(x, z) ? stash : null;
		const count = survivor.water + Math.floor(home?.water ?? 0);

		if (hasWater(this.begun) || isDead(survivor) || this.water > 1 - town.thirst.drink / 2 || card?.isSplit || card?.buttons.some(({key}) => key === 'Y')) {
			return card;
		}

		const button = {key: 'Y', title: drink[0], note: fillAll(drink[1], {n: count}), run: (): void => {
			this.water = drinkWater(town, this.water, survivor, home) ?? this.water;
		}};

		return card ? {...card, buttons: count ? [...card.buttons, button] : card.buttons} :
			this.water < Thirsty ? {title, aside: '', note: count ? '' : none, buttons: count ? [button] : []} : null;
	}

	private describeHere(here: Here, now: StationNow, street: StreetLifeNow, patrol: PatrolNow): CardView | null {
		const {x, z, scale, driven, survivor, health} = here;
		const attack = driven ? null : this.street.describeAttack(x, z);

		if (attack) {
			return attack;
		}

		const stopped = this.life.describe(street) ?? (driven ? null : this.patrol.describe(patrol, this.progress) ?? this.trunks.describe(x, z, scale, survivor, health));

		if (stopped) {
			return stopped;
		}

		const atHome = driven ? null : this.home.describe({...here, carried: this.trunks.total.meals}, this.progress, id => this.moodOf(id));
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

	/**
	 * Those that still have something, with the way there. The one nearest to home says on which side of the river they are wanted: one
	 * across it may be as near in a straight line, and is three times as far to drive (W8)
	 */
	private sortShops(lat: number, lon: number): {place: Place; distance: number; bearing: number}[] {
		const near = this.getHomeShop();
		const away = (place: Place): number => {
			const {x, y} = MathUtils.degrees2meters(place.lat, place.lon);

			return near ? Math.hypot(x - near.x, y - near.z) / MathUtils.getMercatorScaleFactor(place.lat) : 0;
		};

		return getPlaces().filter(place => ShopNames[place.shop] && this.isSelling(place))
			.map(place => ({place, ...distanceAndBearing(lat, lon, place.lat, place.lon), side: away(place)}))
			.sort((a, b) => a.distance + a.side - b.distance - b.side);
	}

	/** 「南邊 80 公尺的超市」: the nearest one known that still has something */
	private findShop(): string | null {
		const {lat, lon} = this.at ?? this.scenario.outbreak.home;
		const [found] = this.sortShops(lat, lon);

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
		const isSelling = this.isSelling(place);

		return {people: isSelling ? Math.round(most * share) : 0, isSelling, isQuarrel: this.has('queueFights')};
	}

	private isSelling(place: Place): boolean {
		if (this.getPlaceFace(place) !== 'open') {
			return false;
		}

		const site = shopSite(place);
		const [first, left] = [getInitialSupplies(site, gameSupplies.worldSeed), getSupplies(gameSupplies, site)];

		return (['meal', 'snack', 'drink', 'medicine'] as const).some(kind => first[kind] > 0 && left[kind] > 0);
	}

	private describeShop({lat, lon, survivor, health}: Here): CardView | null {
		const day = getDay(this.progress);
		const ration = this.has('rationing') ? this.scenario.outbreak.ration : null;
		const counter = lookAtShops(getPlaces().filter(place => this.getPlaceFace(place) === 'open'), gameSupplies, lat, lon, this.bought, day, ration);

		if (!counter) {
			return this.describeShutShop(lat, lon);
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

	/** Nobody sells anything there any more: what has become of it (W6) */
	private describeShutShop(lat: number, lon: number): CardView | null {
		const [near] = getPlaces().filter(({shop}) => ShopNames[shop])
			.map(place => ({place, distance: distanceAndBearing(lat, lon, place.lat, place.lon).distance}))
			.filter(({distance}) => distance <= ShopReach)
			.sort((a, b) => a.distance - b.distance);
		const face = near && this.getPlaceFace(near.place);

		if (!near || !face || face === 'open') {
			return null;
		}

		const [aside, note] = this.words.town.shops[face];

		return {title: ShopNames[near.place.shop], aside, note, buttons: []};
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
		this.goalLine.show(null);
		this.guide.clear();
		this.plea = null;
		this.shopCrowd.clear();
		this.station.clear();
		this.life.clear();
		this.patrol.clear();
		this.sleeper.stop();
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
		this.water = 1;
		this.jam = [];
		this.jamWait = 0;
		this.read.splice(0, this.read.length, ...this.read.filter(key => !/^(said|scene|roadblock) |^slept$/.test(key)));
		this.goals.length = 0;
		Object.keys(this.guide.known).forEach(id => delete this.guide.known[id]);
		this.won = undefined;
		this.deadFor = 0;
		this.ending.hide();
		this.phone.restart();
		this.leaveShops();
	}

	/** Seconds of the game's clock a kept game goes on at */
	public resume(time: number): number {
		return resumeTime(this.scenario, time, this.progress);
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
		return {
			progress: this.progress, read: this.read, bought: this.bought, tank: this.station.getKept(driven), knocks: this.home.knocks, street: this.street.kept,
			water: this.water, goals: this.goals, known: this.guide.known, patrol: this.patrol.kept,
			...(this.life.roadblock ? {roadblock: this.life.roadblock} : {}), ...(this.won === undefined ? {} : {won: this.won}),
			cars: this.cars ?? this.place.getOwned().map((owned): KeptCar => {
				const {vehicle: {type, kind, paint, rider, length}, pose: {x, z, heading}} = owned;

				return {
					vehicle: {type, kind, paint, rider, length}, x, z, heading, tank: this.station.getTank(owned), trunk: {...this.trunks.get(owned)},
					...(this.station.isOwn(owned) ? {isOwn: true} : {}), ...(this.place.isOnDeck(owned) ? {isUp: true} : {})
				};
			})
		};
	}

	/**
	 * Every vehicle somebody has been in stands where it was left, with what is in it; in a new game the player's own in the yard (W8)
	 * @param left the one of a game kept before there were boots
	 */
	public parkCars(left: LeftCar | null, color: number): void {
		const {home, fuel} = this.scenario.outbreak;
		const own = (): KeptCar => ({
			vehicle: createOwnCar(left?.kind === 'car' ? left.color : color), ...(left?.kind === 'car' ? left : getParking(home)), tank: this.station.getKept(null) ?? fuel.start,
			trunk: createTrunk(), isOwn: true
		});
		const cars = this.cars ?? [];

		for (const car of cars.some(({isOwn}) => isOwn) ? cars : [own(), ...cars]) {
			const owned = this.place.bringBack(car);

			this.trunks.set(owned, car.trunk);
			this.station.restore(owned, car.tank, Boolean(car.isOwn));
		}

		this.cars = undefined;
	}

	/** One that must not be forgotten, however many others one has been in since */
	public mustKeep(owned: Owned): boolean {
		return this.station.isOwn(owned) || !this.trunks.isEmpty(owned);
	}

	private getPatrolNow({x, z, scale, seconds, stash, driven, feet}: Here): PatrolNow {
		const {middle} = this.home;

		return {
			x, z, scale, seconds, stash, isOnFoot: !driven && feet !== null, blocks: this.blocks,
			isFree: !getWaiting(this.home.knocks) && !this.street.isAnyOut(middle, DeadOff) && !this.isStill
		};
	}

	/** Neither walks nor turns: asleep, or reading how it ended */
	public get isStill(): boolean {
		return this.sleeper.isAsleep || this.ending.isOpen;
	}

	/** Nothing goes on meanwhile: what has been won is not lost while one reads it */
	public get isHalted(): boolean {
		return this.ending.isOpen && this.won !== undefined;
	}

	/** Seconds of the game that go by in one, for one who sleeps; else null */
	public get sleepPace(): number | null {
		return this.sleeper.isAsleep ? this.sleeper.pace : null;
	}

	private getSleepNow({survivor, hp}: Here): SleepNow {
		const {guests} = this.home.knocks;

		return {
			day: getDay(this.progress), isBanging: this.street.isBanging || this.street.isInHouse, turned: guests.filter(({state}) => state === 'turned' || state === 'down').length,
			isKnocking: Boolean(getWaiting(this.home.knocks)), food: survivor.food, water: this.water, hp
		};
	}

	private passSleep(here: Here): void {
		if (!this.sleeper.isAsleep) {
			return;
		}

		if (isDead(here.survivor)) {
			this.sleeper.stop();
			return;
		}

		const woken: Woken | null = this.sleeper.check(this.getSleepNow(here), this.clock(dayToTime(this.scenario, getDay(this.progress))));

		if (woken) {
			this.caption.say(this.words.sleep.woken[woken]);
			this.place.save();
		}
	}

	/** At the bed or the sofa in the dark: a button on whatever card there is, or a card of its own */
	private describeBed(here: Here, card: CardView | null): CardView | null {
		const {x, z, scale, seconds, feet, driven} = here;
		this.bedWait -= seconds;

		if (this.bedWait <= 0) {
			this.bedWait = BedEvery;
			this.beds = this.home.isInside(x, z) ? this.place.getBeds() : [];
		}

		const reason = whyAwake(this.scenario, this.progress);

		if (
			reason === 'light' || driven || feet === null || card?.isSplit || card?.buttons.some(({key}) => key === 'B') || this.street.isBanging || this.street.isInHouse ||
			!this.beds.some(bed => Math.hypot(bed.x - x, bed.z - z) < BedReach * scale && Math.abs(bed.floor - feet) < scale)
		) {
			return card;
		}

		const {title, lie, notNow} = this.words.sleep;
		const buttons: CardView['buttons'] = reason ? [] : [{key: 'B', title: lie[0], note: lie[1], run: (): void => {
			if (!this.read.includes('slept')) {
				this.read.push('slept');
			}

			this.sleeper.start(this.getSleepNow(here));
			this.place.save();
		}}];

		return card ? {...card, note: card.note || (reason ? notNow : ''), buttons: [...card.buttons, ...buttons]} : {title, aside: '', note: reason ? notNow : '', buttons};
	}

	/** It has got light after the last night, or the player is dead: that is told, once */
	private end({survivor, seconds}: Here): void {
		if (isDead(survivor)) {
			this.deadFor += seconds;

			if (this.deadFor >= EndAfter && !this.ending.isOpen) {
				this.showEnding(survivor);
			}
		} else if (isWonNow(this.progress, survivor, this.won)) {
			this.won = getDay(this.progress);
			this.place.save();
			this.showEnding(survivor);
		}
	}

	private showEnding(survivor: Survivor): void {
		const {ending: words} = this.words;
		const {isWon, day, cause, takenIn, sentAway, patrol: {ledger}} = getEnding(this.progress, survivor, this.home.knocks, this.patrol.kept);
		const list = (people: {id: string; fate: string}[], texts: Record<string, string>): string[] => (
			people.length ? people.map(({id, fate}) => fillAll(texts[fate], {name: this.home.nameOf(id)})) : [words.nobody]
		);
		const {had, said} = ledger ?? {};

		this.caption.clear();
		this.ending.show({
			isWon, title: isWon ? words.won.title : words.lost.title, lead: isWon ? words.won.lead : words.lost.causes[cause],
			rows: [
				{name: words.rows.until, lines: [storyClock(this.scenario, dayToTime(this.scenario, day))]},
				{name: words.rows.takenIn, lines: list(takenIn, words.takenIn)},
				{name: words.rows.sentAway, lines: list(sentAway, words.sentAway)},
				{name: words.rows.patrol, lines: [fillAll(words.patrol[(ledger?.answer ?? 'none') as keyof typeof words.patrol], {
					...had, saidMeals: said?.meals ?? 0, saidWater: said?.water ?? 0
				})]}
			]
		});
	}
}
