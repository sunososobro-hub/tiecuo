import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {property} from 'three/tsl';
import {isPhone} from "~/app/three/engineChoice";
import type {GroundPlace} from "~/app/three/groundNodes";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {updateRock} from "~/app/three/rock";
import type SnowCover from "~/app/three/SnowCover";
import UISystem from "~/app/systems/UISystem";
import {getMonth} from "~/lib/game/highGround";

// Snow on the mountains (#694, #1292). How much lies where: SnowCover.ts. What it looks like: partmoor's `snowNodes`

/** The colors are in sRGB, as all the ground is mixed */
const Look = {
	fresh: [0.89, 0.905, 0.925], packed: [0.74, 0.79, 0.87], windFrom: 270, north: [1, 0],
	// Where little lies it lies in patches, large enough to be seen from the next mountain
	ragged: 1, raggedSize: 24
};
const getLook = (): object => ({...Look, quality: isPhone() ? 'low' : 'high'});

export interface SnowSurface {
	amount: any;
	/** sRGB */
	color: any;
	roughness: any;
	normal: any;
}

/** For one material: what lies on it, inside `Fn`, and how that takes the light. Call it before the first picture */
export function layOnSnow(material: any, cover: SnowCover): (place: any, height: any, normal: any, ground: GroundPlace) => SnowSurface {
	const amount = property('float');
	const pixel = property('float');
	const at = property('vec2');
	const look = getLook();

	Partmoor.addSnowLight(THREE, TSL, material, {
		...look, amount, pixel, at,
		// Nothing is worked out for the ground without snow
		sparkle: amount.greaterThan(0.01).select(1, 0)
	});

	return (place, height, normal, ground) => {
		const snow = Partmoor.snowNodes(TSL, look).surface({at: ground.at, amount: cover.getAmountNode(place, height), pixel: ground.pixel, normal});

		amount.assign(snow.amount);
		pixel.assign(ground.pixel);
		at.assign(ground.at);

		return snow;
	};
}

/** Keeps the snow and the rock where they belong while the camera moves, and looks at the calendar */
export default function createSnow({snow, heights, pivot, camera, systemManager}: ThreeContext): ThreePart {
	return {
		update(): void {
			updateRock(pivot);

			const month = getMonth(systemManager.getSystem(UISystem).mapTime, location.search);

			if (snow.update({x: pivot.x + camera.position.x, z: pivot.y + camera.position.z}, pivot, month, performance.now())) {
				// What grew there looks again
				heights.cutVersion++;
			}
		}
	};
}
