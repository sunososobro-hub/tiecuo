import getActionDock from "../story/ActionDock";
import type {HuntSight} from "./HunterEye";
import type {Home} from "../../../lib/game/hiding";
import {createHunterEars, earLabel, earShine, listen, updateEars} from "../../../lib/game/hunterEars";

/** So many of the houses are heard breathing at a press */
const Heard = 3;

/** The button of the hunter's ears (#864) and what of it is to be drawn (`three/houseMarks.ts`) */
export default class HunterEarsView {
	private readonly ears = createHunterEars();
	private wants: boolean = false;

	public constructor(
		private readonly sight: HuntSight,
		private readonly find: (at: {x: number; z: number}, scale: number) => Home[],
		private readonly say: (text: string, seconds: number) => void,
		private readonly play: (voices: {name: string; x: number; z: number; volume: number}[], scale: number) => void
	) {
	}

	public update(me: {x: number; z: number}, scale: number, seconds: number, isHunting: boolean): void {
		updateEars(this.ears, seconds);
		this.sight.isListening = true;

		if (this.wants && isHunting && listen(this.ears, () => this.find(me, scale))) {
			const {houses} = this.ears;
			this.say(houses.length ? '屋裡有人！' : '附近的屋裡沒有聲音。', 2);
			// each from the middle of its house, so one hears which way
			this.play(houses.slice(0, Heard).map(({walls, x, z}) => ({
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
