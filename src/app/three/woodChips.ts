import * as THREE from 'three/webgpu';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import {WoodBurst, woodBursts} from "../../lib/game/woodBursts";

// The splinters of a door bashed in (#858): the library's driftwood, very small, thrown in and left lying, as in
// `glass.ts`. The last door's only.
// 自己寫 particles：partmoor 的 `particles` 用 ShaderMaterial，WebGPU 畫不出來

const Most = 24;
const Gravity = 9.8;
/** 估：how long one splinter is beside the branch of the model, some 3 metres */
const Size = [0.05, 0.14];
const Model = 'styles/modern/realistic/nature/driftwood_far.glb';

interface Piece {
	at: [number, number, number];
	way: [number, number, number];
	turn: number;
	spin: number;
	size: number;
}

export default function createWoodChips({world}: ThreeContext): ThreePart {
	const matrix = new THREE.Matrix4();
	const turn = new THREE.Quaternion();
	const axis = new THREE.Vector3(1, 0.3, 0.6).normalize();
	// built at the first door bashed in: before that nobody pays for its shader (perfgate)
	let mesh: any = null;
	let pieces: Piece[] = [];
	let floor = 0;

	const build = (): void => {
		const material = new THREE.MeshStandardNodeMaterial({color: 0xa9773f, roughness: 0.85, metalness: 0});
		// three corners in one spot until the model has come: nothing is seen, and the shader is the same
		const blank = new THREE.BufferGeometry();

		for (const name of ['position', 'normal']) {
			blank.setAttribute(name, new THREE.BufferAttribute(new Float32Array(9), 3));
		}

		mesh = new THREE.InstancedMesh(blank, material, Most);
		mesh.frustumCulled = false;
		mesh.count = 0;
		world.add(mesh);

		ModelLibrary.loadRemote(Model).then(data => {
			const {position, normal, indices} = parseGLB(data);
			const geometry = new THREE.BufferGeometry();

			geometry.setIndex(new THREE.BufferAttribute(indices, 1));
			geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
			geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
			mesh.geometry.dispose();
			mesh.geometry = geometry;
		}).catch(e => console.error('No wood chips', e));
	};

	const throwOut = ({x, y, z, floor: down, dx, dz, scale}: WoodBurst): void => {
		if (!mesh) {
			build();
		}

		// the mesh stands at the door: the numbers of the map are too big for those of an instance
		mesh.position.set(x, y, z);
		floor = down - y;
		pieces = Array.from({length: Most}, (): Piece => {
			const [aside, speed] = [(Math.random() - 0.5) * 2, 1 + Math.random() * 3];

			return {
				at: [-dz * aside * 0.45 * scale, (Math.random() - 0.5) * 1.4 * scale, dx * aside * 0.45 * scale],
				way: [(dx * speed - dz * aside) * scale, Math.random() * 2.2 * scale, (dz * speed + dx * aside) * scale],
				turn: Math.random() * 6, spin: 6 + Math.random() * 14, size: (Size[0] + Math.random() * (Size[1] - Size[0])) * scale
			};
		});
	};

	return {
		update(frame: number): void {
			// after a slow frame the pieces must not be across the street
			const seconds = Math.min(frame, 0.05);

			while (woodBursts.length) {
				throwOut(woodBursts.shift());
			}

			if (pieces.length === 0) {
				return;
			}

			pieces.forEach((piece, i) => {
				const {at, way, size} = piece;

				if (at[1] > floor) {
					way[1] -= Gravity * seconds;
					at.forEach((_, k) => {
						at[k] += way[k] * seconds;
					});
					piece.turn += piece.spin * seconds;

					if (at[1] <= floor) {
						at[1] = floor;
						piece.turn = i;
					}
				}

				// lying flat, each its own way
				turn.setFromAxisAngle(at[1] > floor ? axis : new THREE.Vector3(0, 1, 0), piece.turn);
				matrix.compose(new THREE.Vector3(...at), turn, new THREE.Vector3(size, size, size));
				mesh.setMatrixAt(i, matrix);
			});
			mesh.count = pieces.length;
			mesh.instanceMatrix.needsUpdate = true;
		}
	};
}
