import type {InfectionKit, InfectionPart} from "./parts";
import {firstStep} from "./firstSteps";

/** Nothing in reach: a snap at the air */
export default class Swing implements InfectionPart {
	public constructor(private readonly kit: InfectionKit) {
	}

	public press(): boolean {
		this.kit.place.controls.playFight(['swing']);
		firstStep('miss');

		return true;
	}

	public label(): string {
		return '咬';
	}
}
