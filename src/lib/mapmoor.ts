import type {Loaded, MapmoorName} from "../../mapmoor/loader.js";

// The shared map code (docs/mapmoor-release.md). The page and every worker get the same release before the first tile;
// app/world/worker/mapmoorLoad.ts and WorkerInstance.ts put it here.

/** Every function of it the game calls. A release that lacks one is not used */
export const MapmoorNeeds = ['classifyGround', 'parseGroundChoices', 'getPathParams', 'getPathParamsFromTags'] as const satisfies readonly MapmoorName[];

export type MapmoorApi = Loaded<typeof MapmoorNeeds[number]>['api'];

let api: MapmoorApi = null;

export function setMapmoor(release: MapmoorApi): void {
	api = release;
}

export default function getMapmoor(): MapmoorApi {
	if (!api) {
		throw new Error('Mapmoor is not loaded yet');
	}

	return api;
}
