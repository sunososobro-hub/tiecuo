import Menu from "~/app/menu/menuState";
import {isIslandShown} from "~/lib/scenery/island";
import {wantsTrain} from "~/lib/scenery/train";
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
				import("~/app/three/train/line").then(({default: createLine}) => createLine(context)).then(made => {
					line = made;
				}).catch(error => console.error('train:', error));
			}

			line?.update(deltaTime);
		}
	};
}
