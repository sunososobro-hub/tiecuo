import * as THREE from 'three/webgpu';

// The empty cases a burst throws out (#571). Seen for half a second, a thumbnail long: each is one flat brass sliver
// turned to the eyes, all in one draw. They live in the space of the hands, where the gun is

const Most = 12;
const Seconds = 0.5;
const Gravity = 9.8;
/** Length and thickness, metres */
const Size: [number, number] = [0.018, 0.006];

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

export default function createCasings(): Casings {
	const mesh = new THREE.InstancedMesh(
		new THREE.PlaneGeometry(...Size), new THREE.MeshStandardNodeMaterial({color: 0xc79a45, roughness: 0.35, side: THREE.DoubleSide}), Most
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
