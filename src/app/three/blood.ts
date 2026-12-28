import * as THREE from 'three/webgpu';
import {uv} from 'three/tsl';
import PeopleSystem from "~/app/systems/PeopleSystem";
import {ThreeContext, ThreePart} from "~/app/three/parts";

// The spray of a blow (#532): round drops drawn by a shader, thrown the way the force went, falling. No physics beyond that

const PerBlow = 18;
const Most = PerBlow * 6;
const Seconds = 0.7;
const Gravity = 9.8;
/** 估：血滴直徑，公尺 */
const Size = 0.09;

interface Drop {
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	size: number;
	age: number;
	scale: number;
}

export default function createBlood(context: ThreeContext): ThreePart {
	const material = new THREE.MeshBasicNodeMaterial({color: 0x4a0604, transparent: true, depthWrite: false});

	material.opacityNode = uv().sub(0.5).length().mul(2).oneMinus().mul(3).clamp(0, 1);

	const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, Most);
	const holder = new THREE.Group();
	const place = new THREE.Matrix4();
	const at = new THREE.Vector3();
	const size = new THREE.Vector3();
	let drops: Drop[] = [];
	let last = performance.now();

	mesh.frustumCulled = false;
	mesh.count = 0;
	context.warmup.prepare(mesh).then(() => holder.add(mesh));
	context.world.add(holder);

	return {
		update: (): void => {
			const now = performance.now();
			const step = Math.min(0.05, (now - last) / 1000);
			last = now;

			for (const {x, y, z, dx, dz, scale} of context.systemManager.getSystem(PeopleSystem).bleeding.splice(0)) {
				for (let i = 0; i < PerBlow; i++) {
					const speed = 1 + Math.random() * 3;

					drops.push({
						x, y, z, scale,
						vx: (dx * speed + (Math.random() - 0.5) * 1.6) * scale,
						vy: Math.random() * 2.2 - 0.4,
						vz: (dz * speed + (Math.random() - 0.5) * 1.6) * scale,
						size: Size * (0.4 + Math.random()), age: 0
					});
				}
			}

			drops = drops.filter(drop => drop.age < Seconds).slice(-Most);
			mesh.count = drops.length;

			if (drops.length === 0) {
				return;
			}

			const [first] = drops;

			holder.position.set(Math.round(first.x), 0, Math.round(first.z));

			drops.forEach((drop, i) => {
				drop.age += step;
				drop.vy -= Gravity * step;
				drop.x += drop.vx * step;
				drop.y += drop.vy * step;
				drop.z += drop.vz * step;
				at.set(drop.x - holder.position.x, drop.y, drop.z - holder.position.z);
				// flat towards the eye
				place.compose(at, context.camera.quaternion, size.setScalar(drop.size * drop.scale));
				mesh.setMatrixAt(i, place);
			});
			mesh.instanceMatrix.needsUpdate = true;
		}
	};
}
