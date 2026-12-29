import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {bashDoor, canBash, DoorHandle} from "../interiors/doors";
import {alarm, Infection, Turned} from "../../../lib/game/infection";
import {woodBursts} from "../../../lib/game/woodBursts";

/** One of one's own this near to a door that is hit throws itself against it too, metres */
const JoinWithin = 2.5;
/** Seconds between two blows of one of them */
const CompanionPause = 1;
/** Slower than this while wanting to go on is held up, metres a second */
const HeldUp = 0.35;

/** A blow against a door: where, and whether it gave way. Map units */
export interface Bang {
	x: number;
	z: number;
	isBroken: boolean;
}

/** The front doors against the dead (#810): the player bursts them, and one's own hit at them */
export default class DoorBash implements InfectionPart {
	public readonly help = {touch: '關著的門可撞開'};
	private readonly controls: InfectionKit['place']['controls'];
	/** The shut door in reach in this step */
	private door: DoorHandle | null = null;

	public constructor(private readonly kit: InfectionKit) {
		this.controls = kit.place.controls;
	}

	public look({game, isRiding}: InfectionStep): void {
		this.door = game.isOver || isRiding ? null : this.find();
	}

	public press({game, world}: InfectionStep): boolean {
		if (!this.door) {
			return false;
		}

		this.bang(game, this.hit(this.door), world.scale);

		return true;
	}

	public label(): string | null {
		return this.door && '撞門';
	}

	public others({game, world}: InfectionStep): void {
		for (const at of this.helped(game, world.scale)) {
			this.bang(game, at, world.scale);
		}
	}

	/** A door was hit or gave way: whoever is inside hears it and runs */
	private bang(game: Infection, {x, z, isBroken}: Bang, scale: number): void {
		alarm(game, {x, z}, scale);
		this.kit.body.flush({x, z}, scale);

		if (isBroken) {
			this.kit.say('門撞開了！', 2);
		}
	}

	private findAt(x: number, z: number, feet: number | null): DoorHandle | null {
		const handle = this.controls.collision.findHandle(x, z, feet);

		return handle && canBash(handle) ? handle : null;
	}

	/** The shut door within the player's reach, or null */
	public find(): DoorHandle | null {
		const {x, z} = this.controls.personPosition;

		return this.findAt(x, z, this.controls.feetHeight);
	}

	private strike(handle: DoorHandle, isForced: boolean = false): Bang {
		const isBroken = bashDoor(handle, isForced);

		if (handle.isShutter) {
			this.controls.playDoorSound(isBroken ? 'shutter_roll' : 'shutter_rattle');
		} else if (isBroken) {
			this.controls.playCue('floor_collapse');
			// the door's own place is within its tile: the handle's is that of the map
			const {x, z, door: {floorHeight, inX, inZ, scale}} = handle;
			woodBursts.push({x, y: floorHeight + scale, z, floor: floorHeight, dx: inX, dz: inZ, scale});
		}

		return {x: handle.x, z: handle.z, isBroken};
	}

	/** The player's blow: the door is open at once (#858) */
	public hit(handle: DoorHandle): Bang {
		this.controls.playFight(['thud']);

		return this.strike(handle, true);
	}

	private isReady({rising, wait, trail, y}: Turned): boolean {
		return rising <= 0 && wait <= 0 && !trail && y === undefined;
	}

	/** Those of one's own that a shut door holds up hit it on their own */
	public helped(game: Infection, scale: number): Bang[] {
		const bangs: Bang[] = [];

		for (const one of game.turned) {
			if (!this.isReady(one) || !one.goal || one.pace >= HeldUp) {
				continue;
			}

			const handle = this.findAt(one.x, one.z, this.kit.place.getHeight(one.x, one.z));
			const isAhead = handle && Math.hypot(one.goal.x - handle.x, one.goal.z - handle.z) < Math.hypot(one.goal.x - one.x, one.goal.z - one.z);

			if (isAhead && Math.hypot(one.x - handle.x, one.z - handle.z) < JoinWithin * scale) {
				one.wait = CompanionPause;
				bangs.push(this.strike(handle));
			}
		}

		return bangs;
	}
}
