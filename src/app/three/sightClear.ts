import * as THREE from 'three/webgpu';
import {
	cameraPosition, float, interleavedGradientNoise, mix, positionWorld, renderGroup, screenCoordinate, smoothstep, uniform
} from 'three/tsl';

/**
 * Leaves between the person and the camera behind them are left out (#991). Too many plants are drawn in one go to fade each
 * by itself, as partmoor's `sight` would have it: the shader takes away what is near the line from the camera to the chest.
 * The woods and the banks are partmoor's `forest`, which has its own way: `getLeafClear` is for its `uniforms.clear`
 */

/** Above the feet, meters */
const Chest = 1.1;
/** So much is free around that line at the camera and at the person: all of them but the feet */
const [NearRoom, FarRoom] = [0.6, 1];
/** Of that room, where the leaves begin to thin out */
const Whole = 0.7;
/** No leaf right on the eyes */
const NearestLeaf = 0.5;
/** Farther behind the person than this the camera is not on foot any more */
const MostClear = 6;

/** The chest, from the pivot; `w` is 1 while there is a camera behind somebody */
const person = uniform(new THREE.Vector4()).setGroup(renderGroup);

/** How near the camera no leaf of partmoor's `forest` is drawn: up to just short of the person */
export const getLeafClear = (cameraDistance: number | undefined): number => (
	Math.max(NearestLeaf, Math.min(MostClear, (cameraDistance ?? 0) * 0.9))
);

/** Whether this bit of a leaf is drawn. Not for shadows: `cameraPosition` is the sun's there, and the shadow stays whole */
export function isLeafSeen(): any {
	const line = person.xyz.sub(cameraPosition);
	const to = positionWorld.sub(cameraPosition);
	const along = to.dot(line).div(line.dot(line).max(0.01)).toVar();
	const share = along.clamp(0, 1).toVar();
	const room = mix(float(NearRoom), float(FarRoom), share);
	// what stands on the far side of the person hides nothing
	const seen = smoothstep(room.mul(Whole), room, to.sub(line.mul(share)).length()).max(smoothstep(1, 1.08, along));

	return person.w.lessThan(0.5).or(interleavedGradientNoise(screenCoordinate.xy.floor()).lessThan(seen));
}

/** Before every frame: where the person is, in the coordinates of the map, or null through their own eyes */
export function setLeafSight(
	body: {x: number; y: number; z: number; cameraDistance: number} | null, pivot: {x: number; y: number}
): void {
	if (body && body.cameraDistance < MostClear) {
		person.value.set(body.x - pivot.x, body.y + Chest, body.z - pivot.y, 1);
	} else {
		person.value.w = 0;
	}
}
