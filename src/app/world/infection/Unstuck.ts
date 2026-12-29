import getActionDock from "../story/ActionDock";
import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {Cooldown, createStuck, findWayOut, stepStuck} from "../../../lib/game/unstuck";

/** Waist high: under a shut door and a railing, over a chair or a suitcase, metres */
const Waist = 0.9;
const BodyRadius = 0.4;
/** Indoors one is set near this far inside the front door, metres */
const Inside = 1.2;

/** The button that gets the player out of a tight spot (#810) */
export default class Unstuck implements InfectionPart {
	private readonly stuck = createStuck();

	private readonly controls: InfectionKit['place']['controls'];

	public constructor(private readonly kit: InfectionKit) {
		this.controls = kit.place.controls;
	}

	public look({game, world: {scale}, seconds, isRiding}: InfectionStep): void {
		const isOnFoot = !game.isOver && !isRiding && this.kit.body.isOnFoot();
		const {x, z} = this.controls.personPosition;
		const isStuck = stepStuck(this.stuck, x, z, isOnFoot && this.controls.isPushing, seconds, scale);

		if (isStuck && isOnFoot) {
			getActionDock().show('Q', '脫困', () => this.free(scale));
		} else {
			this.hide();
		}
	}

	private free(scale: number): void {
		const {collision, feetHeight: feet, personPosition: {x, z}} = this.controls;
		const room = collision.findRoom(x, z);
		const toward = room && {x: room.door.x + room.door.inX * Inside * scale, z: room.door.z + room.door.inZ * Inside * scale};
		const y = feet + Waist * scale;
		const to = findWayOut({x, z}, {
			isClear: (a, b) => collision.isClear({x: a.x, y, z: a.z}, {x: b.x, y, z: b.z}),
			isFree: (px, pz) => {
				const pushed = collision.push(px, pz, feet, BodyRadius * scale);

				return Math.hypot(pushed.x - px, pushed.z - pz) < 0.01 * scale && !collision.isDeep(px, pz);
			}
		}, scale, toward);

		if (to) {
			this.controls.nudgeTo(to.x, to.z);
			Object.assign(this.stuck, {pushed: 0, wait: Cooldown});
		}

		this.hide();
	}

	public hide(): void {
		getActionDock().hide('Q');
	}
}
