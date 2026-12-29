import getActionDock from "../story/ActionDock";
import InfectHud from "./InfectHud";
import Hiders from "./Hiders";
import type {Spot} from "../../../lib/game/hiding";
import gameHud from "~/app/gameHud";
import type Cast from "../people/Cast";
import type WalkCollision from "~/app/controls/WalkCollision";
import type ControlsSystem from "~/app/systems/ControlsSystem";
import type {Bleed} from "~/app/systems/PeopleSystem";
import {BitePause, createDead, Dead, SickTint} from "../../../lib/game/dead";
import {createDeadVoices} from "../../../lib/game/deadVoices";
import {
	bite, createInfection, findNearest, Hunter, Infection, InfectionWorld, isPanting, populate, Rules, settle, Turned, updateInfection
} from "../../../lib/game/infection";
import {HideBodyDistance} from "../../controls/thirdPerson";

/** What the game asks of the map around it, handed in by PeopleSystem */
export interface InfectionPlace {
	controls: ControlsSystem;
	getHeight(x: number, z: number): number | null;
	/** Near the houses: where people are to be met */
	isInTown(x: number, z: number): boolean;
	bleeding: Bleed[];
	/** The furniture somebody fits in or under, in the houses that are open (#773) */
	findSpots(): Spot[];
	isFemale(look: number): boolean;
}

/** A still picture instead of a body with bones, for the old engine */
export type PutStill = (kind: 'living' | 'dead', look: number, walking: boolean, phase: number, x: number, y: number, z: number, heading: number, tall: number) => void;

/** How high above the ground one looks and is seen, metres */
const EyeLine = 1.4;
/** Seconds the houses may take, and those for finding everybody; only near the houses at first */
const TownFirst = 4;
const GatherFor = 10;
/** How far down one looks at first, radians */
const StartPitch = 0.06;
/** What the sky shows, minutes of the clock */
const Afternoon = 15 * 60;
/** The player's own clothes among the dead */
const PlayerLook = 0;
/** Metres from the hunting ground at which the player has gone somewhere else: the hunt starts again there */
const LeftBehind = 600;

/**
 * Playing the first of the dead (#728) on the real map: the rules are in `lib/game/infection`, here they meet the ground,
 * the walls, the keys and the picture. Nothing of it is kept in the browser
 */
export default class InfectionGame {
	private game: Infection = null;
	private gather: number = 0;
	private readonly me: Dead = createDead(0, 0, PlayerLook, 0, {tint: SickTint});
	private last: {x: number; z: number} = null;
	private speed: number = 0;
	private readonly voices = createDeadVoices();
	private readonly hud = new InfectHud(() => this.restart(), () => location.reload());
	private readonly isTouch: boolean = window.matchMedia('(pointer: coarse)').matches;
	private wantsBite: boolean = false;
	private readonly hiders: Hiders;
	private readonly fresh: Set<Turned> = new Set();
	private readonly hold = {press: (isDown: boolean): void => {
		this.wantsBite = this.wantsBite || isDown;
	}};

	public constructor(private readonly place: InfectionPlace, private readonly looks: number) {
		// in daylight whatever the real clock says: the living have to be told from the dead at a glance
		gameHud.minutes = Afternoon;
		this.hiders = new Hiders(place.controls, place.findSpots, place.isFemale, (text, seconds) => this.hud.say(text, seconds));

		// with the mouse caught by the game its left button bites, as it hits in the other one
		window.addEventListener('mousedown', e => {
			if (e.button === 0 && document.pointerLockElement) {
				this.wantsBite = true;
			}
		});
	}

	/** On the same street, with new people */
	private restart(): void {
		this.game = null;
		this.last = null;
		this.fresh.clear();
		this.hiders.restart();
	}

	private createWorld(scale: number): InfectionWorld {
		const {getHeight} = this.place;
		const collision: WalkCollision = this.place.controls.collision;
		const eye = (at: {x: number; z: number}): {x: number; y: number; z: number} => ({x: at.x, y: (getHeight(at.x, at.z) ?? 0) + EyeLine * scale, z: at.z});

		return {
			scale,
			allows: (x, z): boolean => {
				const ground = getHeight(x, z);

				return ground !== null && !collision.isDeep(x, z) && !collision.isIndoors(x, z, ground) &&
					(this.gather >= TownFirst || this.place.isInTown(x, z));
			},
			push: (from, x, z, radius): {x: number; z: number} => {
				const ground = getHeight(x, z);

				return ground === null ? {x: from.x, z: from.z} : collision.pushOnFoot(from, x, z, ground, radius);
			},
			canSee: (from, to) => collision.isClear(eye(from), eye(to))
		};
	}

	/** One step of the game. `isPlaying`: the player is on foot; without it everything waits */
	public update(x: number, z: number, scale: number, seconds: number, isPlaying: boolean): void {
		const {controls} = this.place;
		const dock = getActionDock();
		controls.setPace(Rules.playerShare);

		if (!isPlaying || !controls.collision?.isLoaded(x, z)) {
			this.hud.hide();
			dock.hide('fire');
			this.hiders.hide();
			this.wantsBite = false;

			return;
		}

		// after 「去別的地方」 the people are still where the hunt began, on tiles that are gone
		if (this.game && Math.hypot(x - this.game.centre.x, z - this.game.centre.z) > LeftBehind * scale) {
			this.restart();
		}

		if (!this.game) {
			this.game = createInfection({x, z});
			this.gather = 0;
			// people are looked for ahead, not on the ground
			controls.turnView(0, StartPitch - controls.walkPitch);
			this.hud.say(this.isTouch ? '你是第一個殭屍：靠近活人按「咬」。他們起跑快，喘了就追得上' :
				'你是第一個殭屍：WASD 走、Shift 跑、左鍵咬。活人起跑快，喘了就追得上', 12);
		}

		const {game, me} = this;
		const world = this.createWorld(scale);

		// the houses and the street come bit by bit: the clock starts once everybody is there
		if (this.gather < GatherFor || game.total === 0) {
			this.gather += seconds;

			if (populate(game, world, this.looks) === 0) {
				this.gather = GatherFor;
			}
		}

		const isReady = this.gather >= GatherFor && game.total > 0;
		const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) / scale : 0;
		this.last = {x, z};
		// a jump is not a step
		this.speed = seconds > 0 ? Math.min(moved / seconds, 8) : this.speed;
		const hunter: Hunter = {x, z, yaw: controls.walkYaw, speed: this.speed};
		Object.assign(me, {x, z, wait: Math.max(0, me.wait - seconds), walking: this.speed > 0.3});

		if (isReady && !game.isOver) {
			if (this.wantsBite && game.wait === 0) {
				// not through the floor from upstairs
				const isAbove = controls.collision.isUpstairs(x, z, controls.feetHeight);
				const turned = isAbove ? null : bite(game, hunter, world);
				// the snap is seen whether it lands or not
				me.wait = BitePause;
				me.heading = turned ? Math.atan2(turned.x - x, turned.z - z) : Math.PI / 2 - controls.walkYaw;
				controls.pushFightFov();

				if (turned) {
					this.struck(turned, scale, true);
				} else {
					controls.playFight(['swing']);
				}
			}

			for (const turned of updateInfection(game, hunter, world, seconds)) {
				this.struck(turned, scale, false);
			}

			for (const human of game.humans) {
				if (human.cried) {
					human.cried = false;
					this.hiders.cry('chase', human, scale);
				}
			}

			settle(game);
		}

		this.wantsBite = false;
		this.hiders.update(game, hunter, world, seconds, isReady && !game.isOver);
		controls.playVoices(this.voices.update({herd: game.turned, me: {x, z}, scale, seconds, isDown: false, light: null}), scale);
		dock.show('fire', game.isOver ? null : '咬', () => {}, false, this.hold);

		const near = findNearest(game, {x, z});
		// how many there are is only known once everybody is there
		this.hud.show(game, isReady, near && {
			turn: Math.atan2(near.z - z, near.x - x) - controls.walkYaw, far: Math.hypot(near.x - x, near.z - z) / scale
		}, seconds);
	}

	private struck(turned: Turned, scale: number, isMine: boolean): void {
		const {controls, bleeding, getHeight} = this.place;
		const ground = getHeight(turned.x, turned.z);
		this.fresh.add(turned);
		this.hiders.cry('bitten', turned, scale);

		if (ground !== null && bleeding.length < 8) {
			const angle = this.me.heading;
			bleeding.push({x: turned.x, y: ground + EyeLine * scale, z: turned.z, dx: Math.sin(angle), dz: Math.cos(angle), scale});
		}

		if (isMine) {
			controls.playFight(['bitten']);
			this.hud.say(this.game.humans.length > 0 ? '咬到了！他等一下會站起來，跟你一起追。' : '咬到了！', 4);
		} else if (this.game.humans.length > 0) {
			this.hud.say('同伴咬到一個。', 3);
		}
	}

	/** Everybody of this frame, the player too when seen from behind */
	public draw(cast: Cast | null, scale: number, putStill: PutStill): void {
		const {getHeight, controls} = this.place;

		for (const human of this.game?.humans ?? []) {
			if (cast && this.hiders.draw(cast, human, scale)) {
				continue;
			}

			const y = getHeight(human.x, human.z);

			if (y === null) {
				continue;
			}

			if (cast) {
				cast.putSurvivor(human, human.look, {x: human.x, y, z: human.z, turn: human.heading, scale},
					human.mood === 'hide' ? 'hide' : isPanting(human) ? 'pant' : null, human.mood === 'flee');
			} else {
				putStill('living', human.look, human.walking, human.phase, human.x, y, human.z, human.heading, 1);
			}
		}

		for (const one of this.game?.turned ?? []) {
			const y = getHeight(one.x, one.z);

			if (y !== null) {
				this.putDead(cast, one, y, scale, putStill);

				if (this.fresh.delete(one)) {
					cast?.playTurning(one);
				}
			}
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
				dead.goal && {x: dead.goal.x, y: y + EyeLine * scale, z: dead.goal.z}, dead.tint);
		} else {
			putStill('dead', dead.look, dead.walking, dead.phase, dead.x, y, dead.z, dead.heading, dead.tall);
		}
	}

	/** The camera is up in the air, or the page is somewhere else */
	public hide(): void {
		this.hiders.hide();
		this.hud.hide();
		getActionDock().hide('fire');
	}
}
