import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {Rules} from "../../../lib/game/infection";

/** Playing against somebody (#890): he comes before any of the living */
export default class RivalBite implements InfectionPart {
	public constructor(private readonly kit: InfectionKit) {
	}

	public press({game, hunter, world}: InfectionStep): boolean {
		const {biteRival, controls} = this.kit.place;

		// not through the floor from upstairs
		if (controls.collision.isUpstairs(hunter.x, hunter.z, controls.feetHeight) || !biteRival?.(hunter, world)) {
			return false;
		}

		game.wait = Rules.bitePause;
		controls.playFight(['bitten']);

		return true;
	}
}
