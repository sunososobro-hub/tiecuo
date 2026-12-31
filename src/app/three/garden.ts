import {isPhone} from "~/app/three/engineChoice";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import ControlsSystem from "~/app/systems/ControlsSystem";
import gameHud from "~/app/gameHud";
import {isIslandShown} from "~/lib/scenery/island";
import {SnorkelConfig} from "~/lib/scenery/snorkel";

// On a computer with WebGPU one who goes under water off the reef is in the garden of abyssal-garden/ (#1118). Its page
// is only asked for then (gardenDoor.ts). Everywhere else, and once it has failed, there is the water of reef/reef.ts

/** Once for each time the eyes go under, and never again after it went wrong */
export function createDive(enter: () => Promise<boolean>): (isUnder: boolean) => void {
	let isArmed = true;

	return (isUnder: boolean): void => {
		if (!isUnder) {
			isArmed = true;
		} else if (isArmed && enter) {
			const go = enter;

			isArmed = false;
			enter = null;
			go().catch((error): boolean => {
				console.error('garden:', error);
				return false;
			}).then(isFine => {
				enter = isFine ? go : null;
			});
		}
	};
}

export default function createGarden(context: ThreeContext): ThreePart {
	if (!SnorkelConfig.garden.on || !isIslandShown() || isPhone() || !context.renderer.backend.isWebGPUBackend) {
		return {};
	}

	const controls = context.systemManager.getSystem(ControlsSystem);
	const dive = createDive(async () => (await import("~/app/three/gardenDoor")).default({
		pause: isPaused => gameHud.isPaused = isPaused,
		comeUp: () => controls.comeUp()
	}));

	return {
		update: (): void => dive(controls.isSwimming && context.camera.position.y < 0 && context.mapShare < 1)
	};
}
