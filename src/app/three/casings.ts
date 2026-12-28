import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";

// The empty cases a burst throws out (#571). Seen for half a second, a thumbnail long: each is the library's pistol
// case (#581), all in one draw. They live in the space of the hands, where the gun is

const Most = 12;
const Seconds = 0.5;
const Gravity = 9.8;
const Model = 'styles/modern/realistic/weapons/pistol_casing.glb';

interface Case {
	at: [number, number, number];
	way: [number, number, number];
	turn: number;
	spin: number;
	age: number;
}

export interface Casings {
	mesh: any;
	/** One more, from here: metres, seen from the eyes */
	throwOne(at: [number, number, number]): void;
	update(seconds: number): void;
}

/** Stands in until the model has come: three corners in one spot, so nothing is seen. The same attributes, for the same shader */
function createBlank(): any {
	const geometry = new THREE.BufferGeometry();

	for (const name of ['position', 'normal', 'color']) {
		geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(9), 3));
	}

	return geometry;
}

async function loadCase(): Promise<any> {
	const {position, normal, color, indices} = parseGLB(await ModelLibrary.loadRemote(Model));
	const geometry = new THREE.BufferGeometry();

	geometry.setIndex(new THREE.BufferAttribute(indices, 1));
	geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
	geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));

	return geometry;
}

export default function createCasings(): Casings {
	const mesh = new THREE.InstancedMesh(
		createBlank(), new THREE.MeshStandardNodeMaterial({vertexColors: true, metalness: 0.6, roughness: 0.35}), Most
	);
	const place = new THREE.Matrix4();
	const cases: Case[] = [];

	mesh.frustumCulled = false;
	// there from the start and too small to see, so that the first shot does not wait for its shader
	const clear = (from: number): void => {
		for (let i = from; i < Most; i++) {
			mesh.setMatrixAt(i, place.makeScale(0, 0, 0));
		}

		mesh.instanceMatrix.needsUpdate = true;
	};

	clear(0);
	loadCase().then(geometry => {
		mesh.geometry.dispose();
		mesh.geometry = geometry;
	}).catch(e => console.error('No casing model', e));

	return {
		mesh,
		throwOne(at): void {
			cases.push({
				at: [...at], way: [1.1 + Math.random() * 0.7, 1 + Math.random() * 0.6, 0.1 + Math.random() * 0.4],
				turn: Math.random() * Math.PI, spin: 14 + Math.random() * 16, age: 0
			});
			cases.splice(0, cases.length - Most);
		},
		update(seconds): void {
			if (cases.length === 0) {
				return;
			}

			for (const one of cases) {
				one.age += seconds;
				one.way[1] -= Gravity * seconds;
				one.turn += one.spin * seconds;
				one.at.forEach((_, i) => {
					one.at[i] += one.way[i] * seconds;
				});
			}

			while (cases.length && cases[0].age > Seconds) {
				cases.shift();
			}

			cases.forEach((one, i) => mesh.setMatrixAt(i, place.makeRotationZ(one.turn).setPosition(...one.at)));
			clear(cases.length);
		}
	};
}
