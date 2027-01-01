import getActionDock from "../story/ActionDock";
import type Cast from "../people/Cast";
import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import type {Human} from "../../../lib/game/infection";
import {BitePause} from "../../../lib/game/dead";
import {createLeap, findPrey, startLeap, stopLeap, updateLeap} from "../../../lib/game/leap";

/** 估：how far the view goes down on to whom one holds, radians */
const Down = 0.7;

/** The leap of the one who plays the dead (#858): the button, the jump itself, the view and how both are drawn */
export default class LeapView implements InfectionPart {
	private readonly leaping = createLeap();
	private wants: boolean = false;
	/** How far the view is down for it, radians: given back at the end */
	private tilt: number = 0;
	private since: number = 0;
	/** The leap is seen through one's own eyes: the view from behind comes back after */
	private wasBehind: boolean = false;

	private readonly controls: InfectionKit['place']['controls'];

	public constructor(private readonly kit: InfectionKit) {
		this.controls = kit.place.controls;
		kit.body.isLeaping = (): boolean => this.isBusy;
	}

	/** In the air or on somebody: no walking and no biting of its own */
	private get isBusy(): boolean {
		return this.leaping.phase !== 'idle';
	}

	private get isPinning(): boolean {
		return this.leaping.phase === 'pin';
	}

	public act({game, world, seconds, isRiding}: InfectionStep): void {
		const isFree = !game.isOver && !isRiding && this.kit.body.isOnFoot();
		const {controls, leaping: leap} = this;
		const {x, z} = controls.personPosition;
		const feet = controls.feetHeight;
		const me = {
			x, z, yaw: controls.walkYaw,
			stands: feet !== null && controls.collision.getFloorHeight(x, z, feet) !== null ? feet : undefined
		};
		const isUsable = isFree && feet !== null && !controls.collision.isUpstairs(x, z, feet);

		if (!isUsable && this.isBusy) {
			stopLeap(leap);
		}

		if (this.wants && isUsable) {
			const prey = startLeap(leap, game, me, world);

			if (prey) {
				// the eyes on to them
				this.wasBehind = controls.isThirdPerson;

				if (this.wasBehind) {
					controls.toggleThirdPerson();
				}

				const turn = Math.atan2(prey.z - z, prey.x - x) - me.yaw;
				controls.turnView(Math.atan2(Math.sin(turn), Math.cos(turn)), 0);
				controls.pushFightFov();
				controls.playFight(['swing']);
			}
		}

		this.wants = false;
		const step = updateLeap(leap, game, world, seconds);

		if (step) {
			// held still on them, the camera is left alone
			if (leap.phase === 'leap' || step.isLanding) {
				controls.nudgeTo(step.at.x, step.at.z);
			}

			if (step.isLanding) {
				this.since = 0;
				controls.pushFightFov();
				controls.playFight(['fall', 'thud']);
				// a muffled grunt: no scream, no blood
				controls.playVoices([{name: 'grunt_m_1', x: step.at.x, z: step.at.z, volume: 0.8}], world.scale);
			}
		}

		this.lookBack();
		this.shake(seconds);
		getActionDock().show('H', isUsable && !this.isBusy && leap.rest === 0 && findPrey(game, me, world) ? '飛撲' : null, () => {
			this.wants = true;
		});

		if (step?.turned) {
			this.kit.me.wait = BitePause;
			this.kit.struck(step.turned, world.scale, true, false);
		}
	}

	/** Behind the shoulder again, once it is over */
	private lookBack(): void {
		if (this.wasBehind && !this.isBusy) {
			this.wasBehind = false;

			if (!this.controls.isThirdPerson) {
				this.controls.toggleThirdPerson();
			}
		}
	}

	/** Down on to them with a jolt that dies away, and up again after */
	private shake(seconds: number): void {
		this.since += seconds;
		const aim = this.isPinning ? Down + Math.sin(this.since * 32) * 0.09 * Math.max(0, 1 - this.since * 2) : 0;
		const next = this.tilt + (aim - this.tilt) * Math.min(1, seconds * 14);

		if (Math.abs(next - this.tilt) > 1e-4) {
			this.controls.turnView(0, next - this.tilt);
			this.tilt = next;
		}
	}

	/** Draws whom one holds down, on the back; false for anybody else */
	public drawHuman(cast: Cast, human: Human, y: number | null, scale: number): boolean {
		if (y === null || human.held !== 'down') {
			return false;
		}

		// on their feet until one is on them
		cast.putSurvivor(human, human.look, {x: human.x, y, z: human.z, turn: human.heading, scale},
			this.isPinning && !human.upright ? 'lie' : 'shield', true);

		return true;
	}

	public hide(): void {
		stopLeap(this.leaping);
		this.wants = false;
		this.lookBack();
		this.shake(1);
		getActionDock().hide('H');
	}
}
