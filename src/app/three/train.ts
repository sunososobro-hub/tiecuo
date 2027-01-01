import Menu from "~/app/menu/menuState";
import {isIslandShown} from "~/lib/scenery/island";
import {wantsDriving, wantsTrain} from "~/lib/scenery/train";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

// The scenery train (#1163): only its door. The line, its shapes and partmoor's `rail` are asked for once somebody is
// in the scenery mode with `?train` (or `train.on`): without that nothing more is downloaded or done

export default function createTrain(context: ThreeContext): ThreePart {
	if (!wantsTrain(location.search)) {
		return {};
	}

	let line: ThreePart = null;
	let isAsked = false;

	return {
		update(deltaTime: number): void {
			if (!isAsked && !Menu.open && Menu.mode === 'relax' && !isIslandShown()) {
				isAsked = true;
				Promise.all([
					import("~/app/three/train/line"), import("~/app/world/train/TrainLine"), import("~/app/world/train/passenger"),
					import("~/app/systems/RideSystem")
				]).then(async ([{default: createLine}, {default: TrainLine}, {default: carryPassenger}, {default: RideSystem}]) => {
					line = await createLine(context);

					// one sits in it and it goes by itself, unless the keys are asked for (#1283)
					if (!wantsDriving(location.search)) {
						const rides = context.systemManager.getSystem(RideSystem);

						rides.train = carryPassenger(rides.train, TrainLine.newest, () => matchMedia('(pointer: coarse)').matches);
					}
				}).catch(error => console.error('train:', error));
			}

			line?.update(deltaTime);
		}
	};
}
