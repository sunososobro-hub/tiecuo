import getActionDock from "../story/ActionDock";
import {Curtain, dropCurtain} from "../../ui/infection/Curtain";
import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import MathUtils from "~/lib/math/MathUtils";
import {alarm, Infection, InfectionWorld} from "../../../lib/game/infection";
import {findCell, getCentre} from "../../../lib/game/island";
import {Tuning} from "../../../lib/game/tuning";
import {landFar, Point, Rest, roadPoints, stageChase, towards, WarpTarget, pickTarget} from "../../../lib/game/warp";
import type Near from "./near";

/** Seconds the houses get at the other end before anybody is put there, and the longest one waits for a place */
const HousesFirst = 1.5;
const GiveUp = 8;
/** How far down one looks on arriving, radians: whoever is 30 m off stays clear of the bars at the top */
const Pitch = 0.06;
/** 估: so long the map at the other end has to have been in the picture before the curtain goes up, seconds */
const Settle = 0.5;
/** Longer than this without arriving and one is taken back; the way back gets `BackMost`. Seconds by the clock */
const Lost = 45;
const BackMost = 15;
const Key = 'B';

const toPoint = (cell: number): Point => {
	const {lat, lon} = getCentre(cell);
	const at = MathUtils.degrees2meters(lat, lon);

	return {x: at.x, z: at.y};
};

/** The button that takes the player to where the chase is (#849): the rules are in `lib/game/warp` */
export default class Warp implements InfectionPart {
	private readonly rest = new Rest();
	/** On the way, behind the curtain: first the map there has to load, then everybody is set out */
	private going: {
		target: WarpTarget; from: Point;
		/** Null once it is up */
		curtain: Curtain; waited: number; built: number;
		/** The player stands at the other end */
		there: boolean;
		/** It could not be reached: on the way back to `from` */
		isBack: boolean;
	} = null;
	/** By the clock: no frame of the game is played while the map loads, and the curtain must not stay for good */
	private timer: ReturnType<typeof setTimeout> = null;
	private wants: boolean = false;
	/** With nobody chasing: whom the arrow leads to until one is near, or null */
	private lead: Point | null = null;
	private readonly controls: InfectionKit['place']['controls'];

	public constructor(private readonly kit: InfectionKit) {
		this.controls = kit.place.controls;
		Object.assign(kit.body, {isGoing: () => this.going !== null, lead: () => this.lead});
	}

	/** The player's teeth found somebody */
	public found(): void {
		this.rest.clear();
	}

	/** A chase in person: somebody running, one of the dead near behind */
	private findChase(game: Infection, scale: number): {cell: number; at: Point} | null {
		const prey = game.humans.find(human => human.mood === 'flee' && human.held !== 'hidden' &&
			game.turned.some(one => one.rising <= 0 && Math.hypot(one.x - human.x, one.z - human.z) < 25 * scale));

		if (!prey) {
			return null;
		}

		const {lat, lon} = MathUtils.meters2degrees(prey.x, prey.z);
		const cell = findCell(lat, lon);

		return cell < 0 ? null : {cell, at: {x: prey.x, z: prey.z}};
	}

	private jump(game: Infection, near: Near, me: Point, scale: number): void {
		const target = pickTarget(me, this.findChase(game, scale), near.count(), toPoint, scale);

		if (!target) {
			return;
		}

		near.clear();
		this.lead = null;
		game.crumbs = [];
		this.rest.start();
		const curtain = dropCurtain(target.isChase ? '前往追逐現場' : '前往有活人的地方', '載入地圖…');
		this.going = {target, from: {x: me.x, z: me.z}, curtain, waited: 0, built: 0, there: false, isBack: false};
		this.wait(Lost, () => this.overdue());
		const to = target.isChase ? target.at :
			towards(me, target.at, (Tuning.game.jumpNear + Tuning.game.jumpFar) / 2, scale);
		this.controls.teleport(to.x, to.z);
	}

	private wait(seconds: number, then: () => void): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(then, seconds * 1000);
	}

	/** The curtain goes up, however the jump went */
	private finish(reason: string = null): void {
		clearTimeout(this.timer);
		this.going?.curtain?.lift();
		this.going = null;

		if (reason) {
			this.kit.say(reason, 5);
		}
	}

	private overdue(): void {
		const {going} = this;

		if (going.there) {
			// there, but the frames crawl: the curtain goes up, and everybody is still set out when it is time
			going.curtain.lift();
			going.curtain = null;

			return;
		}

		going.isBack = true;
		going.curtain?.step(0.5, 0.95, BackMost, '那裡的地圖載不下來，送你回原地…');
		this.rest.clear();
		this.controls.teleport(going.from.x, going.from.z);
		this.wait(BackMost, () => this.finish('那裡的地圖載不下來，等一下再試'));
	}

	/** At the other end, the map loaded: the player, the quarry and the chaser to their places. True when done */
	private arrive(game: Infection, near: Near, me: Point, world: InfectionWorld, seconds: number): void {
		const {going} = this;
		const {scale} = world;
		const {target} = going;

		if (going.isBack) {
			if (Math.hypot(me.x - going.from.x, me.z - going.from.z) < 150 * scale) {
				this.finish('那裡的地圖載不下來，等一下再試');
			}

			return;
		}

		// still where one set out from: the other end is not there yet
		if (Math.hypot(me.x - target.at.x, me.z - target.at.z) > (Tuning.game.jumpFar + 150) * scale) {
			return;
		}

		going.there = true;
		going.waited += seconds;
		going.built += (this.kit.place.isMapBuilt?.() ?? true) ? seconds : 0;

		// nobody is set out before the street can be seen: they would run off behind the curtain
		if (going.waited < HousesFirst || going.built < Settle && going.waited < GiveUp) {
			return;
		}

		const roads = roadPoints(this.kit.place.getLanes(), scale);
		const stage = target.isChase ? stageChase(me, roads, world) : null;
		const land = target.isChase ? stage?.land : landFar(me, target.at, roads, world);

		if (!land && going.waited < GiveUp) {
			return;
		}

		if (land) {
			this.controls.stepTo(land.x, land.z);
		}

		const from = land ?? me;
		const look = stage?.prey ?? target.at;

		if (stage) {
			near.stage(target.cell, stage.prey, stage.chaser);
			// it runs at once, from the one behind it
			alarm(game, stage.chaser, scale);
			this.kit.say('同伴在追！上去咬住他', 4);
		}

		// none of the living is set out right where one came down
		near.quiet = {x: from.x, z: from.z, radius: Tuning.game.jumpClosest * scale};

		if (!stage && !target.isChase) {
			near.quiet = {x: from.x, z: from.z, radius: Tuning.game.jumpNear * scale};
			this.lead = target.at;
			this.kit.say('沒有人在追。活人在前面，順著箭頭找', 5);
		}

		if (target.isChase && !stage) {
			this.kit.say('那裡擺不開，追逐沒接上。附近找找', 5);
		}

		const way = Math.atan2(look.z - from.z, look.x - from.x) - this.controls.walkYaw;
		this.controls.turnView(Math.atan2(Math.sin(way), Math.cos(way)), Pitch - this.controls.walkPitch);
		this.finish();
	}

	/** The player is taken elsewhere some other way (#904) */
	public leave(): void {
		this.finish();
		this.lead = null;
	}

	/** One step while the player is on foot in the game */
	public update({game, near, hunter: me, world, seconds, isRiding, isReady}: InfectionStep): void {
		if (!isReady) {
			return;
		}

		const {body} = this.kit;
		const isUsable = !game.isOver && !isRiding && body.isOnFoot() && !body.isLeaping();
		this.rest.pass(seconds);

		// there, or gone off elsewhere: the usual nose again, and people appear as usual
		const gone = near.quiet ? Math.hypot(me.x - near.quiet.x, me.z - near.quiet.z) : 0;

		if (near.quiet && gone > near.quiet.radius * 0.7) {
			near.quiet = null;
			this.lead = null;
		}

		if (this.lead && (game.humans.length > 0 || Math.hypot(me.x - this.lead.x, me.z - this.lead.z) < 40 * world.scale)) {
			this.lead = null;
		}

		if (this.going) {
			this.arrive(game, near, me, world, seconds);
		} else if (this.wants && isUsable && this.rest.left === 0) {
			this.jump(game, near, me, world.scale);
		} else if (this.wants && isUsable) {
			// on a computer the button is not on screen (#796): the key says why nothing happens
			this.kit.say(`冷卻中，還要 ${Math.ceil(this.rest.left)} 秒`, 2);
		}

		this.wants = false;
		const label = this.rest.left > 0 ? `冷卻 ${Math.ceil(this.rest.left)} 秒` : '去追人';
		getActionDock().show(Key, isUsable ? label : null, () => {
			this.wants = true;
		});

		if (isUsable) {
			getActionDock().rest(Key, this.rest.left > 0);
		}
	}

	public hide(): void {
		this.wants = false;
		getActionDock().hide(Key);
	}
}
