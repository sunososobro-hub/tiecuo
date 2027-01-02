// The indicators of the cars of 「國道」 (#1566): a blinking amber spot wherever StreetSystem.blinkers says

import * as THREE from 'three/webgpu';
import StreetSystem from "~/app/systems/StreetSystem";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/** Metres across, and blinks a second */
const Size = 0.3;
const Rate = 2.5;

export default function createBlinkers(context: ThreeContext): ThreePart {
	const material = new THREE.MeshBasicNodeMaterial({color: 0xffa000, fog: false, toneMapped: false});
	// flat, turned to the camera: a spot of light, no shape
	const square = new THREE.PlaneGeometry(Size, Size * 0.6);
	const spots: any[] = [];

	return {
		update(): void {
			const {blinkers} = context.systemManager.getSystem(StreetSystem);
			const isOn = performance.now() / 1000 * Rate % 1 < 0.5;

			while (spots.length < blinkers.length) {
				const spot = new THREE.Mesh(square, material);

				// moved every frame, and small
				spot.frustumCulled = false;
				context.world.add(spot);
				spots.push(spot);
			}

			spots.forEach((spot, i) => {
				spot.visible = isOn && i < blinkers.length;

				if (spot.visible) {
					spot.position.set(blinkers[i].x, blinkers[i].y, blinkers[i].z);
					spot.quaternion.copy(context.camera.quaternion);
					spot.updateMatrix();
					spot.updateMatrixWorld();
				}
			});
		}
	};
}
