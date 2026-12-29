import getActionDock from "../story/ActionDock";
import InfectHud from "./InfectHud";
import InfectKeys from "./InfectKeys";
import createBiteClick from "./biteClick";
import ZombieMoves from "./ZombieMoves";
import isBeforeCamera from "./isBeforeCamera";
import Hiders from "./Hiders";
import {createTongue, findPrey, isReady, letGo, shoot, Tongued, TongueWorld, updateTongue} from "../../../lib/game/tongue";
import {tongueLine} from "../../../lib/game/tongueLine";
import LeapView from "./Leap";
import DoorBash, {Bang} from "./DoorBash";
import Unstuck from "./Unstuck";
import Warp from "./Warp";
import type {Lane} from "../../../lib/game/traffic";
import HunterEyeView, {HuntSight} from "./HunterEye";
import HunterEarsView from "./HunterEars";
import type {Spot} from "../../../lib/game/hiding";
import IslandMap from "../../ui/infection/IslandMap";
import Near from "./near";
import FirstBite from "./FirstBite";
import InfectBoard from "./InfectBoard";
import {toScore} from "../../../lib/game/infectionScore";
import {beforeOf, isUsualHelp, rateOf, spareOf} from "../../../lib/game/help";
import {getHelp} from "~/app/helpChoice";
import {createPounce, isPrey as isPouncePrey, paceOf, updatePounce} from "../../../lib/game/pounce";
import createWorld, {EyeLine} from "./createWorld";
import gameHud from "~/app/gameHud";
import {measure, step} from "~/app/playStats";
import type {default as Cast, Saddle} from "../people/Cast";
import type ControlsSystem from "~/app/systems/ControlsSystem";
import type {Bleed} from "~/app/systems/PeopleSystem";
import {BitePause, createDead, Dead, SickTint} from "../../../lib/game/dead";
import {createDeadVoices} from "../../../lib/game/deadVoices";
import {
	alarm, bite, createInfection, findNearest, Hunter, Infection, InfectionWorld, isPanting, isStaggering, knockDown, Rules, Turned, updateInfection
} from "../../../lib/game/infection";
import {
	BestKey, countLive, createIsland, findCell, getCentre, HuntKey, IslandState, keepBest, People, readHunt, restoreIsland, Spread, stepIsland
} from "../../../lib/game/island";
import Menu, {playInfectNext} from "../../menu/menuState";
import {getGameStorage} from "../../debug";
import MathUtils from "~/lib/math/MathUtils";
import {findRunOver, getRunSpeed} from "../../vehicles/runOver";
import type {DriveState, VehicleSpec} from "../../vehicles/drive";
import {isUnfound, radarLiving, setRadar, tally} from "../../../lib/game/radar";
import {HideBodyDistance} from "../../controls/thirdPerson";

/** What the game asks of the map around it, handed in by PeopleSystem */
export interface InfectionPlace {
	controls: ControlsSystem;
	getHeight(x: number, z: number): number | null;
	/** Leaves a scooter or a car to be got into */
	park(type: 'scooter' | 'car', x: number, z: number, heading: number): void;
	/** The saddle the player is seen on from behind, or null */
	getSaddle(): Saddle | null;
	/** The scooter or car the player is driving, or null (#813) */
	getDriven(): {type: 'scooter' | 'car'; pose: DriveState; spec: VehicleSpec} | null;
	bleeding: Bleed[];
	/** What the hunter's eye shows (#811) */
	hunting: HuntSight;
	/** The furniture somebody fits in or under, in the houses that are open (#773) */
	findSpots(): Spot[];
	/** The roads around, to come down on after a jump (#849) */
	getLanes(): readonly Lane[];
	/** The street around the person is all in the picture (#908) */
	isMapBuilt(): boolean;
	isFemale(look: number): boolean;
	/** Playing against somebody (#890): the teeth of the player, true when they met him */
	biteRival?(hunter: Hunter, world: InfectionWorld): boolean;
	/** The arm seen through one's own eyes strikes (#895) */
	swing(): void;
	/** Where a point of the map is on the screen, pixels; null behind the camera */
	project(x: number, y: number, z: number): {x: number; y: number} | null;
}

/** What is said when the player's own teeth find somebody: not the same twice in a row */
const Finds = ['咬到了！他等一下會站起來，跟你一起追。', '逮到你了！又多一個同伴。', '一口咬住！你的嘶吼讓全島同伴更兇。', '跑不掉的。他馬上是自己人。'];

/** A still picture instead of a body with bones, for the old engine */
export type PutStill = (kind: 'living' | 'dead', look: number, walking: boolean, phase: number, x: number, y: number, z: number, heading: number, tall: number) => void;

/** Seconds the houses get before anybody is put among them */
const HousesFirst = 4;
/** The last of the time on the ground is spent getting up, seconds */
const GetUp = 0.9;
/** Seconds between two writings of the game into the browser */
const SaveEvery = 3;
/** Metres from the player and radians from straight ahead: the scooter in view, the car behind, where a phone does not draw it at once */
const Vehicles: ['scooter' | 'car', number, number][] = [['scooter', 1.8, Math.PI / 4], ['car', 9, Math.PI]];
/** How far down one looks at first, radians */
const StartPitch = 0.06;
/** What the sky shows, minutes of the clock */
const Afternoon = 15 * 60;
/** The player's own clothes among the dead */
const PlayerLook = 0;
/** Where the head is turned: to the goal, or about while it stands (#820), low down when it sniffs */
function getEyes(dead: Dead & Partial<Turned>, y: number, scale: number): {x: number; y: number; z: number} | null {
	const {act, goal} = dead;

	if (!act) {
		return goal && {x: goal.x, y: y + EyeLine * scale, z: goal.z};
	}

	const way = dead.heading + Math.sin(act.left * 5) * (act.kind === 'bang' ? 0 : 0.9);
	const high = act.kind === 'sniff' ? 0.5 + Math.abs(Math.sin(act.left * 4)) * 1.4 : EyeLine;

	return {x: dead.x + Math.sin(way) * 2 * scale, y: y + high * scale, z: dead.z + Math.cos(way) * 2 * scale};
}

/**
 * Playing the first of the dead (#728) on the real map: the rules are in `lib/game/infection`, here they meet the ground,
 * the walls, the keys and the picture. The whole island (#768) is counted in `lib/game/island`; `near.ts` brings some of them
 * to life round the player. The game is kept in the browser and taken up again
 */
export default class InfectionGame {
	private game: Infection = null;
	private island: IslandState = null;
	private near: Near = null;
	/** Seconds on foot in this page */
	private age: number = 0;
	private tick: number = 0;
	private saveWait: number = SaveEvery;
	private result: {best: number; isNew: boolean} = null;
	private readonly parked: Set<string> = new Set();
	private readonly me: Dead = createDead(0, 0, PlayerLook, 0, {tint: SickTint});
	private last: {x: number; z: number} = null;
	private speed: number = 0;
	private readonly pounce = createPounce();
	private readonly voices = createDeadVoices();
	private readonly hud = new InfectHud(() => this.restart(), () => location.reload());
	private readonly map = new IslandMap(() => this.restart(), (lat, lon) => this.airDrop(lat, lon));
	private isDropping: boolean = false;
	private readonly isTouch: boolean = window.matchMedia('(pointer: coarse)').matches;
	private wantsBite: boolean = false;
	private readonly keys: InfectKeys;
	/** The page is about to be loaded anew: nothing more is played or kept (#802) */
	private isLeaving: boolean = false;
	private readonly hiders: Hiders;
	private readonly fresh: Set<Turned> = new Set();
	private readonly moves: ZombieMoves;
	private readonly leap: LeapView;
	private readonly doors: DoorBash;
	private readonly unstuck: Unstuck;
	private readonly warp: Warp;
	private readonly eye: HunterEyeView;
	private readonly ears: HunterEarsView;
	/** When the player last found somebody, on the clock of the island: the cry drives the others (#811) */
	private cried: number = -Infinity;
	private finds: number = 0;
	/** Bitten that the others' share is not measured against (#878): a game kept from before the rule */
	private before: number = 0;
	/** Played at some time with other than the usual help: off the list */
	private isCustom: boolean = false;
	/** Since when the last ones have been the player's alone, on the clock of the island */
	private alone: number = null;
	private readonly board = new InfectBoard();
	private first: FirstBite = null;
	/** Waiting on the list before the page is left for a new game */
	private readonly hold = {press: (isDown: boolean): void => {
		this.wantsBite = this.wantsBite || isDown;
	}};
	private readonly tongue = createTongue();
	private wantsTongue: boolean = false;

	public constructor(private readonly place: InfectionPlace, private readonly looks: number) {
		// in daylight whatever the real clock says: the living have to be told from the dead at a glance
		gameHud.minutes = Afternoon;
		this.moves = new ZombieMoves(place.controls, place.getHeight);
		this.doors = new DoorBash(place.controls, place.getHeight);
		this.unstuck = new Unstuck(place.controls);
		this.warp = new Warp(place.controls, place.getLanes, (text, seconds) => this.hud.say(text, seconds), place.isMapBuilt);
		this.leap = new LeapView(place.controls);
		this.hiders = new Hiders(place.controls, place.findSpots, place.isFemale, (text, seconds) => this.hud.say(text, seconds));

		this.eye = new HunterEyeView(place.hunting, place.getHeight, () => place.controls.playVoices(
			[{name: 'gurgle', x: this.me.x, z: this.me.z, volume: 1}], this.scale));
		this.ears = new HunterEarsView(place.hunting, (at, scale) => this.hiders.heard(at, scale),
			(text, seconds) => this.hud.say(text, seconds), (voices, scale) => place.controls.playVoices(voices, scale));

		// with the mouse caught by the game its left button bites, as it hits in the other one
		window.addEventListener('pagehide', () => this.save());
		document.addEventListener('visibilitychange', () => document.hidden && this.save());

		// back to the home page in the middle of a game (#801): what has been done so far goes on the list
		let wasPaused = false;
		Menu.listen(() => {
			if (Menu.paused && !wasPaused && this.game && !this.game.isOver && !this.isLeaving) {
				this.submit(true);
			}

			wasPaused = Menu.paused;
		});

		window.addEventListener('mousedown', e => {
			if (e.button === 0 && document.pointerLockElement) {
				this.wantsBite = true;
			}
		});
		const click = createBiteClick(() => this.wantsBite = true);
		window.addEventListener('pointerdown', e => click.down(e, !document.pointerLockElement && (e.target as HTMLElement).id === 'canvas'));
		window.addEventListener('pointerup', e => click.up(e));
		this.keys = new InfectKeys(this.isTouch);
	}

	private scale: number = 1;

	private living(): number {
		return countLive(this.island) + this.game.humans.length;
	}

	private score(): number {
		return toScore(this.game.mine, this.game.time);
	}

	/** To the list, unless the help of the others was set otherwise (#878) */
	private submit(keep: boolean): Promise<void> {
		return this.isCustom ? Promise.resolve() : this.board.submit(this.score(), keep);
	}

	/** What the others may still do by themselves (#878) */
	private helpOfOthers(): {spare: number; rate: number} {
		const help = getHelp();
		const living = this.living();

		return {spare: spareOf(help, People - living - this.before, this.game.mine, living), rate: rateOf(help.percent)};
	}

	/** Each step: a change of the settings counts from here on, and the moment the others stand down is told */
	private watchHelp(): void {
		const help = getHelp();
		this.isCustom = this.isCustom || !isUsualHelp(help);

		if (this.alone === null && this.living() <= help.leaveMe && this.living() > 0) {
			this.alone = this.island.time;
			this.hud.say(`剩不到 ${help.leaveMe + 1} 人，同伴不出手了，全是你的`, 6);
		}
	}

	/** A new game from the harbour */
	private async restart(): Promise<void> {
		if (this.isLeaving) {
			return;
		}

		this.isLeaving = true;
		step('again');

		if (this.game && !this.game.isOver) {
			this.map.close();
			await this.submit(false);
		}

		this.island = null;
		this.game = null;

		try {
			getGameStorage().removeItem(HuntKey);
		} catch (e) {
			console.warn('The kept game cannot be dropped', e);
		}

		playInfectNext();
		location.reload();
	}

	/** A tap on the big map (#904): there from the air. Whoever was around stays behind, as with a jump (#849) */
	private async airDrop(lat: number, lon: number): Promise<void> {
		if (this.isDropping || !this.near) {
			return;
		}

		this.isDropping = true;
		this.warp.cancel();
		this.moves.reset();
		const problem = await this.place.controls.goToLatLon(lat, lon, true);
		this.isDropping = false;
		// the game may have been given up meanwhile
		this.near?.clear();

		if (this.game) {
			this.game.crumbs = [];
		}

		if (problem) {
			this.hud.say(problem, 4);
		}
	}

	private start(x: number, z: number): void {
		let saved = null;

		try {
			saved = readHunt(getGameStorage().getItem(HuntKey));
		} catch (e) {
			console.warn('No kept game', e);
		}

		this.board.begin(Boolean(saved));
		this.island = saved ? restoreIsland(saved) : createIsland();
		this.game = createInfection({x, z});
		this.game.mine = saved?.mine ?? 0;
		this.near = new Near(this.game, this.island, this.looks);
		this.first = new FirstBite(this.place, this.hud, !saved && !this.place.biteRival);
		this.isCustom = Boolean(saved?.custom) || !isUsualHelp(getHelp());
		this.before = saved ? saved.before ?? beforeOf(getHelp(), People - countLive(this.island), this.game.mine) : 0;
		// people are looked for ahead, not on the ground
		this.place.controls.turnView(0, StartPitch - this.place.controls.walkPitch);
		// one who is new to it is told one thing at a time
		if (!this.first.isCoaching) {
			this.hud.say(saved ? '接著上次的玩' : this.isTouch ? '把島上的 2,000 人都感染。靠近按「咬」，遠一點按「舌頭」，關著的門可撞開，靠牆按住「爬」' :
				'把島上的 2,000 人都感染。左鍵咬、撞門和破窗、T 吐舌頭、按住 G 爬牆、E 上車、M 大地圖', 12);
		}
	}

	private save(): void {
		if (this.isLeaving || !this.near || !this.last || this.game.isOver) {
			return;
		}

		const {lat, lon} = MathUtils.meters2degrees(this.last.x, this.last.z);

		// out at sea there is nowhere to come back to: the last writing stays
		if (findCell(lat, lon) < 0) {
			return;
		}

		try {
			getGameStorage().setItem(HuntKey, JSON.stringify({
				version: 1, ...this.near.count(), time: this.island.time, mine: this.game.mine, lat, lon,
				before: this.before, custom: this.isCustom || undefined
			}));
		} catch (e) {
			console.warn('The game cannot be kept', e);
		}
	}

	private end(): void {
		this.game.isOver = true;
		if (this.alone !== null && !this.isCustom) {
			measure('mopup', (this.island.time - this.alone) * 1000);
		}

		step('end');
		this.result = {best: this.island.time, isNew: false};
		this.submit(false);

		try {
			const storage = getGameStorage();
			this.result = keepBest(storage.getItem(BestKey), this.island.time);
			storage.setItem(BestKey, String(this.result.best));
			storage.removeItem(HuntKey);
		} catch (e) {
			console.warn('The record cannot be kept', e);
		}
	}

	/** A scooter and a car beside the player, on free ground */
	private parkVehicles(x: number, z: number, world: InfectionWorld): void {
		for (const [type, far, turn] of Vehicles) {
			for (let i = 0; i < 16 && !this.parked.has(type); i++) {
				const angle = this.place.controls.walkYaw + turn + i / 16 * Math.PI * 2;
				const at = {x: x + Math.cos(angle) * far * world.scale, z: z + Math.sin(angle) * far * world.scale};
				const free = world.push(at, at.x, at.z, world.scale);

				if (world.allows(at.x, at.z) && world.canSee({x, z}, at) && Math.hypot(free.x - at.x, free.z - at.z) < 0.05 * world.scale) {
					this.parked.add(type);
					this.place.park(type, at.x, at.z, Math.PI / 2 - this.place.controls.walkYaw);
				}
			}
		}
	}

	/** Where the nearest of the living is: in person, else the nearest cell with any */
	private smell(x: number, z: number): {x: number; z: number} | null {
		const near = findNearest(this.game, {x, z});

		if (near) {
			return near;
		}

		// after a jump to somebody: that one, not whoever is nearest by the numbers (#849)
		if (this.warp.lead) {
			return this.warp.lead;
		}

		let best: {x: number; z: number} = null;

		this.island.live.forEach((n, i) => {
			if (n === 0) {
				return;
			}

			const {lat, lon} = getCentre(i);
			const at = MathUtils.degrees2meters(lat, lon);
			const there = {x: at.x, z: at.y};

			if (!best || Math.hypot(there.x - x, there.z - z) < Math.hypot(best.x - x, best.z - z)) {
				best = there;
			}
		});

		return best;
	}

	/** Whoever is driven into goes down and gets up again (#813): no blood, no slow moment, no bite */
	private runInto({pose, spec}: {pose: DriveState; spec: VehicleSpec}, world: InfectionWorld): void {
		const standing = this.game.humans.filter(human => !human.held && !human.down);
		const hits = findRunOver(standing, pose, spec, world.scale)
			.filter(({target}) => knockDown(this.game, target, pose, spec.width / 2, world));

		if (hits.length > 0) {
			pose.speed *= getRunSpeed(hits.length);
			this.place.controls.playCue('body_drop_concrete');
			this.place.controls.jolt(0.3);
		}
	}

	/** One step of the game. `isPlaying`: the player is on foot; without it everything waits */
	public update(x: number, z: number, scale: number, seconds: number, isPlaying: boolean): void {
		const {controls} = this.place;
		const dock = getActionDock();
		// the legs are not one's own in a leap (#858)
		controls.setPace(this.leap.isBusy ? 0 : paceOf(this.pounce, Rules.playerShare));

		if (this.isLeaving || !isPlaying || !controls.collision?.isLoaded(x, z)) {
			this.hud.hide();
			this.keys.hide();
			setRadar(null);
			this.moves.hide();
			this.unstuck.hide();
			this.map.close();
			dock.hide('fire');
			dock.hide('T');
			this.hiders.hide();
			this.eye.hide();
			this.first?.hide();
			this.ears.hide();
			this.warp.hide();
			this.leap.hide();
			this.wantsBite = false;
			this.wantsTongue = false;

			return;
		}

		if (!this.game) {
			this.start(x, z);
		}

		const {game, island, me} = this;
		this.scale = scale;
		const world = createWorld(this.place.controls.collision, this.place.getHeight, scale);
		game.centre = {x, z};
		this.age += seconds;

		// on the way down from the big map (#904): a drop is not a step
		if (this.isDropping) {
			this.last = null;
		}

		const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) / scale : 0;
		this.last = {x, z};
		// a jump is not a step
		this.speed = seconds > 0 ? Math.min(moved / seconds, 8) : this.speed;
		const hunter: Hunter = {x, z, yaw: controls.walkYaw, speed: this.speed, feet: controls.feetHeight ?? undefined};
		const driven = controls.ride && !controls.ride.isStalled ? this.place.getDriven() : null;
		// standing with it, nothing is heard
		hunter.engine = driven && Math.abs(driven.pose.speed) > 0.3 ?
			driven.type === 'car' ? Rules.carHeard : Rules.scooterHeard : 0;
		// indoors the floor counts: nobody is bitten through it (#821)
		const feet = controls.feetHeight;
		hunter.stands = feet !== null && controls.collision.getFloorHeight(x, z, feet) !== null ? feet : undefined;
		Object.assign(me, {x, z, wait: Math.max(0, me.wait - seconds), walking: this.speed > 0.3});
		const isRiding = Boolean(controls.ride);

		// the usual line about it is among what the first version hides (#796)
		if (controls.ride?.isStalled) {
			this.hud.say(this.isTouch ? '泡水熄火了，按「下車」' : '泡水熄火了，按 E 下車', 0.5);
		}

		const opening = game.isOver || isRiding ? null : this.moves.update(game, world, scale);

		if (isRiding) {
			this.moves.hide();
		}

		const door = game.isOver || isRiding ? null : this.doors.find();
		this.unstuck.update(seconds, scale, !game.isOver && !isRiding && this.moves.isOnFoot);

		if (this.age >= HousesFirst && !game.isOver) {
			this.parkVehicles(x, z, world);
			this.first.settle(this.near, {x, z}, world, this.looks);
			// nobody is set out at the other end of a jump until the player stands there
			if (!this.warp.isGoing) {
				this.near.update({x, z}, world, seconds);
			}

			// no teeth from a seat
			if (this.wantsBite && !isRiding && !this.leap.isBusy && game.wait === 0) {
				// not through the floor from upstairs
				const isAbove = controls.collision.isUpstairs(x, z, controls.feetHeight);
				const isRival = !isAbove && Boolean(this.place.biteRival?.(hunter, world));
				const turned = isAbove || isRival ? null : bite(game, hunter, world);
				// whoever is bitten comes first, then a shut door
				const isBash = !turned && !isRival && door !== null;
				// the snap is seen whether it lands or not
				me.wait = BitePause;
				me.heading = turned ? Math.atan2(turned.x - x, turned.z - z) : Math.PI / 2 - controls.walkYaw;
				controls.pushFightFov();
				this.place.swing();

				if (isRival) {
					game.wait = Rules.bitePause;
					controls.playFight(['bitten']);
				} else if (turned) {
					this.struck(turned, scale, true);
				} else if (isBash) {
					this.bang(this.doors.hit(door), scale);
				} else if (opening) {
					const hole = this.moves.goThrough(game, opening, scale);

					if (hole) {
						this.hiders.flush(hole, scale);
					}
				} else {
					controls.playFight(['swing']);
				}
			}

			const leapt = this.leap.update(game, world, !game.isOver && !isRiding && this.moves.isOnFoot, seconds);

			if (leapt) {
				me.wait = BitePause;
				this.struck(leapt, scale, true, false);
			}

			if (driven) {
				this.runInto(driven, world);
			}

			// somebody seen ahead: after him by itself (#851)
			const view = Math.PI / 2 - controls.walkYaw;
			const isSeen = !isRiding && !this.leap.isBusy && this.pounce.wait === 0 && game.humans.some(one => (
				!isUnfound(one) && isPouncePrey(hunter, view, one, scale) && world.canSee(hunter, one)
			));

			if (updatePounce(this.pounce, isSeen, this.speed, Rules.playerShare, seconds)) {
				controls.pushFightFov();
				this.hud.say('撲上去！', 1.5);
			}

			game.scent = game.humans.some(one => one.held !== 'hidden') ? null : this.smell(x, z);

			for (const at of this.doors.follow(game, scale)) {
				this.bang(at, scale);
			}

			this.watchHelp();
			game.companions = this.helpOfOthers();

			for (const turned of updateInfection(game, hunter, world, seconds)) {
				this.struck(turned, scale, false);
			}

			for (const human of game.humans) {
				if (human.cried) {
					human.cried = false;
					this.hiders.cry('chase', human, scale);
				}
			}

			this.tick += seconds;

			if (this.tick >= 1) {
				stepIsland(island, this.tick, this.near.dead(), island.time - this.cried <= Spread.cry, this.helpOfOthers().spare);
				this.tick = 0;
			}

			game.time = island.time + this.tick;
			this.saveWait -= seconds;

			if (this.saveWait <= 0) {
				this.saveWait = SaveEvery;
				this.save();
			}

			if (countLive(island) + game.humans.length === 0 && game.turned.every(one => one.rising <= 0)) {
				this.end();
			}
		}

		this.wantsBite = false;

		if (this.age >= HousesFirst) {
			const wasGoing = this.warp.isGoing;
			this.warp.update(game, this.near, {x, z}, world, seconds, !game.isOver && !isRiding && this.moves.isOnFoot && !this.leap.isBusy);

			// a jump is not a step
			if (wasGoing !== this.warp.isGoing) {
				this.last = null;
				this.speed = 0;
			}
		}

		this.useTongue(world, this.age >= HousesFirst && !game.isOver && !isRiding && !this.warp.isGoing && !this.leap.isBusy, seconds);
		this.eye.update(game, hunter, world, seconds, this.age >= HousesFirst && !game.isOver);
		this.hiders.update(game, hunter, world, seconds, this.age >= HousesFirst && !game.isOver && !isRiding);
		// after the hiders: who has just left a house is not heard in it
		this.ears.update(hunter, scale, seconds, this.age >= HousesFirst && !game.isOver);
		controls.playVoices(this.voices.update({herd: game.turned, me: {x, z}, scale, seconds, isDown: false, light: null}), scale);
		const prey = opening && findNearest(game, {x, z});
		const isPrey = prey && Math.hypot(prey.x - x, prey.z - z) < Rules.bite * scale;
		const isByPrey = findNearest(game, {x, z});
		const isBiting = isByPrey && Math.hypot(isByPrey.x - x, isByPrey.z - z) < Rules.bite * scale;
		const label = door && !isBiting ? '撞門' : opening && !isPrey ? this.moves.getLabel(opening) : '咬';
		dock.show('fire', game.isOver || isRiding ? null : label, () => {}, false, this.hold);

		const nose = this.smell(x, z);
		const count = tally(island, game);
		if (game.isOver) {
			this.keys.hide();
		} else {
			this.keys.show();
		}

		this.hud.show(game, count, nose && {
			turn: Math.atan2(nose.z - z, nose.x - x) - controls.walkYaw, far: Math.hypot(nose.x - x, nose.z - z) / scale
		}, this.result, seconds, this.isCustom);
		setRadar({living: radarLiving(game.humans), dead: game.turned, open: this.openMap});

		this.first.update(game, hunter, scale, seconds, this.age >= HousesFirst);

		if (this.map.isOpen) {
			this.map.draw(this.near.count(), {x, z}, count);
		}
	}

	/** A door was hit or gave way (#810): whoever is inside hears it and runs */
	private bang({x, z, isBroken}: Bang, scale: number): void {
		alarm(this.game, {x, z}, scale);
		this.hiders.flush({x, z}, scale);

		if (isBroken) {
			this.hud.say('門撞開了！', 2);
		}
	}

	private readonly openMap = (): void => this.map.toggle();

	/** The tongue (#788): the button when somebody is in reach, and what it does in this step */
	private useTongue(world: InfectionWorld, isFree: boolean, seconds: number): void {
		const {controls} = this.place;
		const {game, tongue, moves} = this;
		const {scale} = world;
		const {x, z} = controls.personPosition;
		const feet = controls.feetHeight;
		const me: Tongued = {x, z, feet, yaw: controls.walkYaw};
		const reach: TongueWorld = {
			scale, ground: this.place.getHeight, holes: moves.holes, street: world,
			isClear: (from, to): boolean => controls.collision.isClear({x: from.x, y: from.feet, z: from.z}, {x: to.x, y: to.feet, z: to.z}),
			isFloorBetween: (from, to): boolean => controls.collision.isFloorBetween(from.x, from.z, from.feet, to.x, to.z)
		};
		const isUsable = isFree && feet !== null && !moves.isBusy;

		if (!isUsable && tongue.phase !== 'idle') {
			letGo(tongue);
		}

		if (this.wantsTongue && isUsable) {
			const prey = shoot(tongue, game, me, reach);

			if (prey) {
				controls.pushFightFov();
				controls.playCue('tongue_out');
				this.hiders.cry('found', prey, scale);
			}
		}

		this.wantsTongue = false;
		const event = feet === null ? null : updateTongue(tongue, game, me, reach, seconds);

		if (event?.kind === 'stick') {
			controls.playCue('tongue_stick');
		} else if (event?.kind === 'pull') {
			controls.playCue('tongue_back');
		} else if (event?.kind === 'bitten') {
			this.me.wait = BitePause;
			this.struck(event.turned, scale, true);
		}

		// the body turns to where it shoots
		if (tongue.tip && tongue.phase !== 'idle') {
			this.me.heading = Math.atan2(tongue.tip.x - x, tongue.tip.z - z);
		}

		const isLit = isUsable && isReady(tongue) && findPrey(game, me, reach) !== null;
		getActionDock().show('T', isLit ? '舌頭' : null, () => {
			this.wantsTongue = true;
		});
	}

	/** From the mouth, or from just under the eyes when one looks through them */
	private drawTongue(scale: number): void {
		const {controls} = this.place;
		const {tip, via, phase} = this.tongue;
		tongueLine.points = [];

		if (phase === 'idle' || !tip || controls.feetHeight === null) {
			return;
		}

		const {body} = controls;
		const isSeen = body && body.cameraDistance >= HideBodyDistance;
		const eye = controls.personPosition;
		const yaw = controls.walkYaw;
		const at = isSeen ? {x: body.x, y: body.y + 1.36 * scale, z: body.z} : {x: eye.x, y: eye.y - 0.32 * scale, z: eye.z};
		const out = (isSeen ? 0.26 : 0.3) * scale;
		const points = [{x: at.x + Math.cos(yaw) * out, y: at.y, z: at.z + Math.sin(yaw) * out}];

		for (const spot of [...via, tip]) {
			points.push({x: spot.x, y: spot.feet, z: spot.z});
		}

		Object.assign(tongueLine, {points, scale, thick: isSeen ? 1 : 0.4});
	}

	private struck(turned: Turned, scale: number, isMine: boolean, isBloody: boolean = true): void {
		const {controls, bleeding, getHeight} = this.place;
		const ground = turned.stands ?? getHeight(turned.x, turned.z);
		this.fresh.add(turned);
		this.hiders.cry('bitten', turned, scale);

		if (isBloody && ground !== null && bleeding.length < 8) {
			const angle = this.me.heading;
			bleeding.push({x: turned.x, y: ground + EyeLine * scale, z: turned.z, dx: Math.sin(angle), dz: Math.cos(angle), scale});
		}

		// teeth or tongue: the first of all is the player's to shout about (#860)
		if (isMine && this.first && People - countLive(this.island) - this.game.humans.length === 1) {
			this.first.blood(controls);
		}

		if (isMine) {
			this.game.mine++;
			step('bite');
			this.cried = this.island.time;
			this.warp.found();
			// a shove of the view and a jolt, both over before they are in the way
			controls.playFight(['bitten']);
			controls.jolt(0.5);
			this.hud.say(Finds[this.finds++ % Finds.length], 4);
		} else {
			// heard from where it happened, so one knows which way
			controls.playVoices([{name: 'screech', x: turned.x, z: turned.z, volume: 1}], scale);
			this.hud.say('同伴嘶吼：找到一個！', 3);
		}
	}

	/** Everybody of this frame, the player too when seen from behind */
	public draw(cast: Cast | null, scale: number, putStill: PutStill): void {
		const {getHeight, controls} = this.place;
		this.drawTongue(scale);

		for (const human of this.game?.humans ?? []) {
			if (cast && this.hiders.draw(cast, human, scale)) {
				continue;
			}

			const y = human.y ?? human.stands ?? getHeight(human.x, human.z);

			if (y === null || cast && this.leap.draw(cast, human, y, scale)) {
				continue;
			}

			if (cast) {
				cast.putSurvivor(human, human.look, {x: human.x, y, z: human.z, turn: human.heading, scale},
					human.down ? (human.down.left > GetUp ? 'knocked' : 'kneel') :
						human.held === 'tongue' ? 'shield' : human.mood === 'hide' ? 'hide' : isPanting(human) ? 'winded' : isStaggering(human) ? 'stagger' : null,
					human.held === 'tongue' || human.mood === 'flee');
			} else {
				putStill('living', human.look, human.walking, human.phase, human.x, y, human.z, human.heading, 1);
			}
		}

		for (const one of this.game?.turned ?? []) {
			const y = one.y ?? one.stands ?? getHeight(one.x, one.z);

			if (y !== null && !isBeforeCamera(controls.body, one, y, scale)) {
				this.putDead(cast, one, y, scale, putStill);

				if (this.fresh.delete(one)) {
					cast?.playTurning(one);
				}
			}
		}

		const saddle = this.place.getSaddle();

		// on a scooter it is the same one that walks (#787)
		if (cast && saddle) {
			cast.putRider(this.me, this.me.look, saddle, this.me.tint);
		}

		const {body} = controls;

		if (!body || body.cameraDistance < HideBodyDistance) {
			return;
		}

		const {me} = this;

		// it faces the way of its steps, and whom it bites
		if (me.walking && this.drawnAt && me.wait < BitePause - 0.5) {
			const [dx, dz] = [body.x - this.drawnAt.x, body.z - this.drawnAt.z];
			me.heading = Math.hypot(dx, dz) > 0 ? Math.atan2(dx, dz) : me.heading;
		}

		this.drawnAt = {x: body.x, z: body.z};
		Object.assign(me, {x: body.x, z: body.z});

		me.phase = (me.phase + (me.walking ? 0.02 : 0.004)) % 1;
		this.putDead(cast, me, body.y, scale, putStill);
	}

	private drawnAt: {x: number; z: number} = null;

	private putDead(cast: Cast | null, dead: Dead, y: number, scale: number, putStill: PutStill): void {
		if (cast) {
			cast.putDead(dead, dead.look, {x: dead.x, y, z: dead.z, turn: dead.heading, scale: scale * dead.tall}, dead.wait, dead.hits,
				getEyes(dead, y, scale), dead.tint);
		} else {
			putStill('dead', dead.look, dead.walking, dead.phase, dead.x, y, dead.z, dead.heading, dead.tall);
		}
	}

	/** The camera is up in the air, or the page is somewhere else */
	public hide(): void {
		this.moves.hide();
		this.unstuck.hide();
		this.hiders.hide();
		this.eye.hide();
		this.first?.hide();
		this.ears.hide();
		this.leap.hide();
		this.warp.hide();
		this.hud.hide();
		setRadar(null);
		this.map.close();
		getActionDock().hide('fire');
		getActionDock().hide('T');
		tongueLine.points = [];
	}
}
