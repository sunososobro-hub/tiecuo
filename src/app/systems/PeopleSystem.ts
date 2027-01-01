import System from "../System";
import {step} from "~/app/playStats";
import startRecord from "~/app/startRecord";
import SceneSystem from "./SceneSystem";
import Vec3 from "~/lib/math/Vec3";
import TerrainSystem from "./TerrainSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import Crowd, {Town} from "../world/people/Crowd";
import loadPeople, {Frames, HeroBody, loadBodies, loadHero, loadSkinPictures, loadHeroBody, loadKin, People} from "../world/people/PeopleLoader";
import Cast, {Eye, Place, Saddle} from "../world/people/Cast";
import {isThreeEngine} from "../three/engineChoice";
import MathUtils from "~/lib/math/MathUtils";
import ControlsSystem from "./ControlsSystem";
import MapTimeSystem from "./MapTimeSystem";
import {getVehiclePoint} from "../vehicles/drive";
import RideSystem from "./RideSystem";
import StoreSystem from "./StoreSystem";
import {Thrown} from "../controls/FreeControlsNavigator";
import {getCrashDamage} from "../vehicles/driveFeel";
import StoryView from "../world/story/StoryView";
import createPacer from "../world/pacer";
import createFaceMaker from "../world/people/faceMaker";
import {HideBodyDistance, StandPitch} from "../controls/thirdPerson";
import {isCareful} from "../world/story/trialArea";
import ModelLibrary from "~/app/world/ModelLibrary";
import {bagLoad, createSurvivor, eat, isDead, passTime, wantsFood} from "../../lib/game/hunger";
import {describeStatus, HungryAt} from "../../lib/game/status";
import {createStash, describeFirstDay, HomeRange} from "../../lib/game/stash";
import {
	ArmKind, ArmLabels, Arms, findArm, findHardware, findStored, hasRoomForArm, homeMove, SearchRange, takeArm,
	takeStored, useHomeWithArms
} from "../../lib/game/arms";
import {findGun, findPost, getLoose, isNearPost, PostFound, PostHerd, Posts, Rounds, takeGun} from "../../lib/game/guns";
import {gameSupplies, isEmptyHome, setDaysSheltered, ShopType, siteKey, Site} from "../../lib/game/supplies";
import {Game, LeftCar, readGame, SaveKey, Spot, writeGame} from "../../lib/game/save";
import {asHome} from "../../lib/game/home";
import {findNearest, readCellKind} from "../../lib/game/ownPlaces";
import Config from "../Config";
import Menu from "../menu/menuState";
import {getGameStorage, isDebugMode} from "../debug";
import {updateRecords} from "../records";
import {addDown, countBite, countRunOver, countStrike, countTally, countThrough, createTally, Records} from "../../lib/game/records";
import {findRunOver, getRunSpeed, RunStreak} from "../vehicles/runOver";
import gameHud from "../gameHud";
import {createTutorial, passTutorial, Tutorial} from "../../lib/game/tutorial";
import TutorialHud from "../world/story/TutorialHud";
import {isPhone} from "../three/engineChoice";
import {FirstVersion} from "../firstVersion";
import {
	DebugStart, fill, giveArm, heal, keepAlive, readDebugStart, readImmortal, storyAt, whenIs, writeImmortal
} from "../../lib/game/debug";
import {feedFamily, isHungry, parkingSpot, standingSpots, Table} from "../../lib/game/family";
import {describeLife, Life, Who} from "../../lib/game/who";
import {createStory, DAY, lineFor, LINES, minutes, secondsAt} from "../../street/story";
import {Tuning} from "../../lib/game/tuning";
import {Walker} from "../world/people/Crowd";
import TileSystem from "./TileSystem";
import StreetSystem from "./StreetSystem";
import Settlement from "../world/people/Settlement";
import Householder from "../world/people/Householder";
import {CutShare, describeOffer, findLeft, findShop, Offer, ShopReach, takeGoods, takeLeft} from "../../lib/game/foraging";
import {getPlaces, setCounts} from "../../lib/game/survival";
import {createDeadVoices} from "../../lib/game/deadVoices";
import {canAimWith, createFighter, getBlow, getHeld, getHeldLabel, Held, isAutomatic, isGun, nextHeld, shootThrough, swing, Reload, getReloadSeconds, startReload, stepReload} from "../../lib/game/fight";
import {aimsAtBody, aimsAtHead, Dead, DeadVariety, dodgeLunges} from "../../lib/game/dead";
import {pushOff, pushTargets} from "../../lib/game/push";
import {
	createGrapple, grab, isHeld, passGrapple, pressesNeeded, release, shakeOff, struggle
} from "../../lib/game/grapple";
import {playZombieNext} from "../menu/menuState";
import Outbreak, {Around} from "../world/dead/Outbreak";
import {canTreat, createHealth, hurt, passWound, treat} from "../../lib/game/health";
import {DeadLooks} from "../world/people/PeopleLoader";
import WalkCollision from "~/app/controls/WalkCollision";
import {LedgerBuilding} from "../../lib/game/households";
import {groundExits} from "../world/interiors/windows";
import {isNight} from "../../lib/game/night";
import {nobodyAlive} from "../../lib/game/tuning";
import {cellCentre, cellKey, CellKind, daysAway, fateOf, fell, herdSize, Ledger, Page, touch, unhurt} from "../../lib/game/ledger";
import {
	bittenNow, CaughtLines, describeHurt, Hurt, hurtOf, InspectReach, OffendedLines, SeenReach, ShowSeconds, SuspectLines, woundLines
} from "../../lib/game/inspect";
import {createTrigger, getClimb, letGo, pull, scatter, stepTrigger} from "../../lib/game/autofire";
import {getAimClimb, getAimSpread, getBreathSway, Stance, stepAim} from "../../lib/game/aim";
import {holdOnlyGuns, nextOnlyGun, OnlyGuns as FirstGuns} from "../../lib/game/onlyGun";
import {isStoryMode} from "../storyMode";
import SurvivalGame from "../world/story/survival/SurvivalGame";
import {goRound, pushOutOf} from "../../lib/game/story/jam";
import {isWayOpen} from "../world/interiors/doors";
import {readStoryDay} from "../../lib/game/story/entry";
import {armNewcomer, MonthEvents} from "../../lib/game/outbreakStart";
import {getFireOnly} from "../phoneChoice";
import ThreatEdge from "../world/story/ThreatEdge";
import {findCues, pickThreat, turnStep} from "../../lib/game/threat";
import {hasDead} from "../../lib/game/mode";
import {nameOf, Sex} from "../../lib/game/names";
import InfectionGame, {InfectionPlace} from "../world/infection/InfectionGame";
import {isStreetBuilt} from "../menu/entering";
import DuelGame from "../world/duel/DuelGame";
import session from "../duel/session";
import type {HuntSight} from "../world/infection/HunterEye";
import getStance from "../world/street/stance";
import {Spot as HidingSpot, SpotModels} from "~/lib/game/hiding";
import {Neighbours} from "../world/people/characters";
import {PhoneLike} from "../world/people/modelPeople";
import {armBone} from "../world/people/armWear";

/** People are only shown when the camera is this low above the ground, metres */
const MaxViewHeight = 120;
// The player's body: which of the people it is, how far one round of steps goes (meters), how long one of standing
// lasts (seconds), and below what speed it counts as standing
/** 估：手提的袋子離身體中線多遠，公尺 */
const BagAside = 0.34;
const PlayerLook = 0;
/** From the bottom of the bag (shopping_bag in the library) to the hand that holds it, metres */
const BagHandle = 0.45;
/** From the ground to the bottom of a bag, for the old engine's people, whose hands are not known */
const BagLift = 0.34;
const EyeHeight = 1.55;
/** Whoever passes this close is looked at, metres */
const GlanceFrom = 4;
/** 估：第幾天（遊戲天）過完，店裡就賣完了（#24） */
const SoldOutAfterDays = 2;
const PlayerStride = 1.4;
const IdleSeconds = 3;
// Thrown off a scooter (#529). 估：where on the body it hits, metres above the feet; the thump that is heard, m/s; seconds until one gets up
const RiderHeight = 1.15;
const HeardKnock = 2;
const LieFor = 0.7;
const CarHeight = 1.2;
const PlayerStill = 0.3;
const MaxDeltaTime = 0.1;
/** Farther than this in one frame is no step, metres (#1148) */
const SetDown = 2;
/** Seen from behind: the gun stays up this long after a round, and jolts this long, seconds */
const GunUpSeconds = 1;
const GunKickSeconds = 0.09;
const GunStance = 0.5;
/** How far from a building people still go, metres */
const HouseReach = 20;
/** Milliseconds a frame may spend getting to know a newly loaded tile (#927) */
const TownBuildMs = 4;
/** The middle of the house one is in is no farther than this, metres */
const HouseSearch = 80;

/** A neighbour this close says something, metres; and is quiet for a while after it */
const TalkDistance = 4;
const TalkPause = 6;
/** 身上這麼多乾糧，不在意的鄰居會笑你屯貨 */
const Hoard = 4;
/** Seconds into the game when the careful ones start going home: a month in, at once */
const CarefulHome = 0;
/** 估：殭屍離這麼近，揮的按鈕才出來，公尺 */
const FightRange = 8;
/** 估：手上是槍，遠一點就出來 */
const ShotRange = 45;
/** 估：體力低於這個就一直寫出來 */
const TiredAt = 40;
/** Health under this share is little: a limp in the aim, and hard breathing (#556) */
const LowHealth = .5;
/** One of the dead that is after something, this near in metres, has the player breathing faster */
const ChasedWithin = 15;
/** A cell the map did not answer for is asked again after this long, ms */
const AskAgain = 10000;
/** A step of the player faster than this is heard as walking, metres a second */
const HeardSpeed = 0.5;

/** Where this browser keeps the player's game, and how often it is written, seconds */
/** 左上角「活人」算多遠以內的住戶，公尺；多久算一次，秒 */
const CountRadius = 300;
const CountEvery = 1;
const SaveEvery = 5;

/** 0..1, always the same for the same words */
const getShare = (text: string): number => {
	let hash = 0x811C9DC5;

	for (let i = 0; i < text.length; i++) {
		hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
	}

	return (Math.imul(hash ^ (hash >>> 15), 0x85EBCA6B) >>> 0) / 2 ** 32;
};

interface Speaker {
	seed: number;
	careful: boolean;
	said?: number;
	teased?: boolean;
}

/** How high above the feet a shot is aimed at, metres; how far off the middle it may be, radians beside the height of a body */
const ChestHeight = 1.1;
const HalfBody = 0.9;
const AimSlack = 0.1;
/** 估：手指沒有滑鼠準，準星離身體多幾弧度也算 */
const TouchSlack = 0.03;
/** 手機按住射這麼久才開始瞄準，秒：點一下不會一拉一放 */
const TouchAimAfter = 0.12;
/** 估：手指轉超過這麼多弧度才算自己在拖；拖過之後這麼多秒不自動轉 */
const FingerTurn = 0.012;
const FingerHold = 0.6;
/** Seconds one stays pointed at after it was heard (#712) */
const HeardFor = 1.5;
/** Set once the first game's lesson has been done or skipped (#575) */
const LessonKey = 'lesson';
/** 估：衝鋒槍一發最多穿過幾隻、打多遠（公尺）；打中和沒打中各多引來幾隻 */
const BurstThrough = 2;
const BurstReach = 40;
const CalledByHit = 0.05;
const CalledByMiss = 0.3;
/** Nobody appears within this many radians of where one looks, metres near, unless a wall hides it */
const SightWide = 0.9;
const SightFar = 34;
/** The counts of a burst are written together, seconds: a phone writes slowly */
const RecordEvery = 1;

/** 家人離這麼近會開口，公尺 */
const KinTalk = 1.3;
const KinLines = ['回來啦。', '外面怎麼樣？', '門關好。', '小心點。', '東西放家裡就好。'];
const HungryKinLines = ['家裡沒東西吃了。', '好餓……', '找得到吃的嗎？'];
/** The survival story (#1148) begins with nothing in the hands and no gun to be had by itself */
const OnlyGuns = isStoryMode ? null : FirstGuns;
/** Higher than this over the ground one is above whatever stands in the road, metres */
const BlockTop = 1.2;
/** Metres from the middle of the player's own house in the survival story to that of the same house in the book of households */
const OwnHouse = 4;
/** From one end of that house to the other, metres */
const HouseLong = 13;
/** Bags of what is put away there, at most */
const StashBags = 4;
/** Seconds a home may take to get its room */
const RoomWait = 8;

type Motion = keyof typeof Frames;

/** What ?debug can set, all through the rules of the game (#338) */
export interface DebugTools {
	state(): {day: number; night: boolean; immortal: boolean; held: Held};
	setTime(day: number, night: boolean): void;
	/** The time of the same day, minutes of the clock (#534); nothing else starts anew */
	setClock(minutes: number): void;
	/** Into a car on the nearest road */
	drive(): void;
	give(kind: ArmKind): void;
	fill(): void;
	rest(): void;
	heal(): void;
	setImmortal(on: boolean): void;
	bringDead(count: number): void;
	clearDead(): void;
	/** On foot at the nearest place of this kind, or back at home */
	goTo(where: ShopType | 'home'): void;
	/** Throws the test game away and starts it again */
	restart(): void;
}

/** A blow that landed: the chest of the one hit and the way the force went, map units */
export interface Bleed {
	x: number;
	y: number;
	z: number;
	dx: number;
	dz: number;
	scale: number;
}

export default class PeopleSystem extends System {
	/** One object for every still picture: `objects[look][motion][frame]` */
	private objects: Record<Motion, GenericInstancedObject[]>[] = [];
	private tall: number[] = [];
	/** What goes with a face when it gets a name */
	private readonly faces: {sex: Sex; age: number}[] = [];
	/** The player's own model, `hero[motion][frame]`; until it has come the player looks like one of the others */
	private hero: Record<Motion, GenericInstancedObject[]> = null;
	private crowd: Crowd = null;
	/** The new engine draws people with bones instead of the still pictures above */
	public cast: Cast = null;
	private heroBody: HeroBody = null;
	private heroTall: number = 1;
	private loading: boolean = false;
	private people: People = null;
	private masked: ImageBitmap = null;
	private maskedObjects: Map<string, GenericInstancedObject> = new Map();
	private view: StoryView = null;
	private player: {x: number; z: number; heading: number; phase: number} = null;
	private story: ReturnType<typeof createStory> = null;
	private talkWait: number = 0;
	/** How long the last frame took, seconds */
	private frameSeconds: number = 0;
	/** The survival story (#1148); null in every other game */
	public survival: SurvivalGame = null;
	/** The bags in people's hands this frame, drawn by StreetSystem */
	public bags: {x: number; z: number; heading: number; y?: number}[] = [];

	/** The player's scooter or car, at the door (#292); drawn by StreetSystem */
	public parked: {kind: 'scooter' | 'car'; color: number; x: number; z: number; heading: number} = null;
	private life: Life = null;
	/** Meals those at home are owed */
	private readonly table: Table = {owed: 0};
	private wasHungry: boolean = false;
	/** Where each of the family stands; null until the house is there */
	private kin: {x: number; y: number; z: number; turn: number}[] = null;
	private kinBodies: HeroBody[] = [];
	private kinWait: number = 0;
	private kinSaid: number = 0;

	/** The beds, wardrobes and tables of the opened houses, in world units (#773) */
	private findHidingSpots(): HidingSpot[] {
		const spots: HidingSpot[] = [];

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			for (const {furniture = [], floorHeight, door, walls, house, ceilingHeight} of tile.interiors) {
				const moved = ({x, z}: {x: number; z: number}): {x: number; z: number} => ({x: x + tile.position.x, z: z + tile.position.z});
				const home = {
					walls, x: tile.position.x, z: tile.position.z, floor: floorHeight,
					top: house?.storeys[house.storeys.length - 1].ceilingHeight ?? ceilingHeight,
					// only of the floor they are on (#812)
					exits: house && Math.abs(house.storeys[0].floorHeight - floorHeight) < 0.5 * house.unit ?
						groundExits(house).map(({inside, outside, sill}) => ({inside: moved(inside), outside: moved(outside), sill})) : []
				};
				// an inside room has no door of its own: nobody runs in there from the street
				const way = door && {...door, x: door.x + tile.position.x, z: door.z + tile.position.z};

				for (const {model, x, z, heading} of furniture) {
					const kind = SpotModels[model];

					if (kind) {
						spots.push({kind, x: x + tile.position.x, z: z + tile.position.z, floor: floorHeight, heading, door: way, home});
					}
				}
			}
		}

		return spots;
	}

	/** Seconds into the story; 0 until it has started */
	public get storyTime(): number {
		return this.story?.time ?? 0;
	}
	/** Whose hands have a bag in them */
	private hands: {man: PartmoorMan; side: 'L' | 'R'; ground: number; scale: number}[] = [];
	/** Bags put down for a moment */
	private standing: PeopleSystem['bags'] = [];
	private countWait: number = 0;
	/** Doors and windows at home are nailed shut: the dead hear nothing of who is inside */
	private boarded: boolean = false;
	private atHome: boolean = false;
	private readonly survivor = createSurvivor();
	/** The shop the player stands at, only while on foot */
	private offer: Offer = null;
	private readonly stash = createStash();
	private readonly arms: Arms = {};
	private readonly homeArms: Arms = {};
	/** Rounds in the pocket: they only get fewer */
	private readonly rounds: Rounds = {};
	/** The magazine being changed, or null (#550) */
	private reload: Reload = null;
	/** The first game's lesson (#575); null when it is not being given */
	private lesson: {state: Tutorial; hud: TutorialHud; at: {x: number; z: number}; swings: number; felled: number} = null;
	/** Health, raincoat and those that have hold (#543) */
	private readonly grapple = createGrapple();
	/** The player's body on its way down from a scooter, and seconds until the next thump is heard */
	private fall: {thrown: Thrown; doll: PartmoorDoll; wait: number} = null;
	/** The police station or army post one stands at, and what was last said about it */
	private post: PostFound = null;
	private postNote: string = '';
	private readonly health = createHealth();
	private outbreak: Outbreak = null;
	/** For the performance record: the simulated herd, including those outside the camera's view. */
	public get activeZombieCount(): number | null {
		return hasDead(Menu.mode) ? this.outbreak?.herd.length ?? null : 0;
	}

	/** Playing the first of the dead (#728); null in the other modes */
	private infection: InfectionGame = null;
	/** Against somebody else (#890); null in every game alone */
	private duel: DuelGame = null;
	private readonly streak = new RunStreak();
	/** ?debug&clock= */
	private askedClock: number = null;
	/** Old engine: nobody to throw, they are up again after a while */
	private down: {dead: Dead; left: number}[] = [];
	/** The dead, one object for every still picture: `dead[look][frame]` */
	private deadObjects: GenericInstancedObject[][] = [];
	/** Where the player stood a moment ago, to hear their steps */
	private lastStep: {x: number; z: number} = null;
	private settlement: Settlement = null;
	/** Who is in, in the house the player walks into (#14) */
	private readonly householder = new Householder();
	/** The home or hardware shop one can search */
	private beside: Site = null;
	/** Where the player first set out from, map units */
	private home: {x: number; z: number} = null;
	private daySettled: boolean = false;
	/** The game of an earlier visit */
	private saved: Game = null;
	private restored: boolean = false;
	/** Who the player is; nobody for a game from before one could choose */
	private who: Who = null;
	private saveWait: number = SaveEvery;
	/** The last place one stood or drove at (#612), and the vehicle left there by the page before */
	private at: Spot = null;
	private leftCar: LeftCar = null;
	private speakers: Map<string, Speaker> = new Map();
	/** Neighbours whose sleeve has been looked under, and what was there */
	private readonly checked: Map<string, 'offended' | 'caught'> = new Map();
	/** Somebody has seen the player with medicine: they keep away and ask to see */
	private suspected: boolean = false;
	/** The book of the outbreak, and the page of where the player is */
	private ledger: Ledger = {};
	private readonly cellKinds: Map<string, CellKind> = new Map();
	private page: Page = null;
	/** Days that went by while the page was closed, until the player has been told */
	private away: number = 0;
	/** When the page was last put in the background */
	private hiddenAt: number = 0;
	/** The lamp at home */
	private lit: boolean = false;
	private wasNight: boolean = false;

	private readonly fighter = createFighter();
	private readonly deadVoices = createDeadVoices();
	/** What the hands held a frame ago, to hear a rifle come into them; undefined until the first one */
	private lastHeld: Held;
	/** Asked for with the switch button; undefined takes the best carried */
	private choice: Held;
	/** One of the dead is near, or one is out of breath */
	private isFighting: boolean = false;
	/** What the hands show (HandsSystem) */
	public held: Held = null;
	/** Blows thrown so far: a new one moves the hand */
	public swings: number = 0;
	/** For the body seen from behind (#592): seconds since the last round, and how far the gun is up */
	private sinceShot: number = Infinity;
	private shotsSeen: number = 0;
	private gunRaise: number = 0;
	private readonly trigger = createTrigger();
	/** How far the gun has lifted the view, radians */
	private climb: number = 0;
	/** Along the sights: 0 at the hip, 1 there (HandsSystem shows it) */
	public aim: number = 0;
	private isAimHeld: boolean = false;
	/** Seconds the trigger has been held, and seconds of breath */
	private triggerHeld: number = 0;
	private breathTime: number = 0;
	private readonly breathSway = {yaw: 0, pitch: 0};
	private isMoving: boolean = false;
	private readonly unwritten: ((records: Records) => void)[] = [];
	private recordWait: number = 0;
	/** Where blood has just flown (three/blood.ts takes them) */
	public readonly bleeding: Bleed[] = [];
	/** What the hunter's eye shows (#811), for `three/footprints.ts` */
	public readonly hunting: HuntSight = {scale: 1, prints: [], scents: [], houses: [], shine: 0, isListening: false};

	/** ?debug: hunger and wounds end nothing */
	private immortal: boolean = false;
	/** ?debug: what the address asks for, until one stands there */
	private debugStart: DebugStart = null;
	/** ?debug: the test game was thrown away, nothing is written any more */
	private isOver: boolean = false;

	public postInit(): void {
		// a new game was made before the config came: what one sets out with follows it
		ModelLibrary.tuned.then(() => {
			if (!this.saved && !isDebugMode && this.survivor.lived === 0) {
				const {meals, money} = createSurvivor();
				Object.assign(this.survivor, {meals, money});
			}
		});

		// a phone may drop the page any time after it goes to the background
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') {
				this.hiddenAt = Date.now();
				this.save();
			} else if (this.hiddenAt && this.story) {
				// the pictures stood still, the world did not
				this.story = this.createStory(this.story.time + this.passAway(this.hiddenAt));
				this.hiddenAt = 0;
			}
		});
		window.addEventListener('pagehide', () => this.save());
		// kept before the home page comes back over the game (#560)
		Menu.listen(() => {
			if (Menu.paused) {
				this.save();
			}
		});
	}

	private restore(): void {
		this.restoreGame();

		if (isStoryMode && hasDead(Menu.mode)) {
			this.survival = new SurvivalGame(this.createSurvivalPlace(), this.saved?.survival);
			this.systemManager.getSystem(StoreSystem).getLook = (...shop): ReturnType<SurvivalGame['getShopLook']> => this.survival.getShopLook(...shop);
			this.daySettled = true;
		}
	}

	/** What the shops and the filling station of the survival story (#1148) ask of the town */
	private createSurvivalPlace(): ConstructorParameters<typeof SurvivalGame>[0] {
		const stores = this.systemManager.getSystem(StoreSystem);
		const street = this.systemManager.getSystem(StreetSystem);
		const controls = this.systemManager.getSystem(ControlsSystem);

		return {
			getFronts: (x, z, reach) => stores.getFronts(x, z, reach),
			isFree: (x, z) => Boolean(this.settlement?.allows(x, z)) && !controls.collision?.isDeep(x, z) && !street.isOnRoad(x, z),
			getHeading: () => Math.PI / 2 - controls.walkYaw,
			lookOf: id => this.crowd.lookOf(id),
			findStation: (x, z, reach) => stores.findNearSite('gasStation', x, z, reach),
			getLanes: () => street.nearLanes,
			getRoads: (x, z, reach) => street.getRoads(x, z, reach),
			getTraffic: () => street.traffic,
			setAround: (sounds, every): void => controls.setAround(sounds, every),
			getOwned: () => this.systemManager.getSystem(RideSystem).owned,
			// the player's house (W4)
			getCollision: () => controls.collision ?? null,
			getGround: (x, z) => this.getFeet({x, z}),
			playAt: (name, x, z, volume): void => {
				controls.playVoices([{name, x, z, volume}], MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat));
			},
			rise: (x: number, z: number, look: number, heading: number, more?: DeadVariety) => this.outbreak.rise(x, z, look, heading, more),
			isUp: dead => this.outbreak.isUp(dead),
			nameOf: (id, look): string => {
				const face = this.faces[look];

				return face ? nameOf(id, face.sex, face.age) : '';
			},
			findNeighbour: (x, z) => this.findNeighbour(x, z),
			// the dead in the street (W5)
			hasRoom: (x, z, metres) => this.hasRoom(x, z, metres),
			isOpen: (x, z, metres) => this.hasRoom(x, z, metres) && this.settlement.allows(x, z) && controls.collision.findRoom(x, z) === null,
			isInView: (x, z) => this.isSeenAt(x, z, Infinity),
			isShaded: (x, z): boolean => {
				const ground = this.getFeet({x, z});
				const sun = this.systemManager.getSystem(MapTimeSystem).sunDirection;

				if (ground === null || !controls.collision || !sun) {
					return false;
				}

				const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);

				return controls.collision.isIndoors(x, z, ground) ||
					!controls.collision.isLit({x, y: ground + ChestHeight * scale, z}, {x: -sun.x, y: -sun.y, z: -sun.z});
			},
			callOut: (): void => {
				this.crowd.callOut();
				this.outbreak.fled.clear();
			},
			save: (): void => this.save()
		};
	}

	/** Somebody on foot goes round what stands in the road, as the dead do (#1148). Not upstairs, and not on a bridge over it */
	private goRound(from: {x: number; z: number}, to: {x: number; z: number}, feet: number, radius: number): {x: number; z: number} {
		const blocks = this.survival?.blocks ?? [];

		if (blocks.length === 0) {
			return to;
		}

		const ground = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(to.x, to.z, true);
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(to.x, to.z).lat);

		if (ground === null || feet - ground > BlockTop * scale) {
			return to;
		}

		const {collision} = this.systemManager.getSystem(ControlsSystem);

		return goRound(blocks, from, to, radius / scale, scale, (x, z) => collision.push(x, z, feet, radius));
	}

	/** One of the dead can stand there: on dry ground, in no wall */
	private hasRoom(x: number, z: number, metres: number): boolean {
		const {collision} = this.systemManager.getSystem(ControlsSystem);
		const ground = this.getFeet({x, z});

		if (ground === null || !collision || collision.isDeep(x, z)) {
			return false;
		}

		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const wall = collision.push(x, z, ground, metres * scale);
		const pushed = pushOutOf(this.survival?.blocks ?? [], wall.x, wall.z, metres, scale);

		return Math.hypot(pushed.x - x, pushed.z - z) < 0.01;
	}

	/** In plain sight of the player from where they stand: looked towards, near enough, and no wall between */
	private isSeenAt(px: number, pz: number, reach: number): boolean {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const {x, z} = controls.personPosition;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const feet = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(px, pz, true);
		const turn = Math.atan2(pz - z, px - x) - controls.walkYaw;

		return feet !== null && Math.hypot(px - x, pz - z) < reach * scale &&
			Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < SightWide &&
			controls.collision.isClear(controls.personPosition, {x: px, y: feet + ChestHeight * scale, z: pz});
	}

	/** The dead of the survival story before they move (#1148): what the player is heard at, and what draws and leads them */
	private walkStreet(x: number, z: number, scale: number, seconds: number, speed: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const {driven} = this.systemManager.getSystem(RideSystem);
		const isOnFoot = controls.walkState === 'walking' && !driven && !isDead(this.survivor);

		this.survival.walkStreet({
			x, z, scale, seconds, speed: isOnFoot ? speed : null, isCrouching: controls.isCrouching,
			isUpstairs: isOnFoot && controls.collision.isUpstairs(x, z, controls.feetHeight),
			car: driven ? {x: driven.pose.x, z: driven.pose.z, speed: driven.pose.speed} : null
		});
	}

	/** The shut front door of a house of somebody else that one stands at, in the survival story (#1148) */
	private findNeighbour(x: number, z: number): {id: string; isIn: boolean} | null {
		const {collision, feetHeight, isBusy} = this.systemManager.getSystem(ControlsSystem);
		const handle = isBusy ? null : collision?.findHandle(x, z, feetHeight);
		const door = handle?.door;

		if (!door || door.isInner || door.houseId === undefined || isWayOpen(door) || door.houseId === this.survival.home.houseId ||
			// from the inside
			(x - handle.x) * door.inX + (z - handle.z) * door.inZ > 0) {
			return null;
		}

		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const home = this.settlement.getHomes(x, z, HouseSearch * scale).find(({id}) => id === door.houseId);

		if (!home?.residents.length) {
			return null;
		}

		const isOut = (id: string): boolean => this.outbreak.gone.has(id) || this.crowd.walkers.some(walker => !walker.hidden && walker.resident?.id === id);
		const resident = home.residents.find(({id}) => !isOut(id));

		return {id: (resident ?? home.residents[0]).id, isIn: Boolean(resident)};
	}

	private restoreGame(): void {
		// driving and strolling have nothing to do with the kept game (#532)
		if (!hasDead(Menu.mode)) {
			return;
		}

		try {
			this.saved = readGame(getGameStorage().getItem(SaveKey));
		} catch (e) {
			console.warn('The game cannot be kept in this browser', e);
		}

		if (this.saved) {
			const {survivor, stash, arms, homeArms, rounds, taken, home, story, health} = this.saved;
			gameHud.tally = this.saved.tally ?? createTally();
			Object.assign(this.health, health);
			Object.assign(this.grapple.body, this.saved.body);

			// a bite from before there was health no longer turns one (#543): that is for the story to come
			if (this.health.wound === 'bite') {
				this.health.wound = 'none';
				this.health.left = 0;
			}
			this.table.owed = this.saved.familyOwed ?? 0;
			this.who = this.saved.who ?? null;

			Object.assign(this.survivor, survivor);
			Object.assign(this.stash, stash);
			Object.assign(this.arms, arms);
			Object.assign(this.homeArms, homeArms);
			Object.assign(this.rounds, rounds);
			gameSupplies.taken = taken;
			// what was eaten stays eaten before the story clock next runs (#36)
			this.saved.story = story + this.passAway(this.saved.savedAt);
			setDaysSheltered(gameSupplies, isStoryMode ? 0 : this.saved.story / DAY);
			this.ledger = this.saved.ledger;
			this.home = asHome(home, Config.StartPosition);
			this.at = this.saved.at ?? null;
			this.leftCar = this.saved.car ?? null;
			this.parked = this.leftCar;
			this.boarded = Boolean(this.saved.boarded);
			this.daySettled = story >= DAY;
		}

		if (isDebugMode) {
			this.immortal = readImmortal(getGameStorage());
			fill(this.survivor);
		}
	}

	/** Seconds of the story that went by since then; the player themselves waited it out */
	private passAway(since: number): number {
		// a test goes on where it was left, and so does the survival story: a closed page is a pause
		if (isDebugMode || isStoryMode) {
			return 0;
		}

		const days = daysAway(since, Date.now());
		this.away += days;

		return days * DAY;
	}

	private createStory(start?: number): ReturnType<typeof createStory> {
		// coming back in the dark is not nightfall
		this.wasNight = isNight(start ?? 0, DAY);

		const story = createStory({
			news: (kind: string, text: string, clock: string) => {
				if (!FirstVersion.noNews) {
					this.view.showNews(kind, text, clock);
				}
			},
			event: () => {}
		}, start ?? this.survival?.start, this.survival ? [] : MonthEvents);

		if (this.survival) {
			story.clock = (): string => this.survival.clock(story.time);
		}

		return story;
	}

	/** Only once one has set out on foot: looking at the map from above starts no game */
	private save(): void {
		if (!this.story || !this.home || this.isOver || !hasDead(Menu.mode)) {
			return;
		}

		this.writeRecords();
		const car = this.keepPlace();
		const text = writeGame({
			survivor: this.survivor,
			stash: this.stash,
			arms: this.arms,
			homeArms: this.homeArms,
			rounds: this.rounds,
			health: this.health,
			body: this.grapple.body,
			taken: gameSupplies.taken,
			ledger: this.ledger,
			home: this.home,
			...(this.at ? {at: this.at} : {}),
			...(car ? {car} : {}),
			...(this.who ? {who: this.who} : {}),
			...(this.life?.family.length || this.survival ? {familyOwed: this.table.owed} : {}),
			boarded: this.boarded,
			story: this.story.time,
			...(this.survival ? {survival: this.survival.write(this.systemManager.getSystem(RideSystem).driven)} : {}),
			tally: gameHud.tally,
			savedAt: Date.now()
		});

		try {
			if (text) {
				getGameStorage().setItem(SaveKey, text);
			} else {
				getGameStorage().removeItem(SaveKey);
			}
		} catch (e) {
			// storage is full or not allowed: play goes on without it
		}
	}

	/**
	 * Notes where one is, for 「繼續」 (#612); while landing or looking from above the last place stands.
	 * Driving, one comes back beside the vehicle, which is given back to be kept too
	 */
	private keepPlace(): LeftCar | null {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const driven = this.systemManager.getSystem(RideSystem).driven;

		if (controls.walkState === 'walking') {
			let {x, z}: {x: number; z: number} = controls.thrown ?? controls.personPosition;

			if (driven) {
				const {pose, spec} = driven;
				[x, z] = getVehiclePoint(pose, spec.width / 2 + 0.8, 0, controls.ride?.scale ?? 1);
			}

			const ground = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);
			const isIndoors = !driven && ground !== null && controls.collision.isIndoors(x, z, ground);
			this.at = {x, z, yaw: controls.walkYaw, ...(isIndoors ? {in: true} : {})};
		}

		if (driven) {
			const {vehicle, pose, spec} = driven;
			const isScooter = spec.lean > 0;

			return {
				kind: isScooter ? 'scooter' : 'car', color: isScooter ? vehicle.kind : this.leftCar?.color ?? 0,
				x: pose.x, z: pose.z, heading: pose.heading
			};
		}

		// still where the page before left it, and nobody has got in since
		return this.leftCar && this.parked === this.leftCar ? this.leftCar : null;
	}

	/** Loaded the first time the camera comes down, so a visit from above costs nothing */
	private async load(): Promise<void> {
		this.loading = true;

		try {
			const looks = await (isThreeEngine(location.search) ? this.loadCast() : this.loadPictures());

			this.outbreak = new Outbreak(DeadLooks);
			this.view = new StoryView();
			this.view.onTrigger = (isDown): void => this.press(isDown);
			this.view.onAim = (isDown): void => {
				this.isAimHeld = isDown;
			};
			this.view.onDrag = (dx, dy): void => this.systemManager.getSystem(ControlsSystem).dragView(dx, dy);
			this.view.onSwitch = (): void => {
				const held = getHeld(this.arms, this.choice);
				this.choice = OnlyGuns ? nextOnlyGun(held, OnlyGuns) : nextHeld(this.arms, held);
			};
			this.view.onEat = (): boolean => {
				const {x: px, z: pz} = this.systemManager.getSystem(ControlsSystem).personPosition;

				return this.survival ? this.survival.home.eat({survivor: this.survivor, stash: this.stash, x: px, z: pz}) : eat(this.survivor);
			};
			this.view.onHome = (): void => useHomeWithArms(this.stash, this.survivor, this.health, OnlyGuns ? {} : this.arms, this.homeArms);
			this.view.onReload = (): void => this.reloadNow();
			this.view.onStruggle = (): void => this.struggleNow();
			this.view.onPush = (): void => this.pushNow();
			this.view.onAgain = (): void => this.playAgain();
			this.view.onSearch = (): void => {
				if (this.post) {
					this.takeFromPost();
				} else if (this.beside && !OnlyGuns) {
					takeArm(this.arms, this.survivor, gameSupplies, this.beside);
				}
			};
			this.view.onTake = (goods): void => {
				if (this.offer) {
					if (takeGoods(gameSupplies, this.offer, this.survivor, this.health, goods, this.shopsOpen()) &&
						goods === 'medicine') {
						this.noticeMedicine();
					}
				}
			};
			this.story = this.createStory(this.saved?.story);

			if (!this.saved && !this.survival && hasDead(Menu.mode) && !session.round && getGameStorage().getItem(LessonKey) === null) {
				this.lesson = {state: createTutorial(), hud: new TutorialHud(() => this.endLesson()), at: null, swings: 0, felled: 0};
			}

			if (!this.saved && hasDead(Menu.mode) && !OnlyGuns) {
				armNewcomer(this.arms, this.rounds);
				// the zombie game opens with the gun in the hand (#532)
				this.choice = this.arms.worn_pistol && this.rounds.worn_pistol ? 'worn_pistol' : this.choice;
			}

			if (hasDead(Menu.mode)) {
				this.choice = holdOnlyGuns(this.arms, this.homeArms, this.rounds, OnlyGuns) ?? this.choice;
			}

			if (isDebugMode && this.survival) {
				const day = readStoryDay(location.search);

				if (day !== null) {
					this.startAt(this.survival.timeOf(day));
				}
			} else if (isDebugMode) {
				this.debugStart = readDebugStart(location.search);
				this.setTime(this.debugStart.day, this.debugStart.night);

				if (this.debugStart.clock !== null) {
					this.askedClock = this.debugStart.clock;
					this.startAt((this.debugStart.day - 1) * DAY + secondsAt(this.debugStart.clock));
				}
			}

			const tiles = this.systemManager.getSystem(TileSystem);
			const {x, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;
			const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
			const settlement = new Settlement(() => tiles.tiles.values(), MathUtils.getTileSizeInMeters(16), HouseReach * scale, scale, TownBuildMs);
			this.settlement = settlement;
			// everybody has a home: there are no passers-by
			const town: Town = {
				allows: (px, pz) => settlement.allows(px, pz) &&
					!this.systemManager.getSystem(ControlsSystem).collision?.isDeep(px, pz) &&
					!this.systemManager.getSystem(StreetSystem).isOnRoad(px, pz),
				count: (px, pz, radius) => settlement.count(px, pz, radius),
				// nobody else lives in the player's house of the survival story
				getHomes: (px, pz, radius) => settlement.getHomes(px, pz, radius)
					.filter(({x: hx, z: hz}) => !this.survival || Math.hypot(hx - this.survival.home.middle.x, hz - this.survival.home.middle.z) > OwnHouse * scale),
				isHomesOnly: () => true
			};
			this.crowd = new Crowd(looks, Math.random, town);

			if (session.round) {
				this.duel = this.createDuel();
			}

			if (Menu.mode === 'infect') {
				const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
				this.infection = new InfectionGame({
					controls: this.systemManager.getSystem(ControlsSystem),
					getHeight: (px, pz) => heights.getHeightGlobalInterpolated(px, pz, true),
					park: (type, px, pz, heading) => this.systemManager.getSystem(RideSystem).leave(type, {x: px, z: pz, heading}),
					getSaddle: (): Saddle | null => {
						const ride = this.systemManager.getSystem(RideSystem);
						const owned = ride.driven;

						if (owned?.vehicle.type !== 'scooter' || !this.systemManager.getSystem(ControlsSystem).isThirdPerson) {
							return null;
						}

						const {pose, spec} = owned;
						const {collision} = this.systemManager.getSystem(ControlsSystem);
						const under = collision.followDeck(pose, pose.x, pose.z, heights.getHeightGlobalInterpolated(pose.x, pose.z, true) ?? 0);
						const stance = getStance(
							(px, pz) => collision.getWheelHeight(px, pz, under, heights.getHeightGlobalInterpolated(px, pz, true)),
							pose, spec.length, ride.scale
						);

						return stance && {x: pose.x, z: pose.z, turn: pose.heading, scale: ride.scale, lean: pose.lean ?? 0, ...stance};
					},
					getDriven: (): ReturnType<InfectionPlace['getDriven']> => {
						const owned = this.systemManager.getSystem(RideSystem).driven;

						return owned && {type: owned.vehicle.type, pose: owned.pose, spec: owned.spec};
					},
					bleeding: this.bleeding,
					swing: () => this.swings++,
					hunting: this.hunting,
					findSpots: () => this.findHidingSpots(),
					getLanes: () => this.systemManager.getSystem(StreetSystem).nearLanes,
					isMapBuilt: isStreetBuilt,
					isFemale: look => Neighbours[look % (PhoneLike ? 4 : Neighbours.length)].sex === 'female',
					biteRival: this.duel?.bite,
					project: (px, py, pz): {x: number; y: number} | null => {
						const {camera, wrapper} = this.systemManager.getSystem(SceneSystem).objects;
						// the scene is moved so that the camera stays near the middle
						const at = Vec3.project(new Vec3(px + wrapper.position.x, py, pz + wrapper.position.z), camera);

						return at.z > 1 ? null : {x: (at.x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - at.y * 0.5) * window.innerHeight};
					}
				}, DeadLooks);
			}
			// not waited for: the streets fill while it loads
			this.addHero().catch(e => console.warn('The player keeps the look of a passer-by', e));
		} catch (e) {
			console.warn('No people: the model library is not available', e);
		}
	}

	private createDuel(): DuelGame {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;

		return new DuelGame({
			controls, outbreak: this.outbreak,
			getHeight: (x, z): number | null => heights.getHeightGlobalInterpolated(x, z, true),
			isDead: (): boolean => isDead(this.survivor),
			canStand: (x, z): boolean => {
				const ground = heights.getHeightGlobalInterpolated(x, z, true);
				const {collision} = controls;

				return ground !== null && !!collision && !collision.isDeep(x, z) && !collision.isIndoors(x, z, ground);
			},
			onBitten: (share): void => {
				// how many it takes is up to the round, not to the health
				this.grapple.body.hp = Math.max(0.05, this.grapple.body.hp - share);
				this.grapple.calm = 0;
				this.showGrapple();
				controls.playFight(['bitten']);
				controls.jolt(0.6);
			}
		});
	}

	/** @returns how many different people there are */
	private async loadCast(): Promise<number> {
		const bodies = await loadBodies();
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const pace = createPacer();
		// the people of #322 bring their own masked and dead pictures
		const isSimple = bodies.models.some(({dress}) => !dress);
		const {masked, dead} = isSimple ? await loadSkinPictures(bodies.picture) : {masked: null, dead: null};

		await pace();
		this.tall = bodies.models.map(person => person.tall);
		this.faces.push(...bodies.models);
		this.cast = new Cast(
			bodies, masked, dead,
			(x, z) => heights.getHeightGlobalInterpolated(x, z, true),
			(x, z, radius, y) => {
				const ground = heights.getHeightGlobalInterpolated(x, z, true);

				if (ground === null) {
					return 0;
				}

				const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
				// one flies over a car, but does not come to lie in it
				const cars = y < ground + CarHeight * scale ? this.systemManager.getSystem(RideSystem).getObstacleDepth(x, z, radius) : 0;
				const pushed = this.systemManager.getSystem(ControlsSystem).collision.push(x, z, ground, radius);

				return Math.hypot(pushed.x - x, pushed.z - z) + cars;
			}
		);

		// only the game of the first of the dead frightens anybody
		if (Menu.mode === 'infect') {
			const faces = createFaceMaker();

			await this.cast.prepareFaces(pace, faces.fit);
			faces.close();
		}

		return bodies.models.length;
	}

	/** The same for the old engine */
	private async loadPictures(): Promise<number> {
		const people = await loadPeople();

		this.addObjects(people);
		const skins = await loadSkinPictures(people.picture);

		this.addDeadObjects(people, skins.dead);
		this.masked = skins.masked;
		this.people = people;

		return people.models.length;
	}

	private addObjects({models, picture}: People): void {
		const scene = this.systemManager.getSystem(SceneSystem);

		this.tall = models.map(person => person.tall);
		this.faces.push(...models);
		this.objects = models.map((person, look) => {
			const motions = {} as Record<Motion, GenericInstancedObject[]>;

			for (const motion of Object.keys(Frames) as Motion[]) {
				motions[motion] = person[motion].map((model, frame) => {
					const object = new GenericInstancedObject(model);
					object.picture = picture;
					scene.addInstancedObject(`person_${look}_${motion}_${frame}`, object);

					return object;
				});
			}

			return motions;
		});
	}

	private async addHero(): Promise<void> {
		if (this.cast) {
			this.heroBody = await loadHeroBody(this.who);
			this.kinBodies = await loadKin(this.life?.family ?? []);
			return;
		}

		const {picture, tall, ...motions} = await loadHero(this.who);
		this.heroTall = tall;
		const scene = this.systemManager.getSystem(SceneSystem);
		const hero = {} as Record<Motion, GenericInstancedObject[]>;

		for (const motion of Object.keys(Frames) as Motion[]) {
			hero[motion] = motions[motion].map((model, frame) => {
				const object = new GenericInstancedObject(model);
				object.picture = picture;
				scene.addInstancedObject(`person_hero_${motion}_${frame}`, object);

				return object;
			});
		}

		this.hero = hero;
	}

	private addDeadObjects({models}: People, picture: ImageBitmap): void {
		const scene = this.systemManager.getSystem(SceneSystem);

		this.deadObjects = models.slice(0, DeadLooks).map((person, look) => person.Shamble.map((model, frame) => {
			const object = new GenericInstancedObject(model);
			object.picture = picture;
			scene.addInstancedObject(`person_dead_${look}_${frame}`, object);

			return object;
		}));
	}

	/** The dead near the player, and what comes of meeting them (#4) */
	/** The height one of the living or the dead stands at: a deck of a bridge they walked up to, or the ground (#686) */
	private getFeet(one: {x: number; z: number}): number | null {
		const ground = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(one.x, one.z, true);
		const {collision} = this.systemManager.getSystem(ControlsSystem);

		return ground === null || !collision ? ground : collision.followDeck(one, one.x, one.z, ground);
	}

	/** One of them up on a bridge and the player (or their car) under it, or the other way round: out of each other's reach (#686) */
	private isApart(one: {x: number; z: number}, x: number, z: number, height: number, scale: number): boolean {
		const {collision} = this.systemManager.getSystem(ControlsSystem);

		if (!collision?.decks.length) {
			return false;
		}

		const theirs = this.getFeet(one);
		const isOnBridge = collision.getDeckHeight(x, z, height) !== null ||
			theirs !== null && collision.getDeckHeight(one.x, one.z, theirs) !== null;

		return isOnBridge && theirs !== null && Math.abs(theirs - height) > 2 * scale;
	}

	private updateDead(x: number, z: number, scale: number, step: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const walking = controls.walkState === 'walking';
		const moved = this.lastStep ? Math.hypot(x - this.lastStep.x, z - this.lastStep.z) / scale : 0;
		this.lastStep = {x, z};

		const collision: WalkCollision = controls.collision;
		const ground = heights.getHeightGlobalInterpolated(x, z, true);
		const indoors = ground !== null && collision.isIndoors(x, z, ground);
		// behind nailed doors and windows one is neither seen nor heard, and nobody climbs stairs after one
		// shut in a car one is not seen (#309)
		this.isMoving = step > 0 && moved / step > HeardSpeed;
		const street = this.survival && step > 0 ? this.survival.street : null;
		// by the whole of a slow frame, which the game cuts short; set down somewhere else one has not run there
		const pace = moved < SetDown ? moved / Math.max(step, this.frameSeconds) : 0;

		if (street) {
			this.walkStreet(x, z, scale, step, pace);
		}

		const isOutOfReach = this.boarded && this.atHome && indoors || walking && collision.isUpstairs(x, z, controls.feetHeight);
		const player = walking && !controls.isInCar && !isDead(this.survivor) && !isOutOfReach ? {
			moving: step > 0 && moved / step > HeardSpeed,
			indoors: indoors && !this.isInWithDead(x, z, scale),
			...(street ? {noise: street.getNoise(street.now)} : {})
		} : null;
		const around: Around = {
			x, z, scale, seconds: step, player,
			night: isNight(this.story.time, DAY),
			light: this.lit ? this.home : null,
			...(street ? {manner: street.manner, lures: street.lures, lead: street.lead, hasRefuge: true} : {}),
			day: DAY,
			yaw: controls.walkYaw,
			isSeen: (px, pz) => this.isSeenAt(px, pz, SightFar),
			crowd: this.crowd,
			isOut: walker => Boolean(this.survival) || !(isCareful(walker.look) && this.story.time >= DAY),
			allows: (px, pz) => this.settlement.allows(px, pz) && !collision.isDeep(px, pz),
			push: (px, pz, radius, from, who) => {
				const ground = heights.getHeightGlobalInterpolated(px, pz, true);
				// parapets hold those on a bridge, and what is built below does not (#686)
				const feet = ground === null || !who ? ground : collision.followDeck(who, px, pz, ground);

				const next = feet === null ? {x: px, z: pz} : collision.pushOnFoot(from, px, pz, feet, radius);

				// whoever fled left the car there (#1148)
				return this.survival?.blocks.length ? pushOutOf(this.survival.blocks, next.x, next.z, radius / scale, scale) : next;
			}
		};

		const {lat, lon} = MathUtils.meters2degrees(x, z);
		// those of the survival story come by themselves (#1148, StreetDead.ts)
		const herd = this.survival ? 0 : herdSize(this.page) + (isNearPost(getPlaces(), lat, lon) ? PostHerd : 0);

		const out = around.night ? Math.round(herd * Tuning.game.nightHerd) : herd;

		this.outbreak.gather(around, this.duel?.isCalm ? 0 : startRecord.isLight || this.duel ? Math.ceil(out / 2) : out);

		this.outbreak.update(around);
		this.updateRunOver(x, z, step);
		this.updateGrapple(x, z, scale, player ? step : 0);

		if (this.immortal) {
			keepAlive(this.survivor, this.health, step);
			this.grapple.body.hp = 1;
		}

		if (walking && !isDead(this.survivor)) {
			passWound(this.health, this.survivor, step);
		}
	}

	/** One of the dead is under the same roof with nothing in between (#1148): walls hide nobody from that one */
	private isInWithDead(x: number, z: number, scale: number): boolean {
		const home = this.survival?.home;

		if (!home?.isInside(x, z)) {
			return false;
		}

		const {collision, personPosition: eye} = this.systemManager.getSystem(ControlsSystem);

		return this.outbreak.herd.some(dead => home.isInside(dead.x, dead.z) && Math.hypot(dead.x - x, dead.z - z) < HouseLong * scale &&
			collision.isClear(eye, {x: dead.x, y: eye.y, z: dead.z}, true));
	}

	/** Whoever the driven vehicle runs into goes flying (#546) */
	private updateRunOver(x: number, z: number, seconds: number): void {
		for (const {who, x: atX, z: atZ, turn} of this.cast?.gotUp.splice(0) ?? []) {
			this.outbreak.standUp(who as Dead, atX, atZ, turn);
		}

		this.down = this.down.filter(one => {
			one.left -= seconds;

			if (one.left > 0) {
				return true;
			}

			this.outbreak.standUp(one.dead, one.dead.x, one.dead.z, one.dead.heading);

			return false;
		});

		const ride = this.systemManager.getSystem(RideSystem);
		const owned = ride.driven;

		if (!owned) {
			return;
		}

		const {scale} = ride;
		const {x: carX, z: carZ} = owned.pose;
		const under = this.getFeet(owned.pose) ?? 0;
		const hits = findRunOver(this.outbreak.herd.filter(dead => !this.outbreak.isGuest(dead) && !this.isApart(dead, carX, carZ, under, scale)),
			owned.pose, owned.spec, scale);

		if (hits.length === 0) {
			return;
		}

		const controls = this.systemManager.getSystem(ControlsSystem);

		for (const {target, isDead: isKilled, push} of hits) {
			this.bleed(target, owned.pose.x, owned.pose.z, scale);
			this.outbreak.runInto(target, isKilled);
			const isThrown = this.cast?.runOver(target, push, Math.atan2(-push.x, -push.z), isKilled, scale * target.tall, isPhone());

			if (!isThrown && !isKilled) {
				this.down.push({dead: target, left: 3});
			}

			if (isKilled) {
				fell(this.page);
				this.deadVoices.felled(target);
				addDown(gameHud.tally, 'ran');
				this.unwritten.push(countRunOver);
			} else {
				this.deadVoices.struck(target);
			}
		}

		owned.pose.speed *= getRunSpeed(hits.length);
		controls.playCue('body_drop_concrete');
		controls.jolt(Math.min(0.8, 0.3 + Math.abs(owned.pose.speed) / 40));

		if (this.streak.add(hits.length, performance.now() / 1000)) {
			ride.pace.jolt();
		}
	}

	/** What the upper left shows, and the sky follows (#534) */
	private showClock(): void {
		const isGame = hasDead(Menu.mode) && this.story !== null;
		// the test game keeps its fixed sky for pictures, unless a time was asked for
		const isFixed = isDebugMode && !this.survival && this.debugStart?.clock == null && this.askedClock === null;

		gameHud.clock = isGame ? this.story.clock() : null;
		gameHud.minutes = isGame && !isFixed ? minutes(this.story.time) : null;
		gameHud.isNight = isGame && isNight(this.story.time, DAY);
	}

	/** They take hold, and bite when one does not get free in time (#543) */
	private updateGrapple(x: number, z: number, scale: number, step: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const me = {x, z};
		const wasHeld = isHeld(this.grapple);
		this.grapple.holders = this.grapple.holders.filter(dead => this.outbreak.herd.includes(dead));

		// off the ground, in a car or dead: nothing to hold on to
		if (controls.walkState !== 'walking' || controls.isBusy || isDead(this.survivor)) {
			release(this.grapple, me, scale);
		} else {
			for (const dead of this.outbreak.grabbed) {
				if (!this.isApart(dead, x, z, controls.feetHeight, scale)) {
					grab(this.grapple, dead);
				}
			}
		}

		if (!wasHeld && isHeld(this.grapple)) {
			controls.playGrab();
		}

		const bite = passGrapple(this.grapple, me, scale, step);

		if (bite) {
			controls.playFight(['bitten']);
			updateRecords(countBite);
			const [title, text] = {
				coat: ['咬在雨衣上', '雨衣擋住了。快拉開距離。'],
				torn: ['雨衣被咬破了', '下一口就咬到肉了。'],
				hurt: ['你被咬了', '血一直流。躲一陣子會好一些。'],
				dead: ['你被咬死了', '']
			}[bite];
			this.view.showNews(title, text, '');

			if (bite === 'dead') {
				this.survivor.cause = 'bitten';
				this.survivor.food = 0;
			}

			this.save();
		}

		this.showGrapple();
	}

	private showGrapple(): void {
		const {body, presses} = this.grapple;
		const held = isHeld(this.grapple);
		this.systemManager.getSystem(ControlsSystem).setHeld(held);
		// whole and never with a raincoat: nothing to show in the survival story
		this.view.showBody(isDead(this.survivor) || this.survival && body.hp >= 1 ? null : this.survival ? {hp: body.hp, coat: null} : body);
		this.view.showHeld(held ? presses / pressesNeeded(this.grapple) : null);
		this.view.showAgain(isDead(this.survivor));

		if (isDead(this.survivor)) {
			step('end');
		}
	}

	private struggleNow(): void {
		const {x, z} = this.systemManager.getSystem(ControlsSystem).personPosition;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		struggle(this.grapple, {x, z}, scale);
		this.showGrapple();
	}

	/** A new game at once, as the home page's button begins one */
	private playAgain(): void {
		step('again');
		this.isOver = true;
		getGameStorage().removeItem(SaveKey);
		playZombieNext();
		location.reload();
	}

	private updateVoices(x: number, z: number, scale: number, seconds: number): void {
		const calls = this.deadVoices.update({
			herd: this.outbreak.herd, me: {x, z}, scale, seconds, isDown: isDead(this.survivor),
			light: this.lit || this.survival?.street.isLampSeen ? this.home : null
		});
		const controls = this.systemManager.getSystem(ControlsSystem);
		controls.playVoices(calls, scale);

		for (const call of calls) {
			const dead = this.outbreak.herd.find(other => other.x === call.x && other.z === call.z);

			if (dead) {
				this.heard.set(dead, HeardFor);
			}
		}
		controls.setStrain(isDead(this.survivor) ? null : {
			chased: this.outbreak.herd.some(dead => dead.goal && Math.hypot(dead.x - x, dead.z - z) < ChasedWithin * scale),
			hurt: this.health.wound !== 'none' || this.grapple.body.hp < 1,
			low: this.grapple.body.hp < LowHealth,
			tired: this.fighter.stamina < TiredAt
		});
	}

	/** Another day or hour, with the world as it is then (?debug) */
	private setTime(day: number, night: boolean): void {
		this.startAt(storyAt(day, night, DAY));
	}

	private startAt(time: number): void {
		this.survival?.jump();
		this.story = this.createStory(time);
		this.survivor.lived = time;
		this.daySettled = Boolean(this.survival) || time >= DAY;
		// the book only goes forward: it is opened anew and brought up to that day
		this.ledger = {};
		gameSupplies.days = time / DAY;
		this.outbreak.reset();
		this.down = [];
		this.cast?.clearRun();
		gameHud.tally = createTally();
	}

	/** Null without ?debug, and until one is on foot */
	public get debugTools(): DebugTools | null {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (!isDebugMode || !this.story || !this.crowd || controls?.walkState !== 'walking') {
			return null;
		}

		return {
			state: () => ({...whenIs(this.story.time, DAY), immortal: this.immortal, held: this.held}),
			setTime: (day, night): void => this.setTime(day, night),
			setClock: (at): void => {
				this.askedClock = at;
				this.story.time = Math.floor(this.story.time / DAY) * DAY + secondsAt(at);
			},
			drive: (): void => this.systemManager.getSystem(RideSystem).driveNow(),
			give: (kind): void => {
				giveArm(this.arms, this.rounds, kind);
				this.choice = kind;
				controls.pushFightFov();
				controls.playFight(['load']);
				this.save();
			},
			fill: (): void => fill(this.survivor),
			// long enough for all the breath to come back
			rest: (): void => this.fighter.update(60),
			heal: (): void => heal(this.health),
			setImmortal: (on): void => {
				this.immortal = on;
				writeImmortal(getGameStorage(), on);
			},
			bringDead: (count): void => {
				const {x, y, z} = controls.personPosition;
				const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
				const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
				// where they can be seen: no wall between, open fields too
				const allows = (px: number, pz: number): boolean => {
					const feet = heights.getHeightGlobalInterpolated(px, pz, true);

					return feet !== null && controls.collision.isClear({x, y, z}, {x: px, y: feet + ChestHeight * scale, z: pz});
				};

				this.outbreak.bring({x, z, scale, allows}, count, controls.walkYaw);
			},
			clearDead: (): void => {
				this.outbreak.herd = [];
				this.outbreak.isQuiet = true;
			},
			goTo: (where): void => void this.goTo(where),
			restart: (): void => {
				this.isOver = true;
				getGameStorage().removeItem(SaveKey);
				writeImmortal(getGameStorage(), false);
				location.reload();
			}
		};
	}

	private async goTo(where: ShopType | 'home'): Promise<void> {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (where === 'home') {
			controls.teleport(this.home.x, this.home.z);
			return;
		}

		const {x, z} = controls.personPosition;
		const {lat, lon} = MathUtils.meters2degrees(x, z);

		try {
			const place = await findNearest(lat, lon, where);

			if (place) {
				const to = MathUtils.degrees2meters(place.lat, place.lon);
				controls.teleport(to.x, to.y);
			} else {
				this.view.showNews('去不了', '15 公里內沒有。', '');
			}
		} catch (e) {
			this.view.showNews('去不了', '地圖沒有回答，再按一次。', '');
		}
	}

	/** What the address of ?debug asks to have in the hands and in the street, as soon as one stands there */
	private startDebug(): void {
		const {arm, dead} = this.debugStart;
		const tools = this.debugTools;
		this.debugStart = null;

		if (arm) {
			tools.give(arm);
		}

		if (dead > 0) {
			tools.bringDead(dead);
		}
	}

	private updateFight(x: number, z: number, scale: number): void {
		const gun = isGun(this.held);
		const isNear = this.outbreak.herd.some(dead => Math.hypot(dead.x - x, dead.z - z) < (gun ? ShotRange : FightRange) * scale);
		// the crosshair is there whenever a gun is, seen through one's own eyes
		const isAiming = gun && this.systemManager.getSystem(ControlsSystem).isFirstPerson;
		this.isFighting = isNear || this.fighter.stamina < TiredAt;

		// no hand is free at the wheel (#309)
		this.view.showFight(isDead(this.survivor) || this.systemManager.getSystem(ControlsSystem).isBusy ? null :
			getHeldLabel(this.held, this.rounds, this.reload !== null), {
			// the zombie game is for shooting: its buttons are always there (#532)
			isNear: isNear || !this.survival, isOnlyGun: Boolean(OnlyGuns), canAim: canAimWith(this.held), hasChoice: Boolean(OnlyGuns) || nextHeld(this.arms, this.held) !== this.held, isGun: gun, isAiming,
			canReload: this.reload === null && startReload(this.held, this.rounds) !== null
		});
	}

	/** Walk, then hold fire (#575). It waits while one is held or at the wheel */
	private updateLesson(x: number, z: number, scale: number, seconds: number): void {
		const lesson = this.lesson;

		if (!lesson) {
			return;
		}

		const {tally} = gameHud;
		const felled = tally.shot + tally.ran;

		if (isDead(this.survivor) || isHeld(this.grapple) || this.systemManager.getSystem(ControlsSystem).isBusy) {
			lesson.hud.hide();
			lesson.at = null;
			return;
		}

		const walked = lesson.at ? Math.hypot(x - lesson.at.x, z - lesson.at.z) / scale : 0;
		const rounds = lesson.at ? this.swings - lesson.swings : 0;
		const downs = lesson.at ? felled - lesson.felled : 0;
		Object.assign(lesson, {at: {x, z}, swings: this.swings, felled});

		if (passTutorial(lesson.state, seconds, walked, rounds, downs) === 'done') {
			this.endLesson();
		} else {
			lesson.hud.show(lesson.state);
		}
	}

	/** Done or skipped: not again */
	private endLesson(): void {
		getGameStorage().setItem(LessonKey, '1');
		this.lesson?.hud.destroy();
		this.lesson = null;
	}

	/** How far the magazine being changed has got, 0 to 1; null when there is none */
	public get reloadShare(): number | null {
		return this.reload ? Math.min(1, Math.max(0, 1 - this.reload.left / getReloadSeconds(this.reload.gun))) : null;
	}

	public get isReloading(): boolean {
		return this.reload !== null;
	}

	private isFireDown: boolean = false;
	/** The one the held trigger is turning to, and seconds the finger still has the say */
	private turnTo: Dead = null;
	private fingerHold: number = 0;
	private readonly threatEdge = new ThreatEdge();
	private heard: Map<Dead, number> = new Map();

	/** On a phone the held trigger turns round to the dead when none stands in front (#712) */
	private updateAutoTurn(x: number, z: number, scale: number, seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const finger = controls.takeFingerTurn();
		this.fingerHold = finger > FingerTurn ? FingerHold : Math.max(0, this.fingerHold - seconds);

		if (!this.isTouch || !this.isFireDown || this.fingerHold > 0 || !isGun(this.held) || controls.walkState !== 'walking' ||
			controls.isBusy || isDead(this.survivor) || isHeld(this.grapple)) {
			this.turnTo = null;
			return;
		}

		const eye = controls.personPosition;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const chestOf = (dead: Dead): number => {
			const feet = this.getFeet(dead);

			return feet === null ? null : feet + ChestHeight * scale;
		};
		const clear = (dead: Dead): boolean => {
			const y = chestOf(dead);

			return y !== null && !controls.collision.isFloorBetween(eye.x, eye.z, controls.feetHeight, dead.x, dead.z) &&
				controls.collision.isClear(eye, {x: dead.x, y, z: dead.z});
		};

		if (!this.turnTo || !this.outbreak.herd.includes(this.turnTo) || !clear(this.turnTo)) {
			this.turnTo = pickThreat(this.outbreak.herd, eye, controls.walkYaw, scale, clear);
		}

		const target = this.turnTo;

		if (target) {
			const down = Math.atan2(eye.y - chestOf(target), Math.hypot(target.x - eye.x, target.z - eye.z));
			const yaw = Math.atan2(target.z - eye.z, target.x - eye.x);

			controls.turnView(turnStep(controls.walkYaw, yaw, seconds), turnStep(controls.walkPitch, down, seconds));
		}
	}

	/** Seconds until one can step aside again */
	private dodgeWait: number = 0;

	/** A flick of the walking thumb, or A or D twice (#713) */
	private updateDodge(x: number, z: number, scale: number, seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const side = controls.takeDodge();
		this.dodgeWait = Math.max(0, this.dodgeWait - seconds);

		if (!side || this.dodgeWait > 0 || controls.isBusy || isDead(this.survivor) || isHeld(this.grapple)) {
			return;
		}

		const {dodgeDistance, dodgeSeconds, dodgeRest} = Tuning.game;
		this.dodgeWait = dodgeSeconds + dodgeRest;
		controls.dodge(side, dodgeDistance, dodgeSeconds);
		dodgeLunges(this.outbreak.herd, {x, z}, scale);
	}

	/** Seconds until one can push again */
	private pushWait: number = 0;

	/** Those a push would reach from here; none while one is held, at the wheel, dead or upstairs */
	private getPushTargets(x: number, z: number, scale: number): Dead[] {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (controls.walkState !== 'walking' || controls.isBusy || isDead(this.survivor) || isHeld(this.grapple) ||
			controls.collision.isUpstairs(x, z, controls.feetHeight)) {
			return [];
		}

		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;

		return pushTargets(this.outbreak.herd, {x, z}, scale, dead => {
			const feet = this.getFeet(dead);

			return feet !== null && !this.isApart(dead, x, z, controls.feetHeight, scale) &&
				controls.collision.isClear(controls.personPosition, {x: dead.x, y: feet + ChestHeight * scale, z: dead.z});
		});
	}

	private pushNow(): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const {x, z} = controls.personPosition;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const targets = this.pushWait > 0 ? [] : this.getPushTargets(x, z, scale);

		if (targets.length === 0) {
			return;
		}

		this.pushWait = Tuning.game.pushRest;
		pushOff(targets, {x, z}, scale, (px, pz) => this.settlement.allows(px, pz) && !controls.collision.isDeep(px, pz));
		controls.playFight(['swing']);
		this.view.showPush(false);
	}

	private updatePush(x: number, z: number, scale: number, seconds: number): void {
		this.pushWait = Math.max(0, this.pushWait - seconds);
		this.view.showPush(this.pushWait === 0 && this.getPushTargets(x, z, scale).length > 0);
	}

	/** Red at the edge towards those one cannot see (#712) */
	private updateThreatEdge(x: number, z: number, scale: number, seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const halfView = Math.atan(Math.tan(MathUtils.toRad(camera.effectiveFov) / 2) * camera.aspect);

		for (const [dead, left] of this.heard) {
			if (left > seconds) {
				this.heard.set(dead, left - seconds);
			} else {
				this.heard.delete(dead);
			}
		}

		this.threatEdge.show(!this.isTouch || controls.isBusy || isDead(this.survivor) ? [] :
			findCues(this.outbreak.herd, {x, z}, controls.walkYaw, scale, halfView, dead => this.heard.has(dead)));
	}

	/** The trigger or the button, pressed or let go */
	private press(isDown: boolean): void {
		this.isFireDown = isDown;

		if (!isDown) {
			letGo(this.trigger);
		} else if (isAutomatic(getHeld(this.arms, this.choice))) {
			pull(this.trigger);
		} else {
			this.swingNow();
		}
	}

	/** A gun that goes on firing while the trigger is held (#571), once a frame while one is on foot */
	private updateBurst(x: number, z: number, scale: number, seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const canShoot = isAutomatic(this.held) && !controls.isBusy && !isDead(this.survivor);

		if (!canShoot) {
			letGo(this.trigger);
		}

		const rounds = canShoot && isGun(this.held) && !this.reload ? this.rounds[this.held] ?? 0 : 0;

		for (let shots = stepTrigger(this.trigger, seconds, rounds,
			this.held === 'mg3' ? Tuning.game.mg3Rate : Tuning.game.smgRate); shots > 0; shots--) {
			this.shootNow(x, z, scale);
		}

		// the view goes up with the gun and comes down again by just as much
		const climb = getClimb(this.trigger, this.held === 'mg3' ? Tuning.game.mg3Climb : Tuning.game.smgClimb) * getAimClimb(this.aim);
		controls.liftView(climb - this.climb);
		this.climb = climb;

		this.recordWait -= seconds;

		if (this.recordWait <= 0) {
			this.writeRecords();
		}
	}

	private get stance(): Stance {
		return {
			isMoving: this.isMoving, isHurt: this.grapple.body.hp < LowHealth,
			isCrouching: this.systemManager.getSystem(ControlsSystem).isCrouching
		};
	}

	/**
	 * Along the sights while R or the right button is held (#567); on a phone while it fires, so that no finger more is
	 * needed. A run, a magazine being changed, hands on one, a car or death bring the gun down
	 */
	private updateAim(seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		this.triggerHeld = this.trigger.isHeld ? this.triggerHeld + seconds : 0;

		const isAsked = this.isAimHeld || this.isTouch && !getFireOnly() && this.triggerHeld > TouchAimAfter;
		const isAiming = isAsked && canAimWith(this.held) && !this.reload && controls.walkState === 'walking' && !controls.isBusy &&
			!isDead(this.survivor) && !isHeld(this.grapple) && !controls.isRunKeyDown;

		this.aim = stepAim(this.aim, isAiming, seconds);
		// changing the magazine takes a moment: whoever goes on holding stays in their own eyes for it
		controls.setAim(isAiming || isAsked && this.reload !== null, this.aim);

		this.breathTime += seconds;
		const {yaw, pitch} = getBreathSway(this.breathTime, this.aim, this.stance);
		controls.liftView(pitch - this.breathSway.pitch, yaw - this.breathSway.yaw);
		Object.assign(this.breathSway, {yaw, pitch});
	}

	private writeRecords(): void {
		this.recordWait = RecordEvery;

		if (this.unwritten.length > 0) {
			const total = countTally(gameHud.tally);
			this.unwritten.push(records => {
				records.best = Math.max(records.best, total);
			});
			const changes = this.unwritten.splice(0);
			updateRecords(records => changes.forEach(change => change(records)));
		}
	}

	/** One round of a burst */
	private shootNow(x: number, z: number, scale: number): void {
		if (!isGun(this.held)) {
			return;
		}

		const controls = this.systemManager.getSystem(ControlsSystem);
		const weapon = this.held;
		const holder = this.grapple.holders[0];
		const off = scatter(getAimSpread(this.aim, this.trigger.heat, this.stance));
		const yaw = controls.walkYaw + off.yaw;
		const pitch = controls.walkPitch + off.pitch;
		const hits = holder ? [holder] : shootThrough({x, z}, this.outbreak.herd, BurstReach * scale, BurstThrough,
			target => this.isInLine(target, yaw, pitch, scale));

		this.rounds[weapon]--;
		this.swings++;
		this.outbreak.noise(getBlow(weapon).noise, x, z, hits.length ? CalledByHit : CalledByMiss);

		if (hits.length === 0) {
			controls.playBurst(null);
			this.unwritten.push(records => countStrike(records, weapon, false, false));
			return;
		}

		hits.forEach((target, i) => {
			const isHeadShot = !holder && controls.isFirstPerson && this.isAtHead(target, scale, yaw, pitch);

			if (i === 0) {
				controls.playBurst(isHeadShot ? 'head' : 'body');
			}

			this.bleed(target, x, z, scale);
			const isDown = this.outbreak.strike(target, weapon, x, z, scale, isHeadShot);
			this.unwritten.push(records => (
				// one round, however many it goes through
				i === 0 ? countStrike(records, weapon, true, isDown, isHeadShot) : countThrough(records, weapon, isDown, isHeadShot)
			));
			this.view.showHit(isHeadShot ? 'head' : isDown ? 'down' : 'hit');

			if (isDown) {
				addDown(gameHud.tally, isHeadShot ? 'head' : 'shot');
				this.putDown(target, x, z);
			} else {
				this.deadVoices.struck(target);
			}
		});
	}

	/** Whether a round that way goes through that one, with no wall between */
	private isInLine(target: {x: number; z: number; tall?: number}, yaw: number, pitch: number, scale: number): boolean {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const eye = controls.personPosition;
		const feet = this.getFeet(target);
		const slack = this.isTouch ? TouchSlack * (1 - this.aim * 0.6) : undefined;

		// from behind the shoulder the view looks down on them: only the side counts
		return feet !== null && (controls.isFirstPerson ?
			aimsAtBody(eye, yaw, pitch, target, feet, scale, slack) :
			aimsAtBody(eye, yaw, Math.atan2(eye.y - feet - ChestHeight * scale, Math.hypot(target.x - eye.x, target.z - eye.z)), target, feet, scale, slack)) &&
			!controls.collision.isFloorBetween(eye.x, eye.z, controls.feetHeight, target.x, target.z) &&
			controls.collision.isClear(eye, {x: target.x, y: feet + ChestHeight * scale, z: target.z});
	}

	private readonly isTouch: boolean = window.matchMedia('(pointer: coarse)').matches;

	private putDown(target: Dead, x: number, z: number): void {
		this.cast?.fell(target, Math.atan2(x - target.x, z - target.z));
		fell(this.page);
		this.deadVoices.felled(target);
	}

	private reloadNow(): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (this.reload || controls.walkState !== 'walking' || controls.isBusy || isDead(this.survivor)) {
			return;
		}

		this.reload = startReload(getHeld(this.arms, this.choice), this.rounds);

		if (this.reload) {
			controls.playReload(this.reload.left);
		}
	}

	/** An empty gun is changed by itself (#550) */
	private updateReload(seconds: number): void {
		if (this.reload) {
			this.reload = stepReload(this.reload, this.held, this.rounds, seconds);
		}

		if (!this.reload && isGun(this.held) && !this.rounds[this.held]) {
			this.reloadNow();
		}
	}

	/** Whether that one is in the sights: looked at, high and low too, and no wall between */
	private isInSights(target: {x: number; z: number}, x: number, z: number, scale: number): boolean {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const feet = this.getFeet(target);

		if (feet === null) {
			return false;
		}

		const {y} = controls.personPosition;
		const chest = feet + ChestHeight * scale;
		const distance = Math.hypot(target.x - x, target.z - z);
		const down = Math.atan2(y - chest, distance);

		return Math.abs(controls.walkPitch - down) < AimSlack + Math.atan2(HalfBody * scale, distance) &&
			controls.collision.isClear({x, y, z}, {x: target.x, y: chest, z: target.z});
	}

	/** One swing or shot: it costs breath, is heard, and lands on whoever of the dead stands in front */
	private swingNow(): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (controls.walkState !== 'walking' || controls.isBusy || isDead(this.survivor)) {
			return;
		}

		const {x, z} = controls.personPosition;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		this.held = getHeld(this.arms, this.choice);

		if (this.reload?.gun === this.held) {
			return;
		}

		if (isGun(this.held) && !this.rounds[this.held]) {
			controls.playFight(['empty']);
			this.reloadNow();
			return;
		}

		// held: a weapon strikes whoever has hold, wherever one looks; bare hands only push
		const holder = this.grapple.holders[0];

		if (holder && !this.held) {
			this.struggleNow();
			return;
		}

		const yaw = holder ? Math.atan2(holder.z - z, holder.x - x) : controls.walkYaw;
		// A knife does not go through the floor; from a window one can still shoot
		const herd = !isGun(this.held) && controls.collision.isUpstairs(x, z, controls.feetHeight) ? [] : this.outbreak.herd;
		const blow = swing(this.fighter, this.held, {x, z, yaw}, holder ? [holder] : herd, scale,
			this.rounds, target => Boolean(holder) || !isGun(this.held) || this.isInSights(target, x, z, scale));

		if (!blow) {
			return;
		}

		this.swings++;
		controls.pushFightFov();
		this.outbreak.noise(blow.noise, x, z);

		const weapon = this.held ?? 'hand';

		if (!blow.hit) {
			controls.playFight(blow.sounds);
			updateRecords(records => countStrike(records, weapon, false, false));
			return;
		}

		this.bleed(blow.hit, x, z, scale);
		// the head only counts for a gun looked along
		const isHeadShot = !holder && isGun(this.held) && controls.isFirstPerson && this.isAtHead(blow.hit, scale);
		// a skull sounds sharper than a body
		controls.playFight(isHeadShot ? blow.sounds.map(name => name === 'hit_body' ? 'hit_head' : name) : blow.sounds);
		const isDown = this.outbreak.strike(blow.hit, weapon, x, z, scale, isHeadShot);
		updateRecords(records => countStrike(records, weapon, true, isDown, isHeadShot));
		this.view.showHit(isHeadShot ? 'head' : isDown ? 'down' : 'hit');

		if (holder) {
			shakeOff(this.grapple, holder, {x, z}, scale);
		}

		if (isDown) {
			addDown(gameHud.tally, isHeadShot ? 'head' : 'shot');
			this.putDown(blow.hit, x, z);
			this.view.showNews('倒了一隻', isGun(this.held) ? '槍聲傳得很遠，附近幾條街的都會過來。' : '打鬥聲會把附近的引過來。', '');
		} else {
			this.deadVoices.struck(blow.hit);
		}
	}

	private isAtHead(
		target: {x: number; z: number; tall?: number}, scale: number,
		yaw: number = this.systemManager.getSystem(ControlsSystem).walkYaw, pitch: number = this.systemManager.getSystem(ControlsSystem).walkPitch
	): boolean {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const feet = this.getFeet(target);

		return feet !== null &&
			aimsAtHead(controls.personPosition, yaw, pitch, target, feet, scale);
	}

	/** Before the blow drives it back */
	private bleed(target: {x: number; z: number}, x: number, z: number, scale: number): void {
		const ground = this.getFeet(target);
		const distance = Math.hypot(target.x - x, target.z - z);

		// nobody takes them in the old engine: a few are kept
		if (ground !== null && distance > 0 && this.bleeding.length < 8) {
			this.bleeding.push({
				x: target.x, y: ground + ChestHeight * scale, z: target.z,
				dx: (target.x - x) / distance, dz: (target.z - z) / distance, scale
			});
		}
	}

	private drawDead(instances: Map<GenericInstancedObject, number[]>, originX: number, originZ: number, scale: number): void {
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;

		const {collision} = this.systemManager.getSystem(ControlsSystem);

		for (const dead of this.outbreak.herd) {
			const ground = this.getFeet(dead);
			// one may have turned in the player's house (#1148)
			const height = this.survival && ground !== null ? collision?.getFloorHeight(dead.x, dead.z, ground + 0.5 * scale) ?? ground : ground;

			if (height === null) {
				continue;
			}

			if (this.cast) {
				this.cast.putDead(
					dead, dead.look, {x: dead.x, y: height, z: dead.z, turn: dead.heading, scale: scale * dead.tall}, dead.wait, dead.hits,
					dead.goal && {x: dead.goal.x, y: height + EyeHeight * scale, z: dead.goal.z}, dead.tint
				);
				continue;
			}

			const frames = this.deadObjects[dead.look];
			const object = frames[Math.floor(dead.phase * frames.length)];
			const list = instances.get(object) ?? [];
			list.push(dead.x - originX, height, dead.z - originZ, scale * this.tall[dead.look] * dead.tall, dead.heading);
			instances.set(object, list);
		}
	}

	/** A careful person's still picture, made the first time it is needed */
	private maskedObject(look: number, motion: Motion, frame: number): GenericInstancedObject {
		const name = `person_masked_${look}_${motion}_${frame}`;
		let object = this.maskedObjects.get(name);

		if (!object) {
			const {gloved} = this.people.models[look];
			object = new GenericInstancedObject({...this.people.models[look][motion][frame], color: gloved});
			object.picture = this.masked;
			this.systemManager.getSystem(SceneSystem).addInstancedObject(name, object);
			this.maskedObjects.set(name, object);
		}

		return object;
	}

	/** 第一天天黑前店還開著，拿東西要付錢 */
	private shopsOpen(): boolean {
		return Boolean(this.survival) || !nobodyAlive() && this.story.time < DAY;
	}

	private talk(x: number, z: number, scale: number, deltaTime: number): void {
		this.talkWait -= deltaTime;

		if (this.talkWait > 0 || this.talkWithKin(x, z, scale)) {
			return;
		}

		if (this.survival?.talkAtHome(x, z, scale, isHungry(this.table, this.stash)) || this.survival?.overhear(x, z, scale)) {
			this.talkWait = TalkPause;
			return;
		}

		const walker = this.findNear(x, z, TalkDistance * scale);

		if (!walker) {
			return;
		}

		const {look, resident} = walker;
		const index = this.crowd.walkers.indexOf(walker);

		if (this.survival) {
			this.survival.talk(resident?.id ?? String(index), this.nameOf(walker));
			this.talkWait = TalkPause;
			return;
		}

		// places in the crowd change hands, a neighbour stays the same one
		const key = resident?.id ?? String(index);
		const speaker: Speaker = this.speakers.get(key) ?? {seed: index, careful: isCareful(look)};
		this.speakers.set(key, speaker);
		const checked = this.checked.get(key);
		// who has a wound that others can see talks about nothing else
		const lines = checked === 'caught' ? CaughtLines : checked ? OffendedLines : this.suspected ? SuspectLines :
			resident ? woundLines(this.armsOf(walker)) : null;
		const hoards = !lines && this.survivor.meals >= Hoard && !speaker.careful && this.story.time < DAY && !speaker.teased;
		const name = this.nameOf(walker);

		if (lines) {
			speaker.said = (speaker.said ?? speaker.seed) + 1;
			this.view.say(lines[speaker.said % lines.length], name);
		} else {
			this.view.say(hoards ? LINES.hoard[index % LINES.hoard.length] : lineFor(speaker.careful ? speaker : Object.assign(speaker, {lines: 'month'}), 2), name);
		}

		speaker.teased = speaker.teased || hoards;
		this.talkWait = TalkPause;
	}

	/** The nearest of the neighbours within reach, map units */
	private findNear(x: number, z: number, reach: number, fits: (walker: Walker) => boolean = (): boolean => true): Walker | null {
		let found: Walker = null;

		for (const walker of this.crowd.walkers) {
			const distance = Math.hypot(walker.x - x, walker.z - z);

			if (!walker.hidden && distance < reach && fits(walker)) {
				[found, reach] = [walker, distance];
			}
		}

		return found;
	}

	private nameOf({look, resident}: Walker): string {
		const face = this.faces[look];

		return resident && face ? nameOf(resident.id, face.sex, face.age) : '';
	}

	/** The arms of a neighbour: what is written about them and what is drawn on them */
	private armsOf(walker: Walker): Hurt {
		const {id} = walker.resident;
		const isBitten = this.outbreak.sick.has(id) || Boolean(this.page) && fateOf(this.page, id) === 'bitten';

		if (!walker.hurt) {
			walker.hurt = hurtOf(id, isBitten);
		} else if (isBitten && walker.hurt.kind !== 'bite') {
			walker.hurt = bittenNow(walker.hurt);
		}

		return walker.hurt;
	}

	/** With bones the bags hang in the hands, wherever those are */
	private carryInHands(walker: Walker, wary: boolean, place: Place, eyes: Eye | null, hasBags: boolean = true): void {
		const carry = {L: hasBags && wary ? 1 : 0, R: hasBags && (wary || walker.look % 6 === 0) ? 1 : 0};
		const arms = walker.resident && {hurt: this.armsOf(walker), isShowing: walker.showing > 0};
		const raised = arms?.isShowing ? armBone(arms.hurt) : null;

		// the bag of the arm that is held up stands on the ground meanwhile
		if (raised && carry[raised]) {
			const aside = (raised === 'L' ? -BagAside : BagAside) * place.scale;

			carry[raised] = 0;
			this.standing.push({x: place.x + Math.cos(place.turn) * aside, z: place.z - Math.sin(place.turn) * aside, heading: place.turn});
		}

		const man = this.cast.putPerson(walker, walker.look, wary, place, eyes, carry, arms);

		for (const side of ['L', 'R'] as const) {
			if (carry[side]) {
				this.hands.push({man, side, ground: place.y, scale: place.scale});
			}
		}
	}

	/** What is put away at home in the survival story (#1148) stands there in bags, more of them the more there is */
	private putStash(): void {
		const spot = this.survival?.home.stash;
		const ground = spot && this.getFeet(spot);

		if (!spot || ground === null) {
			return;
		}

		const {x, y, z} = spot;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const count = Math.min(StashBags, Math.ceil(bagLoad(this.stash, this.stash.medicine) / 3));

		for (let i = 0; i < count; i++) {
			const [dx, dz] = [(i % 2 - 0.5) * 0.3, (Math.floor(i / 2) - 0.5) * 0.3];

			this.standing.push({x: x + dx * scale, z: z + dz * scale, heading: i * 1.9, y: y - ground});
		}
	}

	private hangBags(): void {
		this.bags = [...this.standing, ...this.hands.map(({man, side, ground, scale}) => {
			const {x, y, z} = man.hand(side);

			return {x, z, heading: man.turn, y: y - ground - BagHandle * scale};
		})];
	}

	/** Careful ones carry what they could get with both hands; some of the others are just back from the market */
	private carry({x, z, heading, look}: Walker, wary: boolean, scale: number): void {
		const sides = wary ? [-1, 1] : look % 6 === 0 ? [1] : [];

		for (const side of sides) {
			this.bags.push({
				x: x + Math.cos(heading) * BagAside * side * scale,
				z: z - Math.sin(heading) * BagAside * side * scale,
				heading,
				y: BagLift * scale
			});
		}
	}

	/** The numbers in the corner: residents from the book of households, less those the dead have got */
	/** Brings the book up to today where the player is, and says what happened while they were away */
	private updatePage(x: number, z: number): void {
		// nobody of this town has been bitten yet: the book is of a month into the outbreak
		if (this.survival) {
			this.page = {day: Math.floor(this.story.time / DAY), bitten: 0, dead: 0, gone: 0};
			return;
		}

		const {lat, lon} = MathUtils.meters2degrees(x, z);
		const key = cellKey(lat, lon);
		const kind = this.ledger[key] ? undefined : this.cellKind(key, lat, lon);
		// until the map has said what the cell is, its page is not written down
		this.page = touch(this.ledger[key] || kind ? this.ledger : {}, key, this.story.time / DAY, kind);

		if (this.away >= 0.5) {
			const share = (part: number): number => Math.round(part * 100);
			this.view.showNews(
				`你離開了 ${Math.round(this.away)} 天`,
				`這一帶大約 ${share(this.page.dead)}% 的人變了殭屍，沒受傷的剩 ${share(unhurt(this.page))}%。`, ''
			);
			this.away = 0;
		}
	}

	/** Undefined while the map is being asked */
	private cellKind(key: string, lat: number, lon: number): CellKind | undefined {
		if (!this.cellKinds.has(key)) {
			this.cellKinds.set(key, undefined);
			const {lat: midLat, lon: midLon} = cellCentre(lat, lon);

			readCellKind(midLat, midLon).then(
				kind => this.cellKinds.set(key, kind),
				() => setTimeout(() => this.cellKinds.delete(key), AskAgain)
			);
		}

		return this.cellKinds.get(key);
	}

	/** Gone to the dead, by the book */
	private isFallen(walker: Walker): boolean {
		return this.page && walker.resident &&
			fateOf(this.page, walker.resident.id) === 'dead';
	}

	private countAlive(x: number, z: number, scale: number, deltaTime: number): void {
		this.countWait -= deltaTime;

		if (this.countWait > 0) {
			return;
		}

		this.countWait = CountEvery;
		const residents = this.settlement.countResidents(x, z, CountRadius * scale);
		const {gone, sick, herd} = this.outbreak;
		// no building loaded yet is not the same as nobody
		const {bitten, dead, gone: lost} = this.page;
		setCounts(residents > 0 ? {
			alive: Math.max(0, Math.round(residents * (1 - dead - lost)) - gone.size),
			infected: Math.round(residents * bitten) + sick.size,
			zombie: Math.max(herd.length, Math.round(residents * dead))
		} : null);
	}

	/** Looking under the sleeve of whoever stands right there, once per person */
	private updateInspect(x: number, z: number, scale: number): void {
		const near = isDead(this.survivor) ? null : this.findNear(x, z, InspectReach * scale, ({resident}) => (
			resident && !this.checked.has(resident.id)
		));

		this.view.showAction('I', near ? '查看手臂' : null, () => {
			const {id} = near.resident;
			const hurt = this.armsOf(near);
			const {title, text} = describeHurt(hurt);

			this.checked.set(id, hurt.kind === 'bite' ? 'caught' : 'offended');
			this.view.showNews(`${this.nameOf(near)}：${title}`, text, '');
			// rolls the sleeve up and holds the arm out, then turns away either way
			near.showing = ShowSeconds;
		});
	}

	/** Taking or using medicine in front of others gives one away (#17 A5) */
	private noticeMedicine(): void {
		const {x, z} = this.systemManager.getSystem(ControlsSystem).personPosition;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const seen = this.crowd.walkers.some(walker => (
			!walker.hidden && Math.hypot(walker.x - x, walker.z - z) < SeenReach * scale
		));

		if (seen && !this.suspected) {
			this.suspected = true;
			this.view.showNews('被看到了', '旁邊的人看到你拿藥，開始躲著你。', '');
		}
	}

	/** Night, and the lamp at home that the dead can see (#4) */
	private updateNight(x: number, z: number, scale: number): void {
		const night = isNight(this.story.time, DAY);
		const atHome = this.home && Math.hypot(x - this.home.x, z - this.home.z) / scale <= HomeRange;

		if (night && !this.wasNight) {
			this.view.showNews('天黑了', this.lit ? '家裡的燈還亮著，外面看得到。' : '別開燈。外面看得到光。', '');
		}

		this.wasNight = night;
		this.view.showNight(night, this.lit && atHome);
		this.view.showAction('L', atHome && !isDead(this.survivor) ? (this.lit ? '關燈' : '開燈') : null, () => {
			this.lit = !this.lit;
		});
	}

	/** How the player is doing, with the way home and what can be done there */
	private updateHome(x: number, z: number, scale: number): void {
		// the survival story has a house for the player (#1148), wherever one set out from
		this.home = this.survival?.home.middle ?? this.home ?? asHome({x, z}, Config.StartPosition);
		const away = Math.hypot(x - this.home.x, z - this.home.z) / scale;
		const atHome = away <= HomeRange;
		this.atHome = atHome;
		const canBoard = atHome && !this.boarded && !isDead(this.survivor) && (this.arms.tool || this.homeArms.tool || this.arms.bat || this.homeArms.bat);

		this.view.showAction('N', canBoard ? '釘門窗' : null, () => {
			this.boarded = true;
			this.save();
		});
		const stored = atHome && !OnlyGuns ? findStored(this.arms, this.homeArms, this.survivor) : null;

		this.view.showAction('Z', stored && `拿出${ArmLabels[stored]}`, () => {
			this.choice = takeStored(this.arms, this.homeArms, this.survivor) ?? this.choice;
		});
		const move = atHome ? homeMove(this.stash, this.survivor, this.health, OnlyGuns ? {} : this.arms) : null;
		const {survivor, health, stash, arms, homeArms, boarded, lit} = this;
		this.view.showStatus(describeStatus({survivor, health, stash, arms, homeArms, away, atHome, boarded, lit, day: DAY, today: this.survival?.getToday(this.story.time),
			held: getHeldLabel(this.held, this.rounds, this.reload !== null), stamina: this.fighter.stamina, isFighting: this.isFighting,
			family: this.life?.family.length ? `${this.life.family.length} 人${isHungry(this.table, this.stash) ? '，在挨餓' : ''}` : undefined
		}));
		if (isDead(survivor)) {
			this.view.showDesk(null);
		} else {
			this.view.showDesk({
				day: this.survival ? this.survival.getToday(this.story.time) : Math.floor(survivor.lived / DAY) + 1,
				time: this.story.clock().slice(-5),
				food: Math.ceil(survivor.food * 100),
				stamina: Math.floor(this.fighter.stamina),
				meals: survivor.meals,
				wound: health.wound,
				woundDays: Math.max(0, health.left / DAY),
				isHungry: survivor.food <= HungryAt,
				held: getHeldLabel(this.held, this.rounds, this.reload !== null),
				isGun: isGun(this.held),
				away,
				atHome,
				heading: MathUtils.toDeg(this.systemManager.getSystem(ControlsSystem).northDirection)
			});
		}

		this.view.showEat(wantsFood(survivor), survivor.meals > 0 && !isDead(survivor));
		this.view.showHome(move && move.label);
	}

	/** Out of a police station or an army post: the gun goes straight into the hands */
	private takeFromPost(): void {
		const {gun} = Posts[this.post.post];

		if (takeGun(this.arms, hasRoomForArm(this.arms), this.rounds, this.survivor, gameSupplies, this.post)) {
			this.choice = gun;
			this.systemManager.getSystem(ControlsSystem).playFight(['load']);
			this.save();
		}
	}

	/** What the police station or army post has: said once on coming there, and a button when there is something to take */
	private updatePost(): void {
		const say = (note: string, title: string, text: string): void => {
			if (this.postNote !== note) {
				this.postNote = note;
				this.view.showNews(title, text, '');
			}
		};

		const {post} = this.post;
		const {name} = Posts[post];
		const find = this.shopsOpen() ? null :
			findGun(this.arms, hasRoomForArm(this.arms), this.rounds, this.survivor, gameSupplies, this.post);
		const site = siteKey(this.post.site);

		if (this.shopsOpen()) {
			say(`${site} open`, name, post === 'police' ? '還有人值班，槍櫃鎖著。' : '門口有衛兵，進不去。');
		} else if (find?.isFull) {
			say(`${site} full`, name, `有一把${ArmLabels[find.gun]}，可是你手上滿了。先把傢伙放回家。`);
		} else if (find) {
			say(site, name, post === 'police' ? '人都不在了。槍聲會引來附近的。' : '裡面原本很多人，現在都在附近走動。');
		} else if (getLoose(gameSupplies, this.post.site).guns + getLoose(gameSupplies, this.post.site).rounds === 0) {
			say(`${site} empty`, name, '撿得到的都拿光了，剩下的鎖在槍櫃裡，打不開。');
		}

		const parts = find && !find.isFull && [
			find.takesGun && ArmLabels[find.gun], find.rounds > 0 && `子彈 ${find.rounds} 發`
		].filter(Boolean).join('、');

		this.view.showSearch(parts ? `拿${parts}` : null);
	}

	/** A search button at a hardware shop, or beside a home, that still has something */
	private updateSearch(x: number, z: number, scale: number): void {
		const reach = SearchRange * scale;
		const {lat, lon} = MathUtils.meters2degrees(x, z);
		// nothing to be had there but weapons
		this.post = OnlyGuns ? null : findPost(getPlaces(), lat, lon);
		const hardware = findHardware(getPlaces(), gameSupplies, lat, lon, ShopReach);
		// the middle of a big building is far from its walls
		const home = !hardware && this.settlement.getHomes(x, z, 40 * scale).find(home => (
			Math.hypot(Math.max(0, Math.abs(x - home.x) - home.halfX), Math.max(0, Math.abs(z - home.z) - home.halfZ)) <= reach
		));
		this.beside = hardware || (home ? {building: home.building} : null);
		const found = this.beside && !OnlyGuns && findArm(this.arms, this.survivor, gameSupplies, this.beside);

		if (this.post) {
			this.updatePost();
			this.updateLeft(home ? home.building : null);
			return;
		}

		this.postNote = '';
		this.view.showSearch(found ? `拿${found.label}` : null);
		this.updateLeft(home ? home.building : null);
	}

	/** An empty home can be turned over for food and medicine, at the risk of a cut from the tin roofing */
	private updateLeft(building: LedgerBuilding | null): void {
		const found = building && findLeft(gameSupplies, building, this.survivor, this.health);

		this.view.showAction('O', found ? `翻空屋：${found}` : null, () => {
			takeLeft(gameSupplies, building, this.survivor, this.health);

			// the same house cuts whoever turns it over
			if (getShare(siteKey({building})) < CutShare && hurt(this.health, 'cut', DAY)) {
				this.view.showNews('割傷了', '翻東西被鐵皮劃了一道。這不是咬的，可是別人看不出來。', '');
			}
		});
	}

	/** Whoever is at home does not put up with strangers (#14) */
	private updateHouseholder(x: number, z: number, scale: number, seconds: number): void {
		if (nobodyAlive()) {
			this.householder.clear();
			return;
		}

		const controls = this.systemManager.getSystem(ControlsSystem);
		const {collision} = controls;
		const reaction = this.householder.update({
			x, z, feet: controls.feetHeight, scale, seconds,
			isFree: !controls.isBusy && !isDead(this.survivor) && !isHeld(this.grapple)
		}, {
			collision,
			getHome: id => this.settlement.getHomes(x, z, HouseSearch * scale).find(home => home.id === id) ?? null,
			isEmpty: ({building}) => !this.survival && isEmptyHome(building),
			isAway: id => this.outbreak.gone.has(id) || Boolean(this.page) && fateOf(this.page, id) === 'dead' ||
				this.crowd.walkers.some(walker => !walker.hidden && walker.resident?.id === id),
			isOwn: id => id === this.survival?.home.houseId || Boolean(this.home) && collision.findRoom(this.home.x, this.home.z)?.houseId === id,
			isCareful: look => this.suspected || (this.survival ? this.isHurt : isCareful(look)),
			lookOf: id => this.crowd.lookOf(id),
			say: (line, walker): void => {
				this.view.say(line, this.nameOf(walker));
				this.talkWait = TalkPause;
			},
			putOut: (px, pz): void => controls.stepTo(px, pz),
			playDoor: (isShutter): void => controls.playDoorSound(isShutter ? 'shutter_roll' : 'door_creak')
		});

		if (reaction === 'out') {
			this.view.showNews('被趕出來了', '這家有人在，門也鎖上了。', '');
		}
	}

	/** Bitten or bleeding, for all to see */
	private get isHurt(): boolean {
		return this.grapple.body.hp < 1 || this.health.wound !== 'none';
	}

	/** Medicine onto the wound */
	private updateMedicine(): void {
		this.view.showAction('U', !isDead(this.survivor) && canTreat(this.health) ? '上藥' : null, () => {
			treat(this.health, DAY);
			this.noticeMedicine();
		});
	}

	/** The family finds its places in the house, and the vehicle its place at the door (#292) */
	private settle(scale: number, deltaTime: number): void {
		if (this.kin || !this.home || !this.life) {
			return;
		}

		const collision: WalkCollision = this.systemManager.getSystem(ControlsSystem).collision;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const street = this.systemManager.getSystem(StreetSystem);
		const {x, z} = this.home;
		const room = collision.findRoom(x, z);
		this.kinWait += deltaTime;

		// the house opens a moment after the street around it: a home with no room is taken for one in the open
		if (!room && (!collision.isLoaded(x, z) || this.kinWait < RoomWait)) {
			return;
		}

		const ground = (px: number, pz: number): number => heights.getHeightGlobalInterpolated(px, pz, true);
		const isClear = (px: number, pz: number, feet: number, radius: number): boolean => {
			const pushed = collision.push(px, pz, feet, radius * scale);

			return Math.hypot(pushed.x - px, pushed.z - pz) < 0.01;
		};
		const spots = standingSpots(this.home, this.life.family.length, (px, pz, radius) => (
			room ? room.isFloor(px, pz) && isClear(px, pz, room.floorHeight, radius) && Math.hypot(px - room.door.x, pz - room.door.z) > scale :
				ground(px, pz) !== null && !collision.isDeep(px, pz) && isClear(px, pz, ground(px, pz), radius)
		), scale);

		this.kin = spots.map(spot => ({
			...spot,
			y: room ? room.floorHeight : ground(spot.x, spot.z),
			turn: Math.atan2(x - spot.x, z - spot.z)
		}));

		const {transport} = this.life;

		if (transport !== 'none') {
			// without a door, beside where one set out
			const door = room?.door ?? {x, z, inX: 1, inZ: 0};
			const spot = parkingSpot(door, transport, (px, pz, radius) => (
				ground(px, pz) !== null && !collision.isDeep(px, pz) && !collision.isIndoors(px, pz, ground(px, pz)) && isClear(px, pz, ground(px, pz), radius)
			), (px, pz) => street.isOnRoad(px, pz), scale);

			this.parked = this.leftCar ?? (spot && {kind: transport, color: this.who.seed % 97, ...spot});
		}
	}

	/** Those before a shop in the survival story (#1148), in the places of as many of the crowd */
	private drawShopLine(scale: number, eyes: Eye | null): void {
		const line = this.survival && this.cast ? this.survival.line : [];

		for (const one of this.survival && this.cast ? this.survival.home.bodies : []) {
			const place = {x: one.x, y: one.y, z: one.z, turn: one.heading, scale};

			if (one.isTurned) {
				this.cast.putDead(one, one.look, place, one.wait, 0, null);
			} else {
				const isNear = eyes && Math.hypot(one.x - eyes.x, one.z - eyes.z) < GlanceFrom * scale;

				this.cast.putPerson(one, one.look, false, place, isNear ? eyes : null, {L: 0, R: 0}, {hurt: one.hurt, isShowing: false});
			}
		}

		for (const one of line) {
			const y = this.getFeet(one);

			if (y !== null) {
				const isNear = eyes && Math.hypot(one.x - eyes.x, one.z - eyes.z) < GlanceFrom * scale;
				const isCareful = one.hasBags || this.survival.isCareful(one.id);

				this.carryInHands(
					one, isCareful, {x: one.x, y, z: one.z, turn: one.heading, scale}, isNear ? eyes : null,
					one.hasBags
				);
			}
		}
	}

	private drawHouseholder(instances: Map<GenericInstancedObject, number[]>, originX: number, originZ: number, scale: number, eyes: Eye): void {
		const {shown} = this.householder;

		if (!shown) {
			return;
		}

		const {walker, y} = shown;

		if (this.cast) {
			this.carryInHands(walker, false, {x: walker.x, y, z: walker.z, turn: walker.heading, scale}, eyes, false);
			return;
		}

		const object = this.objects[walker.look].Idle[Math.floor(walker.phase * Frames.Idle)];
		const list = instances.get(object) ?? [];
		list.push(walker.x - originX, y, walker.z - originZ, scale * this.tall[walker.look], walker.heading);
		instances.set(object, list);
	}

	private drawKin(x: number, y: number, z: number, scale: number): void {
		for (const [i, place] of (this.kin ?? []).entries()) {
			const body = this.kinBodies[i];

			if (body) {
				const near = Math.hypot(place.x - x, place.z - z) < GlanceFrom * scale;

				this.cast.putKin(place, body, i, {...place, scale}, near ? {x, y, z} : null);
			}
		}
	}

	/** Those at home eat from what is put away there */
	private feed(seconds: number): void {
		const family = this.life?.family;
		const members = this.survival ? this.survival.home.lodgers : family?.length ?? 0;

		if (!members || isDead(this.survivor)) {
			return;
		}

		const eaten = feedFamily(this.table, this.stash, members, seconds, DAY);
		const hungry = isHungry(this.table, this.stash);

		if (this.survival) {
			// it is on the card of what is put away
			this.wasHungry = hungry;
			return;
		}

		if (eaten > 0 && this.atHome) {
			this.view.showNews('家裡開飯了', `家人吃掉 ${eaten} 份乾糧，家裡剩 ${Math.floor(this.stash.meals)} 份。`, '');
		} else if (hungry && !this.wasHungry) {
			this.view.showNews('家裡沒吃的了', `${family.map(one => one.relation).join('、')}在等你帶東西回來。`, '');
		}

		this.wasHungry = hungry;
	}

	/** A word from one of the family, when one of them is right there */
	private talkWithKin(x: number, z: number, scale: number): boolean {
		const index = (this.kin ?? []).findIndex(place => Math.hypot(place.x - x, place.z - z) < KinTalk * scale);

		if (index === -1) {
			return false;
		}

		const lines = isHungry(this.table, this.stash) ? HungryKinLines : KinLines;
		this.view.say(`${this.life.family[index].relation}：${lines[(index + this.kinSaid++) % lines.length]}`);
		this.talkWait = TalkPause;

		return true;
	}

	/** Thrown off the scooter (#529): it hurts, the body tumbles and lies, and gets up unless that was the end */
	private updateThrown(seconds: number, isGame: boolean): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const {thrown} = controls;

		if (this.fall && this.fall.thrown !== thrown) {
			this.cast?.endThrow();
			this.fall = null;
		}

		if (!thrown) {
			return;
		}

		if (!this.fall) {
			this.fall = {thrown, doll: null, wait: 0};

			if (isGame && !this.immortal) {
				this.crash(getCrashDamage(thrown.hit));
			}
		}

		const {fall} = this;
		fall.wait -= seconds;

		if (!fall.doll) {
			fall.doll = this.cast?.throwPlayer(thrown.push, RiderHeight) ?? null;
			// from here on it is the body that says when one stands again
			thrown.isHandled = Boolean(fall.doll) || isDead(this.survivor);

			return;
		}

		const {doll} = fall;
		const {man} = doll;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const isUp = doll.state === 'rising' || doll.state === 'up';

		thrown.x = isUp ? man.x : doll.x;
		thrown.z = isUp ? man.z : doll.z;
		thrown.y = heights.getHeightGlobalInterpolated(thrown.x, thrown.z, true) ?? thrown.y;
		thrown.hips = doll.y;
		thrown.turn = man.turn;

		if (doll.knock > HeardKnock && fall.wait <= 0) {
			fall.wait = 0.35;
			controls.playCue('body_drop_concrete');
		}

		if (doll.state === 'lying' && doll.time > LieFor && !isDead(this.survivor)) {
			doll.rise();
		} else if (doll.state === 'up') {
			this.cast.endThrow();
			this.fall = null;
			controls.standUp();
		}
	}

	private crash(damage: number): void {
		const {body} = this.grapple;

		if (isDead(this.survivor)) {
			return;
		}

		body.hp = Math.max(0, body.hp - damage);
		// it takes as long as after a bite until it gets better
		this.grapple.calm = 0;

		if (body.hp <= 0) {
			this.survivor.cause = 'crashed';
			this.survivor.food = 0;
		}

		this.view.showNews(body.hp > 0 ? '你摔車了' : '你摔車死了', body.hp > 0 ? '撞太大力，人飛出去了。' : '', '');
		this.showGrapple();
		this.save();
	}

	/** The player's own body, seen from behind the shoulder */
	private drawPlayer(instances: Map<GenericInstancedObject, number[]>, originX: number, originZ: number, scale: number, deltaTime: number): void {
		const body = this.systemManager.getSystem(ControlsSystem).body;

		if (!body) {
			this.player = null;
			return;
		}

		const moved = this.player ? Math.hypot(body.x - this.player.x, body.z - this.player.z) / scale : 0;
		const dx = this.player ? body.x - this.player.x : 0;
		const dz = this.player ? body.z - this.player.z : 0;
		const {thrown} = this.systemManager.getSystem(ControlsSystem);
		const isWalking = !thrown && deltaTime > 0 && moved / deltaTime > PlayerStill && moved < 2;
		// Facing the way of the steps, at first away from the camera
		const isArmed = !thrown && isGun(this.held) && !isDead(this.survivor);
		this.sinceShot = this.swings === this.shotsSeen ? this.sinceShot + deltaTime : 0;
		this.shotsSeen = this.swings;
		// whoever fires or changes the magazine faces where they look, however they step
		const isReady = isArmed && (this.sinceShot < GunUpSeconds || this.reload !== null);
		this.gunRaise += ((isReady && !this.reload ? 1 : 0) - this.gunRaise) * Math.min(1, deltaTime * 14);
		const look = Math.atan2(Math.cos(body.yaw), Math.sin(body.yaw));
		// bladed, the left shoulder forward: the gun then shows past the back
		const heading = thrown ? thrown.turn : isReady ? look - GunStance : isWalking ? Math.atan2(dx, dz) : this.player?.heading ?? look;
		const phase = ((this.player?.phase ?? 0) + (isWalking ? moved / PlayerStride : deltaTime / IdleSeconds)) % 1;

		this.player = {x: body.x, z: body.z, heading, phase};

		if (body.cameraDistance < HideBodyDistance) {
			return;
		}

		if (this.cast) {
			this.cast.putPlayer(this.fighter, this.heroBody, PlayerLook, {x: body.x, y: body.y, z: body.z, turn: heading, scale});
			this.cast.playerGunPose = isArmed ? {
				turn: heading, yaw: look, pitch: this.systemManager.getSystem(ControlsSystem).walkPitch - StandPitch,
				raise: this.gunRaise, kick: Math.max(0, 1 - this.sinceShot / GunKickSeconds),
				reload: this.reloadShare, isShort: this.held === 'pistol' || this.held === 'worn_pistol', isBelt: this.held === 'mg3'
			} : null;
			return;
		}

		const motion: Motion = isWalking ? 'Walk' : 'Idle';
		const object = (this.hero ?? this.objects[PlayerLook])[motion][Math.floor(phase * Frames[motion])];
		const list = instances.get(object) ?? [];
		list.push(body.x - originX, body.y, body.z - originZ, scale * (this.hero ? this.heroTall : this.tall[PlayerLook]), heading);
		instances.set(object, list);
	}

	/** The people's files have come */
	public get isLoaded(): boolean {
		return this.crowd !== null && this.crowd !== undefined;
	}

	public update(deltaTime: number): void {
		// nothing of the game happens behind the home page, and which game it is, is chosen there
		if (Menu.open) {
			this.survival?.hide();
			return;
		}

		if (!this.restored) {
			this.restored = true;
			this.restore();
			this.who = this.who ?? (this.saved ? null : Menu.who);
			// no family to feed and no vehicle at the door outside the zombie game (#532)
			this.life = this.who && hasDead(Menu.mode) ? describeLife(this.who) : null;

			// the family of an older game is not at home either; they stay in the save through `who`
			if (this.life && nobodyAlive()) {
				this.life = {...this.life, family: []};
			}

			// who lives in the house of #1148 comes to its door; the car is there from the start
			if (this.life && this.survival) {
				this.life = {...this.life, family: [], transport: 'car'};
			}
		}

		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {x, y, z} = this.systemManager.getSystem(ControlsSystem).personPosition;
		const ground = heights.getHeightGlobalInterpolated(x, z, true);
		const visible = ground !== null && y - ground < MaxViewHeight;

		if (visible && !this.loading) {
			this.load();
		}

		// behind the cover with the progress bar no time passes and nobody comes for the player (#734)
		if (Menu.isEntering) {
			return;
		}

		if (!this.crowd) {
			return;
		}

		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const originX = Math.round(x);
		const originZ = Math.round(z);
		const instances: Map<GenericInstancedObject, number[]> = new Map();

		if (visible) {
			this.settlement?.startFrame();
			this.frameSeconds = deltaTime || 0;
			const step = Math.min(MaxDeltaTime, deltaTime || 0);
			const careful = (walker: Walker): boolean => (
				this.survival ? this.survival.isCareful(walker.resident?.id) : isCareful(walker.look)
			);
			const wary = (walker: Walker): boolean => this.suspected || careful(walker);

			if (this.survival) {
				this.crowd.reserve(this.survival.line.length + this.survival.home.bodies.length, x, z);
			}

			// nobody alive: nobody is put on the street at all
			if (nobodyAlive()) {
				this.crowd.walkers = [];
			} else {
				this.crowd.update(x, z, scale, step, wary, walker => (
					!this.survival && this.story.time >= CarefulHome && careful(walker) || this.outbreak.gone.has(walker.resident?.id) ||
					this.survival && (this.survival.isHomeBound(walker.resident?.id) || this.outbreak.fled.has(walker.resident?.id)) ||
					this.isFallen(walker) ||
					!this.survival && this.story.time >= DAY && walker.resident && isEmptyHome(walker.resident.home.building)
				));
			}
			const isGame = hasDead(Menu.mode);

			if (isGame) {
				this.story.update(step);
				if (this.survival) {
					// the controls come after the first frames
					this.systemManager.getSystem(ControlsSystem).setGoRound((...step) => this.goRound(...step));
				}

				this.survival?.update(this.story.time, this.systemManager.getSystem(ControlsSystem).walkState === 'walking', {
					x, z, scale, survivor: this.survivor, stash: this.stash
				});
				this.updatePage(x, z);
			}

			// everybody shelters at home and eats what is there (#36)
			setDaysSheltered(gameSupplies, this.survival ? 0 : this.story.time / DAY);
			if (isGame) {
				this.talk(x, z, scale, step);
				this.countAlive(x, z, scale, step);
				this.updateDead(x, z, scale, step);
				this.showClock();
				// until the first dark
				const dusk = Tuning.game.duskShare * DAY;
				this.view.countdown(this.survival ? 0 : dusk - this.story.time, dusk);
			}

			// hunger only runs while one is on foot
			if (isGame && this.systemManager.getSystem(ControlsSystem).walkState === 'walking') {
				if (this.immortal) {
					keepAlive(this.survivor, this.health, step);
				}

				passTime(this.survivor, step, DAY, !FirstVersion.noHunger || this.survival !== null);
				this.feed(step);
				this.fighter.update(step);

				if (this.debugStart) {
					this.startDebug();
				}

				this.held = getHeld(this.arms, this.choice);

				if (this.lastHeld !== undefined && this.lastHeld !== this.held && (this.held === 'rifle' || this.held === 'worn_carbine' || this.held === 'smg' || this.held === 'mg3')) {
					this.systemManager.getSystem(ControlsSystem).playRifleCock();
				}

				this.lastHeld = this.held;
				this.updateVoices(x, z, scale, step);
				this.updateAim(step);
				this.updateDodge(x, z, scale, step);
				this.updatePush(x, z, scale, step);
				this.updateAutoTurn(x, z, scale, step);
				this.updateBurst(x, z, scale, step);
				this.updateThreatEdge(x, z, scale, step);
				this.updateReload(step);
				this.updateFight(x, z, scale);
				this.updateLesson(x, z, scale, step);
				this.updateHome(x, z, scale);
				this.settle(scale, step);

				// nobody searches the homes of neighbours or looks under their sleeves in a town like every other
				if (!this.survival) {
					this.updateSearch(x, z, scale);
					this.updateInspect(x, z, scale);
					this.updateNight(x, z, scale);
				}

				this.updateHouseholder(x, z, scale, step);
				const {lat, lon} = MathUtils.meters2degrees(x, z);
				this.offer = isDead(this.survivor) || this.survival ? null : findShop(getPlaces(), gameSupplies, lat, lon);
				// 爆發後的第二天過完，架上就空了（#24）
				if (this.offer && this.story.time >= SoldOutAfterDays * DAY) {
					this.offer = {...this.offer, from: {}};
				}

				this.view.showShop(this.offer && describeOffer(this.offer, this.survivor, this.health, this.shopsOpen()));
				this.survival?.visit({
					x, z, lat, lon, scale, seconds: step, survivor: this.survivor, health: this.health,
					driven: this.systemManager.getSystem(RideSystem).driven,
					feet: this.systemManager.getSystem(ControlsSystem).feetHeight, hp: this.grapple.body.hp, stash: this.stash,
					isHungry: isHungry(this.table, this.stash), useHome: () => this.view.onHome()
				});
				this.updateMedicine();
				this.saveWait -= step;

				if (this.saveWait <= 0) {
					this.saveWait = SaveEvery;
					this.save();
				}
			} else {
				this.isAimHeld = false;
				this.isFireDown = false;
				this.threatEdge.show([]);
				letGo(this.trigger);
				this.updateAim(step);
				this.view.hideStatus();
				this.householder.clear();
				this.lesson?.hud.hide();
				this.view.showNight(false, false);
				this.offer = null;
			}

			if (!this.daySettled && this.story.time >= DAY && this.home) {
				this.daySettled = true;
				this.view.showNews('第一天結束', describeFirstDay(this.stash, this.survivor, this.health), '');
			}

			this.bags = [];
			this.hands = [];
			this.standing = [];
			this.putStash();
			this.cast?.begin();
			const onFoot = this.systemManager.getSystem(ControlsSystem).walkState === 'walking';

			for (const walker of this.crowd.walkers) {
				const height = this.getFeet(walker);

				const wary = careful(walker);

				// after the first day the careful ones stay at home
				if (walker.hidden || height === null || (wary && !this.survival && this.story.time >= DAY)) {
					continue;
				}

				if (this.cast) {
					const near = onFoot && (walker.watching || Math.hypot(walker.x - x, walker.z - z) < GlanceFrom * scale);

					this.carryInHands(walker, wary, {x: walker.x, y: height, z: walker.z, turn: walker.heading, scale}, near ? {x, y, z} : null);
					continue;
				}

				const motion: Motion = walker.walking && !walker.watching ? 'Walk' : 'Idle';
				this.carry(walker, wary, scale);
				const frame = Math.floor(walker.phase * Frames[motion]);
				const object = wary ? this.maskedObject(walker.look, motion, frame) : this.objects[walker.look][motion][frame];
				const list = instances.get(object) ?? [];
				list.push(walker.x - originX, height, walker.z - originZ, scale * this.tall[walker.look], walker.heading);
				instances.set(object, list);
			}

			this.drawShopLine(scale, onFoot ? {x, y, z} : null);
			this.drawHouseholder(instances, originX, originZ, scale, {x, y, z});
			this.drawDead(instances, originX, originZ, scale);

			if (this.infection) {
				this.infection.update(x, z, scale, step, onFoot);
				this.infection.draw(this.cast, scale, (kind, look, walking, phase, px, py, pz, heading, tall) => {
					const frames = kind === 'dead' ? this.deadObjects[look] : this.objects[look][walking ? 'Walk' : 'Idle'];
					const object = frames[Math.floor(phase * frames.length)];
					const list = instances.get(object) ?? [];
					list.push(px - originX, py, pz - originZ, scale * this.tall[look] * tall, heading);
					instances.set(object, list);
				});
			} else {
				this.drawPlayer(instances, originX, originZ, scale, step);
			}

			this.duel?.update(x, z, scale, step, onFoot);
			this.duel?.draw(this.cast, scale);

			if (this.cast) {
				this.drawKin(x, y, z, scale);
			}

			if (this.cast) {
				this.cast.update(step, camera.position);
				this.hangBags();
			}

			this.updateThrown(step, isGame);
		} else {
			this.cast?.begin();
			this.offer = null;
			this.infection?.hide();
			this.view.hide();
			this.survival?.hide();
			this.lesson?.hud.hide();
			this.threatEdge.show([]);
		}

		const all = this.objects.flatMap(motions => [...motions.Walk, ...motions.Idle]).concat(...this.maskedObjects.values(), ...this.deadObjects.flat(),
			...(this.hero ? [...this.hero.Walk, ...this.hero.Idle] : []));

		for (const object of all) {
			const list = instances.get(object) ?? [];

			if (list.length === 0 && object.instanceCount === 0) {
				continue;
			}

			object.position.set(originX, 0, originZ);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.placeInstances(list);
		}
	}
}
