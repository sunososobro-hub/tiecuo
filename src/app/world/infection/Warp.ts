import getActionDock from "../story/ActionDock";
import type ControlsSystem from "~/app/systems/ControlsSystem";
import MathUtils from "~/lib/math/MathUtils";
import {alarm, Infection, InfectionWorld} from "../../../lib/game/infection";
import {findCell, getCentre} from "../../../lib/game/island";
import type {Lane} from "../../../lib/game/traffic";
import {Tuning} from "../../../lib/game/tuning";
import {landFar, Point, Rest, roadPoints, stageChase, towards, WarpTarget, pickTarget} from "../../../lib/game/warp";
import type Near from "./near";

/** Seconds the houses get at the other end before anybody is put there, and the longest one waits for a place */
const HousesFirst = 1.5;
const GiveUp = 8;
/** How far down one looks on arriving, radians: whoever is 30 m off stays clear of the bars at the top */
const Pitch = 0.06;
/** Longer than this without arriving and the jump is forgotten, seconds on foot */
const Lost = 20;
const Key = 'B';

const toPoint = (cell: number): Point => {
	const {lat, lon} = getCentre(cell);
	const at = MathUtils.degrees2meters(lat, lon);

	return {x: at.x, z: at.y};
};

/** The button that takes the player to where the chase is (#849): the rules are in `lib/game/warp` */
export default class Warp {
	private readonly rest = new Rest();
	/** On the way: first the map there has to load, then everybody is set out */
	private going: {target: WarpTarget; from: Point; waited: number; away: number} = null;
	private wants: boolean = false;
	/** With nobody chasing: whom the arrow leads to until one is near, or null */
	public lead: Point | null = null;

	public constructor(
		private readonly controls: ControlsSystem,
		private readonly getLanes: () => readonly Lane[],
		private readonly say: (text: string, seconds: number) => void
	) {
	}

	public get isGoing(): boolean {
		return this.going !== null;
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
		this.going = {target, from: {x: me.x, z: me.z}, waited: 0, away: 0};
		const to = target.isChase ? target.at :
			towards(me, target.at, (Tuning.game.jumpNear + Tuning.game.jumpFar) / 2, scale);
		this.controls.teleport(to.x, to.z);
	}

	/** At the other end, the map loaded: the player, the quarry and the chaser to their places. True when done */
	private arrive(game: Infection, near: Near, me: Point, world: InfectionWorld, seconds: number): void {
		const {going} = this;
		const {scale} = world;
		const {target} = going;

		// still where one set out from: the other end is not there yet
		if (Math.hypot(me.x - target.at.x, me.z - target.at.z) > (Tuning.game.jumpFar + 150) * scale) {
			going.away += seconds;
			this.going = going.away > Lost ? null : going;

			return;
		}

		going.waited += seconds;

		if (going.waited < HousesFirst) {
			return;
		}

		const roads = roadPoints(this.getLanes(), scale);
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
			this.say('同伴在追！上去咬住他', 4);
		}

		// none of the living is set out right where one came down
		near.quiet = {x: from.x, z: from.z, radius: Tuning.game.jumpClosest * scale};

		if (!stage && !target.isChase) {
			near.quiet = {x: from.x, z: from.z, radius: Tuning.game.jumpNear * scale};
			this.lead = target.at;
			this.say('沒有人在追。活人在前面，順著箭頭找', 5);
		}

		const way = Math.atan2(look.z - from.z, look.x - from.x) - this.controls.walkYaw;
		this.controls.turnView(Math.atan2(Math.sin(way), Math.cos(way)), Pitch - this.controls.walkPitch);
		this.going = null;
	}

	/** The player is taken elsewhere some other way (#904) */
	public cancel(): void {
		this.going = null;
		this.lead = null;
	}

	/** One step while the player is on foot in the game */
	public update(
		game: Infection, near: Near, me: Point, world: InfectionWorld, seconds: number, isUsable: boolean
	): void {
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
		}

		this.wants = false;
		const label = this.rest.left > 0 ? `跳 ${Math.ceil(this.rest.left)}` : '跳過去';
		getActionDock().show(Key, isUsable ? label : null, () => {
			this.wants = true;
		});
	}

	public hide(): void {
		this.wants = false;
		getActionDock().hide(Key);
	}
}
