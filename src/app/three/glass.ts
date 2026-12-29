import * as THREE from 'three/webgpu';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import {GlassBurst, glassBursts} from "../../lib/game/glassBursts";

// The pieces of a broken window (#770): the library's broken glass, small, thrown in and left lying. The last window's only.
// 自己寫 particles：partmoor 的 `particles` 用 ShaderMaterial，WebGPU 畫不出來

const Most = 28;
const Gravity = 9.8;
/** 估：how big one piece is beside the heap of the model */
const Size = [0.45, 0.8];
const Model = 'styles/modern/realistic/street/litter_glass.glb';

interface Piece {
	at: [number, number, number];
	way: [number, number, number];
	turn: number;
	spin: number;
	size: number;
}

export default function createGlass({world}: ThreeContext): ThreePart {
	const material = new THREE.MeshStandardNodeMaterial({vertexColors: true, metalness: 0.3, roughness: 0.15, emissive: 0x4a6a72});
	const matrix = new THREE.Matrix4();
	const turn = new THREE.Quaternion();
	const axis = new THREE.Vector3(1, 0.3, 0.6).normalize();
	// three corners in one spot until the model has come: nothing is seen, and the shader is the same
	const blank = new THREE.BufferGeometry();

	for (const name of ['position', 'normal', 'color']) {
		blank.setAttribute(name, new THREE.BufferAttribute(new Float32Array(9), 3));
	}

	const mesh = new THREE.InstancedMesh(blank, material, Most);
	mesh.frustumCulled = false;
	mesh.count = 0;
	world.add(mesh);
	let pieces: Piece[] = [];
	let floor = 0;

	ModelLibrary.loadRemote(Model).then(data => {
		const {position, normal, color, indices} = parseGLB(data);
		const geometry = new THREE.BufferGeometry();

		geometry.setIndex(new THREE.BufferAttribute(indices, 1));
		geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
		geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
		geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
		mesh.geometry.dispose();
		mesh.geometry = geometry;
	}).catch(e => console.error('No broken glass', e));

	const throwOut = ({x, y, z, floor: down, dx, dz, scale}: GlassBurst): void => {
		// the mesh stands at the window: the numbers of the map are too big for those of an instance
		mesh.position.set(x, y, z);
		floor = down - y;
		pieces = Array.from({length: Most}, (): Piece => {
			const [aside, speed] = [(Math.random() - 0.5) * 2, 0.5 + Math.random() * 2];

			return {
				at: [-dz * aside * 0.4 * scale, (Math.random() - 0.4) * 0.8 * scale, dx * aside * 0.4 * scale],
				way: [(dx * speed - dz * aside * 0.6) * scale, Math.random() * 1.6 * scale, (dz * speed + dx * aside * 0.6) * scale],
				turn: Math.random() * 6, spin: 8 + Math.random() * 14, size: (Size[0] + Math.random() * (Size[1] - Size[0])) * scale
			};
		});
	};

	return {
		update(frame: number): void {
			// after a slow frame the pieces must not be across the street
			const seconds = Math.min(frame, 0.05);

			while (glassBursts.length) {
				throwOut(glassBursts.shift());
			}

			if (pieces.length === 0) {
				return;
			}

			pieces.forEach((piece, i) => {
				const {at, way, size} = piece;

				if (at[1] > floor) {
					way[1] -= Gravity * (size / 0.2) * seconds;
					at.forEach((_, k) => {
						at[k] += way[k] * seconds;
					});
					piece.turn += piece.spin * seconds;

					if (at[1] <= floor) {
						at[1] = floor;
						piece.turn = 0;
					}
				}

				turn.setFromAxisAngle(axis, piece.turn);
				matrix.compose(new THREE.Vector3(...at), turn, new THREE.Vector3(size, size, size));
				mesh.setMatrixAt(i, matrix);
			});
			mesh.count = pieces.length;
			mesh.instanceMatrix.needsUpdate = true;
		}
	};
}
