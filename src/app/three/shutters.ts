import * as THREE from 'three/webgpu';
import {attribute, cameraViewMatrix, cos, float, min, mix, sin, varying, vec3, vec4} from 'three/tsl';
import DoorSystem, {CurtainRow} from "~/app/systems/DoorSystem";
import {ShutterModel} from "~/app/objects/models/shutterModel";
import {ShutterBox, ShutterRise, TornLean, TornSlope} from "~/app/world/interiors/shutters";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

// The curtains of the roll-up shutters (#223): one draw call for all of them.
// How far up each is comes with its place, so what moves is one number

/** More than ever stand where houses are drawn with their doors */
const Most = 512;

function createMaterial(): any {
	const material = new THREE.MeshStandardNodeMaterial({roughness: 0.8});
	/** x, y, z and scale */
	const place = attribute('place', 'vec4');
	/** Turn around the vertical, and how far up */
	const pose = attribute('pose', 'vec2');
	/** 1 where the color is that of the shutter of the house */
	const tint = attribute('tint', 'float');
	/** 1 for one beaten out of its rails */
	const torn = attribute('torn', 'float');
	const corner = attribute('position', 'vec3');
	const [c, s] = [cos(pose.x), sin(pose.x)];
	const turn = (v: any): any => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, c.mul(v.z).sub(s.mul(v.x)));
	// `liftCorner`: what is over the box has rolled up into a line in it
	const height = min(float(ShutterBox), corner.y.add(pose.y.mul(ShutterRise)).add(corner.x.mul(TornSlope).mul(torn)));
	// a torn one leans into the house, the more the lower
	const lifted = vec3(corner.x, height, corner.z.sub(float(ShutterBox).sub(height).mul(TornLean).mul(torn)));

	material.positionNode = turn(lifted).mul(place.w).add(place.xyz);
	material.normalNode = cameraViewMatrix.mul(vec4(varying(turn(attribute('normal', 'vec3'))), 0)).xyz.normalize();
	material.colorNode = vec4(varying(attribute('color', 'vec3').mul(mix(vec3(1), attribute('shade', 'vec3'), tint))), 1);

	return material;
}

function createMesh({position, normal, color, tint, indices}: ShutterModel, material: any): any {
	const geometry = new THREE.InstancedBufferGeometry();
	const rows = new THREE.InstancedInterleavedBuffer(new Float32Array(Most * CurtainRow), CurtainRow, 1);

	rows.setUsage(THREE.DynamicDrawUsage);
	geometry.setIndex(new THREE.BufferAttribute(indices, 1));
	geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
	geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
	geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 1));

	for (const [name, size, offset] of [['place', 4, 0], ['pose', 2, 4], ['shade', 3, 6], ['torn', 1, 9]] as [string, number, number][]) {
		geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(rows, size, offset));
	}

	geometry.instanceCount = 1;
	geometry.userData = {rows};

	const mesh = new THREE.Mesh(geometry, material);

	mesh.frustumCulled = false;
	// The shadow of the house is that of its simple model, which has a shutter (`updateStand`)
	mesh.receiveShadow = true;

	return mesh;
}

export default function createShutters(context: ThreeContext): ThreePart {
	const doors = context.systemManager.getSystem(DoorSystem);
	const holder = new THREE.Group();
	const material = createMaterial();
	let mesh: any = null;

	context.world.add(holder);

	return {
		update(): void {
			const {origin, model, rows} = doors.curtains;

			holder.position.set(origin.x, 0, origin.z);

			if (model && !mesh) {
				const made = mesh = createMesh(model, material);

				context.warmup.prepare(made).then(() => holder.add(made));
			}

			if (!mesh?.geometry.userData.rows || !mesh.parent) {
				return;
			}

			const geometry = mesh.geometry;
			const buffer = geometry.userData.rows;
			const length = Math.min(rows.length, buffer.array.length);

			geometry.instanceCount = length / CurtainRow;
			mesh.visible = length > 0;

			// Nearly always nothing has moved
			if (rows.some((value, k) => k < length && Math.fround(value) !== buffer.array[k])) {
				buffer.array.set(rows.slice(0, length));
				buffer.clearUpdateRanges();
				buffer.addUpdateRange(0, length);
				buffer.needsUpdate = true;
			}
		}
	};
}
