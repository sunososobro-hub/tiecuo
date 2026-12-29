import getActionDock from "../story/ActionDock";
import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {HideBodyDistance} from "../../controls/thirdPerson";
import {BitePause} from "../../../lib/game/dead";
import {createTongue, findPrey, isReady, letGo, shoot, Tongued, TongueWorld, updateTongue} from "../../../lib/game/tongue";
import {tongueLine} from "../../../lib/game/tongueLine";

/** The tongue (#788): the button when somebody is in reach, what it does in a step, and the line that is drawn */
export default class Tongue implements InfectionPart {
	public readonly help = {keys: 'T 吐舌頭', touch: '遠一點按「舌頭」'};
	private readonly tongue = createTongue();
	private wants: boolean = false;

	public constructor(private readonly kit: InfectionKit) {
	}

	public update({game, world, seconds, isRiding, isReady: isBegun}: InfectionStep): void {
		const {tongue} = this;
		const {body, me: self, place: {controls, getHeight}} = this.kit;
		const {scale} = world;
		const {x, z} = controls.personPosition;
		const feet = controls.feetHeight;
		const me: Tongued = {x, z, feet, yaw: controls.walkYaw};
		const reach: TongueWorld = {
			scale, ground: getHeight, holes: body.holes, street: world,
			isClear: (from, to): boolean => controls.collision.isClear({x: from.x, y: from.feet, z: from.z}, {x: to.x, y: to.feet, z: to.z}),
			isFloorBetween: (from, to): boolean => controls.collision.isFloorBetween(from.x, from.z, from.feet, to.x, to.z)
		};
		const isUsable = isBegun && !game.isOver && !isRiding && !body.isGoing() && !body.isLeaping() && feet !== null && !body.isClimbing();

		if (!isUsable && tongue.phase !== 'idle') {
			letGo(tongue);
		}

		if (this.wants && isUsable) {
			const prey = shoot(tongue, game, me, reach);

			if (prey) {
				controls.pushFightFov();
				controls.playCue('tongue_out');
				body.cry('found', prey, scale);
			}
		}

		this.wants = false;
		const event = feet === null ? null : updateTongue(tongue, game, me, reach, seconds);

		if (event?.kind === 'stick') {
			controls.playCue('tongue_stick');
		} else if (event?.kind === 'pull') {
			controls.playCue('tongue_back');
		} else if (event?.kind === 'bitten') {
			self.wait = BitePause;
			this.kit.struck(event.turned, scale, true);
		}

		// the body turns to where it shoots
		if (tongue.tip && tongue.phase !== 'idle') {
			self.heading = Math.atan2(tongue.tip.x - x, tongue.tip.z - z);
		}

		const isLit = isUsable && isReady(tongue) && findPrey(game, me, reach) !== null;
		getActionDock().show('T', isLit ? '舌頭' : null, () => {
			this.wants = true;
		});
	}

	/** From the mouth, or from just under the eyes when one looks through them */
	public draw(scale: number): void {
		const {controls} = this.kit.place;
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

	public hide(): void {
		this.wants = false;
		tongueLine.points = [];
		getActionDock().hide('T');
	}
}
