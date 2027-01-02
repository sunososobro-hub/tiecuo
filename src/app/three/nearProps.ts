import * as THREE from 'three/webgpu';
import {groupByDistance} from "~/lib/scenery/near";

/** Somebody has to go so far before it is looked again what is near. Meters */
const Step = 0.5;

/**
 * Many things of one kind, all in one draw each: those near by with the finer of two models. Both groups hold an `InstancedMesh`
 * for each material with the same things in the same order. @returns what is called with the eye, in the coordinates of `places`
 */
export default function shareNear(fine: any, coarse: any, places: number[][], within: number): (x: number, y: number, z: number) => void {
	const matrices: any[] = places.map((_, i) => {
		const matrix = new THREE.Matrix4();

		coarse.children[0].getMatrixAt(i, matrix);
		return matrix;
	});
	const last = new THREE.Vector3(Infinity, 0, 0);
	const eye = new THREE.Vector3();
	const put = (group: any, which: number[]): void => {
		for (const mesh of group.children) {
			which.forEach((i, slot) => mesh.setMatrixAt(slot, matrices[i]));
			mesh.count = which.length;
			mesh.visible = which.length > 0;
			mesh.instanceMatrix.needsUpdate = true;
		}
	};

	return (x, y, z) => {
		if (eye.set(x, y, z).distanceTo(last) < Step) {
			return;
		}

		last.copy(eye);

		const {near, far} = groupByDistance(places, x, y, z, within);

		put(fine, near);
		put(coarse, far);
	};
}
