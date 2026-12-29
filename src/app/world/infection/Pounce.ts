import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {Rules} from "../../../lib/game/infection";
import {createPounce, isPrey, paceOf, updatePounce} from "../../../lib/game/pounce";
import {isUnfound} from "../../../lib/game/radar";

/** Somebody seen ahead: after him by itself, faster for a moment (#851) */
export default class Pounce implements InfectionPart {
	private readonly pounce = createPounce();

	public constructor(private readonly kit: InfectionKit) {
		kit.body.pace = (): number => paceOf(this.pounce, Rules.playerShare);
	}

	public act({game, hunter, world, seconds, isRiding}: InfectionStep): void {
		const {body, place: {controls}} = this.kit;
		const view = Math.PI / 2 - controls.walkYaw;
		const isSeen = !isRiding && !body.isLeaping() && this.pounce.wait === 0 && game.humans.some(one => (
			!isUnfound(one) && isPrey(hunter, view, one, world.scale) && world.canSee(hunter, one)
		));

		if (updatePounce(this.pounce, isSeen, hunter.speed, Rules.playerShare, seconds)) {
			controls.pushFightFov();
			this.kit.say('撲上去！', 1.5);
		}
	}
}
