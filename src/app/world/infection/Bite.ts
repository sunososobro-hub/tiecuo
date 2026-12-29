import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {bite, biteReach, findNearest} from "../../../lib/game/infection";

/** The player's teeth: whoever is near enough comes before a door or a window */
export default class Bite implements InfectionPart {
	public readonly help = {keys: '左鍵咬、撞門和破窗', touch: '靠近按「咬」'};

	public constructor(private readonly kit: InfectionKit) {
	}

	public press({game, hunter, world}: InfectionStep): boolean {
		const {me, place: {controls}} = this.kit;
		const {x, z} = hunter;
		// not through the floor from upstairs
		const turned = controls.collision.isUpstairs(x, z, controls.feetHeight) ? null : bite(game, hunter, world);

		if (!turned) {
			return false;
		}

		me.heading = Math.atan2(turned.x - x, turned.z - z);
		this.kit.struck(turned, world.scale, true);

		return true;
	}

	public label({game, hunter: {x, z}, world}: InfectionStep): string | null {
		const prey = findNearest(game, {x, z});

		return prey && Math.hypot(prey.x - x, prey.z - z) < biteReach(game) * world.scale ? '咬' : null;
	}
}
