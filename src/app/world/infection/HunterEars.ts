import getActionDock from "../story/ActionDock";
import type {HuntSight} from "./HunterEye";
import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";
import {createHunterEars, earLabel, earShine, listen, updateEars} from "../../../lib/game/hunterEars";

/** So many of the houses are heard breathing at a press */
const Heard = 3;

/** The button of the hunter's ears (#864) and what of it is to be drawn (`three/houseMarks.ts`) */
export default class HunterEarsView implements InfectionPart {
	private readonly ears = createHunterEars();
	private wants: boolean = false;

	private readonly sight: HuntSight;

	public constructor(private readonly kit: InfectionKit) {
		this.sight = kit.place.hunting;
	}

	public update({game, hunter: me, world: {scale}, seconds, isReady}: InfectionStep): void {
		const isHunting = isReady && !game.isOver;
		updateEars(this.ears, seconds);
		this.sight.isListening = true;

		if (this.wants && isHunting && listen(this.ears, () => this.kit.body.heard(me, scale))) {
			const {houses} = this.ears;
			this.kit.say(houses.length ? '屋裡有人！' : '附近的屋裡沒有聲音。', 2);
			// each from the middle of its house, so one hears which way
			this.kit.place.controls.playVoices(houses.slice(0, Heard).map(({walls, x, z}) => ({
				name: 'mask_breath',
				x: x + walls.reduce((sum, wall) => sum + wall.ax, 0) / walls.length,
				z: z + walls.reduce((sum, wall) => sum + wall.az, 0) / walls.length,
				volume: 1
			})), scale);
		}

		this.wants = false;
		getActionDock().show('Y', isHunting ? earLabel(this.ears) : null, () => {
			this.wants = true;
		});

		this.sight.houses = isHunting ? this.ears.houses : [];
		this.sight.shine = earShine(this.ears);
	}

	public hide(): void {
		this.sight.houses = [];
		getActionDock().hide('Y');
	}
}
