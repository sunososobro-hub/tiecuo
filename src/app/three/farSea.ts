import {float, smoothstep, step} from 'three/tsl';
import {isIslandShown} from "~/lib/scenery/island";
import {getOpenSea, Water} from "~/app/three/waterSurface";
import type {SkyUniforms} from "~/app/three/parts";

// The sea beyond the tiles that are loaded (#1031): water is drawn by those, and farther away there is only the ground,
// which lies at 0 under the sea. The other games never see that far for the mist; in the clear air of the island it was
// brown earth up to the horizon

/** Meters from the camera: closer than this the shore is that of the tiles */
const From = 120;
const Full = 260;
/** Mercator meters. The coarse squares slope from the sea up to the land */
const Highest = 0.5;

/** Null without the island: the shader of the other games stays as it was, letter for letter */
export function getFarSea(
	picture: any, at: any, height: any, distance: any, time: any, strength: any, getSky: () => SkyUniforms
): Water & {amount: any} | null {
	if (!isIslandShown()) {
		return null;
	}

	return {
		amount: smoothstep(From, Full, distance).mul(step(height, float(Highest))).toVar(),
		...getOpenSea(picture, at, time, strength, getSky())
	};
}
