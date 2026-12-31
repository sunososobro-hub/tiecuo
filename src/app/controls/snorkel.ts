import {createSwim, SwimState} from '../../../partmoor/swim/swim.js';
import {createUnderwater} from '../../../partmoor/underwater/av/underwater.js';
import type {SoundGraph} from "~/app/controls/DriveSounds";
import type {Swimmer} from "~/app/controls/FreeControlsNavigator";
import type {ActionDock} from "~/app/world/story/ActionDock";
import {getIslandFloor} from "~/app/terrain/islandLand";
import {isIslandShown} from "~/lib/scenery/island";
import {isSnorkelPlace, SnorkelConfig} from "~/lib/scenery/snorkel";

// Snorkelling off the east reef of the island (#1032). The body is partmoor's `swim` and what is heard under water its
// `underwater`; here is only where it happens and its button. Walking into the sea there, one wades, floats, and walks
// out again

/** Meters in one step beyond which one was carried there, not swam */
const Jump = 5;

export class Snorkel implements Swimmer {
	private readonly body = createSwim(SnorkelConfig.swim);
	private state: SwimState = null;
	private isDiveHeld: boolean = false;
	private last: {x: number; z: number} = null;
	/** About meters a second */
	private speed: number = 0;
	private water: ReturnType<typeof createUnderwater> = null;
	private isUnder: boolean = false;

	public constructor(
		private readonly getFloor: (x: number, z: number) => number | null,
		private readonly isOpen: (x: number, z: number) => boolean
	) {}

	/** Meters of water over the bottom; null on land, and where one may not swim */
	private getDepth(x: number, z: number): number | null {
		const floor = this.isOpen(x, z) ? this.getFloor(x, z) : null;

		return floor !== null && floor < 0 ? -floor : null;
	}

	public get isIn(): boolean {
		return this.state !== null;
	}

	public get pace(): number {
		return !this.state ? 1 : this.state.afloat ? SnorkelConfig.swimPace : SnorkelConfig.wadePace;
	}

	/** Out in the water nobody goes past the edge of the place, but slides along it */
	public step(from: {x: number; z: number}, x: number, z: number): {x: number; z: number} | null {
		if (this.getDepth(x, z) !== null) {
			return {x, z};
		}

		if (!this.state?.afloat || this.getFloor(x, z) >= 0) {
			return null;
		}

		return [{x, z: from.z}, {x: from.x, z}].find(at => this.getDepth(at.x, at.z) !== null) ?? {x: from.x, z: from.z};
	}

	public update(x: number, z: number, pitch: number, seconds: number, isOnFloor: boolean): number | null {
		const depth = isOnFloor ? null : this.getDepth(x, z);

		if (this.last && Math.hypot(x - this.last.x, z - this.last.z) > Jump) {
			this.body.reset();
		}

		this.speed = this.last && seconds > 0 ? Math.min(4, Math.hypot(x - this.last.x, z - this.last.z) / seconds) : 0;
		this.last = {x, z};

		if (depth === null) {
			if (this.state) {
				this.state = null;
				this.body.reset();
			}

			return null;
		}

		this.state = this.body.step({depth, pitch, dive: this.isDiveHeld}, seconds);

		return this.state.eye;
	}

	/** Under the water everything else is dull and the water is heard, under the same mute as the rest */
	public playSound(graph: SoundGraph | null): void {
		if (!graph) {
			return;
		}

		const under = this.state !== null && this.state.eye < 0;

		if (under) {
			this.water ??= createUnderwater({sound: graph});
		}

		this.water?.update({under, depth: under ? -this.state.eye : 0, speed: this.speed});

		if (under !== this.isUnder) {
			this.isUnder = under;
			graph.muffle(under ? 1 : 0);
		}
	}

	/** Held to dive, and it tells how much breath is left */
	public showButton(dock: Pick<ActionDock, 'show'>, isWalking: boolean): void {
		const state = isWalking && this.state?.afloat ? this.state : null;

		if (!state) {
			this.isDiveHeld = false;
		}

		const label = !state ? null : state.tired ? '喘口氣' : state.breath < 1 ?
			`憋氣 ${'●'.repeat(Math.ceil(state.breath * 5))}${'○'.repeat(5 - Math.ceil(state.breath * 5))}` : '按住下潛';

		dock.show('Space', label, () => {}, false, {press: isDown => this.isDiveHeld = isDown});
	}
}

/** Null without the island: walking in every other game is as it was */
export default function createSnorkel(): Snorkel | null {
	return isIslandShown() ? new Snorkel(getIslandFloor, isSnorkelPlace) : null;
}
