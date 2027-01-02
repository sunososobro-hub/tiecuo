import * as THREE from 'three/webgpu';
import parseGLB from "~/app/objects/models/parseGLB";
import {buildModel, fetchReserved} from "~/app/three/sceneryModels";

// What flies from the hand, and what is hung up or lies about, on the island (#1194): a coin, an egg, paper, a tag, a heap of leaves.
// Each a node of one of the files

const Files = ['play_things.glb', 'night_things.glb'];
/** So many of a kind at once */
const Most = 48;
const FlySeconds = 0.9;
const LieSeconds = 4;
const Between = 0.16;

interface Flight {
	kind: string;
	from: number[];
	to: number[];
	/** Seconds since it left the hand, less than 0 before */
	time: number;
	height: number;
}

export interface Things {
	/** From the hand to a place, one after another. The island's own meters */
	fly(kind: string, from: number[], to: number[], count?: number): void;
	/** What hangs or lies there until it is set anew: x, y, z, turn and size each */
	put(kind: string, places: number[][]): void;
	update(deltaTime: number): void;
}

export default async function createThings(parent: any): Promise<Things> {
	const kinds: Map<string, any> = new Map();
	const placed: Map<string, number[][]> = new Map();
	const object = new THREE.Object3D();
	let flights: Flight[] = [];
	let hasFlown = false;

	for (const file of Files) {
		const glb = parseGLB(await fetchReserved('town', file));
		const model = await buildModel(glb);

		glb.parts.forEach(({node}, i) => {
			const {geometry, material} = model.children[i];
			const mesh = new THREE.InstancedMesh(geometry, material, Most);

			mesh.frustumCulled = false;
			mesh.count = 0;
			mesh.visible = false;
			mesh.receiveShadow = true;
			mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
			kinds.set(node, mesh);
			parent.add(mesh);
		});
	}

	const draw = (): void => {
		for (const [kind, mesh] of kinds) {
			let count = 0;
			const add = ([x, y, z]: number[], turn: number, tumble: number, size: number): void => {
				if (count === Most) {
					return;
				}

				object.position.set(x, y, z);
				object.rotation.set(tumble, turn, 0);
				object.scale.setScalar(size);
				object.updateMatrix();
				mesh.setMatrixAt(count++, object.matrix);
			};

			(placed.get(kind) ?? []).forEach(at => add(at, at[3] ?? 0, 0, at[4] ?? 1));
			flights.filter(flight => flight.kind === kind && flight.time > 0).forEach(({from, to, time, height}) => {
				const share = Math.min(1, time / FlySeconds);

				add([0, 1, 2].map(k => from[k] + (to[k] - from[k]) * share + (k === 1 ? Math.sin(share * Math.PI) * height : 0)),
					time * 3 * Math.min(1, 2 - share), (1 - share) * 14, 1);
			});
			mesh.count = count;
			mesh.visible = count > 0;
			mesh.instanceMatrix.needsUpdate = true;
		}
	};

	return {
		fly(kind, from, to, count = 1): void {
			for (let i = 0; i < count; i++) {
				const aside = count > 1 ? 0.14 : 0;

				flights.push({
					kind, from, to: [to[0] + (Math.random() - 0.5) * aside * 2, to[1] + i * 0.012, to[2] + (Math.random() - 0.5) * aside * 2],
					time: -i * Between, height: Math.hypot(to[0] - from[0], to[2] - from[2]) * 0.2 + 0.35
				});
			}
		},
		put(kind, places): void {
			placed.set(kind, places);
			draw();
		},
		update(deltaTime): void {
			if (!flights.length && !hasFlown) {
				return;
			}

			flights.forEach(flight => flight.time += deltaTime);
			flights = flights.filter(({time}) => time < FlySeconds + LieSeconds);
			hasFlown = flights.length > 0;
			draw();
		}
	};
}
