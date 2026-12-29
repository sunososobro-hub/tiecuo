import * as THREE from 'three/webgpu';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import {tongueLine} from "../../lib/game/tongueLine";

// The tongue of the dead (#788): the library's length of it, stretched from the mouth to its end (in two lengths when it
// bends through a window), and the sticky end. Which points: `tongueLine`

const Shaft = 'styles/modern/realistic/weapons/zombie_tongue.glb';
const Tip = 'styles/modern/realistic/weapons/zombie_tongue_tip.glb';
/** 估：半徑，公尺 */
const Thick = 0.038;
const Most = 2;

/** Three corners in one spot until the model has come: nothing is seen, and the shader is the same */
function createBlank(): any {
	const geometry = new THREE.BufferGeometry();

	for (const name of ['position', 'normal', 'color']) {
		geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(9), 3));
	}

	return geometry;
}

function load(path: string, mesh: any): void {
	ModelLibrary.loadRemote(path).then(data => {
		const {position, normal, color, indices} = parseGLB(data);
		const geometry = new THREE.BufferGeometry();

		geometry.setIndex(new THREE.BufferAttribute(indices, 1));
		geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
		geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
		geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
		mesh.geometry.dispose();
		mesh.geometry = geometry;
	}).catch(e => console.error('No tongue', e));
}

export default function createTongue({world}: ThreeContext): ThreePart {
	const material = new THREE.MeshStandardNodeMaterial({vertexColors: true, roughness: 0.3, emissive: 0x1a0204});
	const shaft = new THREE.InstancedMesh(createBlank(), material, Most);
	const tip = new THREE.InstancedMesh(createBlank(), material, 1);
	const holder = new THREE.Group();
	const matrix = new THREE.Matrix4();
	const turn = new THREE.Quaternion();
	const forward = new THREE.Vector3(0, 0, 1);
	const way = new THREE.Vector3();
	const at = new THREE.Vector3();
	const size = new THREE.Vector3();

	for (const mesh of [shaft, tip]) {
		mesh.frustumCulled = false;
		mesh.count = 0;
		holder.add(mesh);
	}

	world.add(holder);
	load(Shaft, shaft);
	load(Tip, tip);

	return {
		update(): void {
			const {points, scale, thick: share} = tongueLine;
			const [mouth] = points;
			shaft.count = Math.min(Most, Math.max(0, points.length - 1));
			tip.count = shaft.count > 0 ? 1 : 0;

			if (!mouth || shaft.count === 0) {
				return;
			}

			// the holder stands at the mouth: the numbers of the map are too big for those of an instance
			holder.position.set(mouth.x, mouth.y, mouth.z);

			for (let i = 0; i < shaft.count; i++) {
				const [a, b] = [points[i], points[i + 1]];
				way.set(b.x - a.x, b.y - a.y, b.z - a.z);
				const long = way.length();
				turn.setFromUnitVectors(forward, way.normalize());
				const thick = Thick * share * scale;
				shaft.setMatrixAt(i, matrix.compose(at.set(a.x - mouth.x, a.y - mouth.y, a.z - mouth.z), turn, size.set(thick, thick, long)));
			}

			const end = points[points.length - 1];
			tip.setMatrixAt(0, matrix.compose(at.set(end.x - mouth.x, end.y - mouth.y, end.z - mouth.z), turn, size.setScalar(share < 1 ? scale * 0.8 : scale)));
			shaft.instanceMatrix.needsUpdate = tip.instanceMatrix.needsUpdate = true;
		}
	};
}
