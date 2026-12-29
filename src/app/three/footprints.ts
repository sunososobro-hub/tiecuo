import * as THREE from 'three/webgpu';
import {uv, vec2} from 'three/tsl';
import PeopleSystem from "~/app/systems/PeopleSystem";
import {ThreeContext, ThreePart} from "~/app/three/parts";
import {Eye} from "../../lib/game/hunterEye";

// What the hunter's eye sees (#811): glowing steps on the ground, and a wisp over each of the living that is smelled. Both
// shine through walls; drawn by shaders, two draw calls, and only while the eye is open

/** 估，公尺 */
const PrintWide = 0.22, PrintLong = 0.44, Aside = 0.14, WispWide = 0.7, WispHigh = 2.6;

export default function createFootprints(context: ThreeContext): ThreePart {
	const glow = (geometry: any, opacity: any, most: number): any => {
		const material = new THREE.MeshBasicNodeMaterial({
			color: 0xffffff, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false
		});
		material.opacityNode = opacity;

		const mesh = new THREE.InstancedMesh(geometry, material, most);
		mesh.frustumCulled = false;
		mesh.renderOrder = 10;
		// made before the shader is built, or it has no colours
		mesh.setColorAt(0, new THREE.Color());
		mesh.count = 0;

		return mesh;
	};

	// a sole and a heel: two ovals, the toe towards +v
	const oval = (x: number, y: number, rx: number, ry: number): any => uv().sub(vec2(x, y)).div(vec2(rx, ry)).length().oneMinus().mul(4).clamp(0, 1);
	const prints = glow(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI),
		oval(0.5, 0.66, 0.5, 0.34).max(oval(0.5, 0.17, 0.36, 0.17)), Eye.most);
	const wisps = glow(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
		uv().x.sub(0.5).abs().mul(2).oneMinus().mul(uv().y.oneMinus()).mul(uv().y.mul(5).clamp(0, 1)).mul(0.9), Eye.scents);

	const holder = new THREE.Group();
	const place = new THREE.Matrix4();
	const turn = new THREE.Quaternion();
	const up = new THREE.Vector3(0, 1, 0);
	const at = new THREE.Vector3();
	const size = new THREE.Vector3();
	const color = new THREE.Color();

	Promise.all([context.warmup.prepare(prints), context.warmup.prepare(wisps)]).then(() => holder.add(prints, wisps));
	context.world.add(holder);

	return {
		update: (): void => {
			const {hunting} = context.systemManager.getSystem(PeopleSystem);
			const {scale} = hunting;
			const first = hunting.prints[0] ?? hunting.scents[0];

			prints.count = hunting.prints.length;
			wisps.count = hunting.scents.length;

			if (!first) {
				return;
			}

			holder.position.set(Math.round(first.x), 0, Math.round(first.z));

			hunting.prints.forEach(({x, y, z, heading, side, fresh}, i) => {
				at.set(x - holder.position.x + Math.cos(heading) * side * Aside * scale, y + 0.05 * scale,
					z - holder.position.z - Math.sin(heading) * side * Aside * scale);
				place.compose(at, turn.setFromAxisAngle(up, heading), size.set(PrintWide, 1, PrintLong).multiplyScalar(scale));
				prints.setMatrixAt(i, place);
				// new: yellow and bright; old: a dim red
				prints.setColorAt(i, color.setRGB(0.25 + 0.75 * fresh, 0.02 + 0.6 * fresh * fresh, 0));
			});

			hunting.scents.forEach(({x, y, z}, i) => {
				at.set(x - holder.position.x, y, z - holder.position.z);
				turn.setFromAxisAngle(up, Math.atan2(context.camera.position.x + context.pivot.x - x, context.camera.position.z + context.pivot.y - z));
				place.compose(at, turn, size.set(WispWide, WispHigh, 1).multiplyScalar(scale));
				wisps.setMatrixAt(i, place);
				wisps.setColorAt(i, color.setRGB(1, 0.45, 0.05));
			});

			for (const mesh of [prints, wisps]) {
				mesh.instanceMatrix.needsUpdate = true;
				mesh.instanceColor.needsUpdate = true;
			}
		}
	};
}
