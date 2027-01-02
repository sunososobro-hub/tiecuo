import SceneSystem from "~/app/systems/SceneSystem";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {getRoadBridgeRules} from "~/app/world/bridgeRules";
import {hasLineLandmarks, isNearLineLandmark, loadLineLandmarks} from "~/lib/scenery/landmarks";

// The landmarks beside the line of the scenery train (#1356), train or not: only their door. Their index, what draws them and their
// shapes are asked for once the camera comes near one: elsewhere nothing more is downloaded or done

export default function createLineLandmarks(context: ThreeContext): ThreePart {
	// their decks come with the bridges of the map, and take the place of some
	if (!getRoadBridgeRules(location.search) || !hasLineLandmarks(location.search)) {
		return {};
	}

	let part: ThreePart = null;
	let isAsked = false;

	return {
		update(deltaTime: number): void {
			if (!isAsked) {
				const camera = context.systemManager.getSystem(SceneSystem).objects.camera.position;

				isAsked = isNearLineLandmark(camera.x, camera.z);

				if (isAsked) {
					Promise.all([
						import("~/app/three/train/landmarks"), loadLineLandmarks(new URL('./landmarks/index.json', location.href).href)
					]).then(([{default: create}]) => {
						part = create(context);
					}).catch(error => {
						console.error('landmarks:', error);
						setTimeout(() => {
							isAsked = false;
						}, 30000);
					});
				}
			}

			part?.update(deltaTime);
		}
	};
}
