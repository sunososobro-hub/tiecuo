import '~/street/partmoor/sound.js';
import {createStreetSounds} from '~/street/sounds.js';
import MathUtils from "~/lib/math/MathUtils";
import PerspectiveCamera from "~/lib/core/PerspectiveCamera";
import TerrainHeightProvider from "~/app/terrain/TerrainHeightProvider";
import WalkCollision from "~/app/controls/WalkCollision";
import {TrialArea} from "../world/story/trialArea";
import {CrouchStepLoudness} from "./crouch";

// Footsteps and wind for the walking person, inside the test area of docs/test-area.md only. Same sounds as /street/

/** A longer move in one frame is a jump to another place, not a walk, in meters */
const MaxStep = 5;

export default class WalkSounds {
	private readonly sounds = createStreetSounds();
	private readonly button: HTMLButtonElement = document.createElement('button');
	private last: {x: number; z: number} = null;

	public constructor(
		private readonly camera: PerspectiveCamera,
		private readonly collision: WalkCollision,
		private readonly terrainHeightProvider: TerrainHeightProvider
	) {
		this.button.style.cssText = 'position:fixed;z-index:10;' +
			'padding:8px 16px;border:0;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font-size:14px;';
		// its place is in SurvivalDash.scss, clear of the panels
		this.button.className = 'walk-mute';
		this.button.hidden = true;
		this.button.addEventListener('click', () => {
			this.button.blur();
			this.toggle();
		});
		document.body.appendChild(this.button);
		this.updateLabel();

		document.addEventListener('keydown', (e: KeyboardEvent) => {
			const isTyping = document.activeElement instanceof HTMLInputElement;

			if (e.code === 'KeyM' && !this.button.hidden && !isTyping && !e.repeat && !e.ctrlKey && !e.metaKey) {
				this.toggle();
			}
		});
	}

	private toggle(): void {
		this.sounds.toggle();
		this.updateLabel();
	}

	private updateLabel(): void {
		this.button.textContent = this.sounds.quiet ? '開聲音' : '靜音';
	}

	public update(deltaTime: number, isWalking: boolean, isFootfall: boolean, isCrouching: boolean): void {
		const {x, z} = this.camera.position;
		const {lat, lon} = MathUtils.meters2degrees(x, z);
		const isHeard = isWalking &&
			lat >= TrialArea.south && lat <= TrialArea.north && lon >= TrialArea.west && lon <= TrialArea.east;

		if (!isHeard) {
			if (this.last) {
				this.sounds.stop();
				this.button.hidden = true;
				this.last = null;
			}

			return;
		}

		const moved = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
		const ground = this.terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);
		const isIndoors = ground !== null && this.collision.isIndoors(x, z, ground);

		this.button.hidden = false;
		this.last = {x, z};
		this.sounds.update(deltaTime, moved < MaxStep ? moved : 0, isIndoors ? 'tile' : 'road', isIndoors, isFootfall,
			isCrouching ? CrouchStepLoudness : 1);
	}
}
