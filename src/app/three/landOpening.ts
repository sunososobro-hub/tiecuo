import * as THREE from 'three/webgpu';
import {float, texture, uniform, vec2} from 'three/tsl';
import {OpeningReach, OpeningSize} from "~/app/three/openingPicture";

// Where the land is not drawn, because a ditch lies below it (#1156): a picture of the square around the camera. The squares of the land
// are wider than a ditch, so it cannot have the shape of one. What draws it is openingPicture.ts

/** Half a pixel beyond the edge, still under the rim of the ditch */
const Edge = 0.88;
/** At the outside of the rim */
const RimEdge = 0.6;

export interface LandOpening {
	picture: any;
	/** South-west corner of the picture, from the pivot */
	corner: any;
	/** 0: the land is whole, and ditches are the flat strips they are in the distance */
	isOn: any;
}

export function createLandOpening(): LandOpening {
	const picture = new THREE.DataTexture(new Uint8Array(OpeningSize * OpeningSize), OpeningSize, OpeningSize, THREE.RedFormat);

	picture.minFilter = picture.magFilter = THREE.LinearFilter;
	picture.unpackAlignment = 1;
	picture.needsUpdate = true;

	return {picture, corner: uniform(new THREE.Vector2()), isOn: uniform(0)};
}

/** Place in the picture, 0 to 1 */
const toPicture = ({corner}: LandOpening, place: any): any => place.sub(corner).div(OpeningReach * 2);

/** Whether the land has a hole at this place (x, z from the pivot). `withRim`: or the rim of a ditch lies there */
export function isLandOpen(opening: LandOpening, place: any, withRim: boolean = false): any {
	const at = toPicture(opening, place).toVar();
	const away = at.sub(0.5).abs();

	return opening.isOn.greaterThan(0.5).and(away.x.max(away.y).lessThan(0.5))
		.and(texture(opening.picture, vec2(at.y, at.x)).level(float(0)).x.greaterThan(withRim ? RimEdge : Edge));
}
