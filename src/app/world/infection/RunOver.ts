import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {findRunOver, getRunSpeed} from "../../vehicles/runOver";
import {knockDown} from "../../../lib/game/infection";

/** Whoever is driven into goes down and gets up again (#813): no blood, no slow moment, no bite */
export default class RunOver implements InfectionPart {
	public constructor(private readonly kit: InfectionKit) {
	}

	public act({game, world, driven}: InfectionStep): void {
		if (!driven) {
			return;
		}

		const {pose, spec} = driven;
		const {controls} = this.kit.place;
		const standing = game.humans.filter(human => !human.held && !human.down);
		const hits = findRunOver(standing, pose, spec, world.scale)
			.filter(({target}) => knockDown(game, target, pose, spec.width / 2, world));

		if (hits.length > 0) {
			pose.speed *= getRunSpeed(hits.length);
			controls.playCue('body_drop_concrete');
			controls.jolt(0.3);
		}
	}
}
