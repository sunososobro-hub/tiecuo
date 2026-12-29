import * as THREE from 'three/webgpu';
import {uniform, uv} from 'three/tsl';
import PeopleSystem from "~/app/systems/PeopleSystem";
import {ThreeContext, ThreePart} from "~/app/three/parts";

// The houses in which the hunter's ears hear somebody (#864): the whole house outlined, its walls faintly lit, and a
// marker bobbing over the roof. All of it shines through walls; three draw calls. The shaders are built only once one plays
// the first of the dead: no other game pays for them

/** 估，公尺：框線粗細、屋頂標記大小和高度 */
const Thick = 0.14, Mark = 1.1, Above = 2.6;
const Most = {edges: 900, walls: 300, marks: 20};

export default function createHouseMarks(context: ThreeContext): ThreePart {
	const shine = uniform(0);
	const glow = (geometry: any, opacity: any, most: number): any => {
		const material = new THREE.MeshBasicNodeMaterial({
			color: 0x35e0ff, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false
		});
		material.opacityNode = opacity.mul(shine);

		const mesh = new THREE.InstancedMesh(geometry, material, most);
		mesh.frustumCulled = false;
		mesh.renderOrder = 9;
		mesh.count = 0;

		return mesh;
	};

	const edges = glow(new THREE.PlaneGeometry(1, 1), uniform(0.95), Most.edges);
	// brightest along the floor
	const walls = glow(new THREE.PlaneGeometry(1, 1), uv().y.oneMinus().mul(0.2).add(0.08), Most.walls);
	// a diamond with a bright rim, turned to the camera
	const diamond = uv().x.sub(0.5).abs().add(uv().y.sub(0.5).abs()).mul(2);
	const marks = glow(new THREE.PlaneGeometry(1, 1),
		diamond.oneMinus().mul(8).clamp(0, 1).mul(diamond.sub(0.45).mul(6).clamp(0.35, 1)), Most.marks);
	const all = [edges, walls, marks];

	const holder = new THREE.Group();
	const place = new THREE.Matrix4();
	const turn = new THREE.Quaternion();
	const up = new THREE.Vector3(0, 1, 0);
	const at = new THREE.Vector3();
	const size = new THREE.Vector3();

	let isAsked = false;
	context.world.add(holder);

	return {
		update: (): void => {
			const {hunting} = context.systemManager.getSystem(PeopleSystem);
			const {houses, scale} = hunting;
			const count = {edges: 0, walls: 0, marks: 0};

			if (hunting.isListening && !isAsked) {
				isAsked = true;
				Promise.all(all.map(mesh => context.warmup.prepare(mesh))).then(() => holder.add(...all));
			}

			shine.value = hunting.shine;

			if (houses.length) {
				holder.position.set(Math.round(houses[0].x), 0, Math.round(houses[0].z));
			}

			/** A box or plane `long` along the wall, its middle at x, y, z of the world */
			const put = (mesh: any, i: number, x: number, y: number, z: number, angle: number, long: number, high: number, deep: number): void => {
				at.set(x - holder.position.x, y, z - holder.position.z);
				place.compose(at, turn.setFromAxisAngle(up, angle), size.set(long, high, deep));
				mesh.setMatrixAt(i, place);
			};

			for (const house of houses) {
				const {floor, top} = house;
				const thick = Thick * scale;
				let middleX = 0, middleZ = 0;

				for (const {ax, az, bx, bz} of house.walls) {
					middleX += (ax + bx) / 2 / house.walls.length;
					middleZ += (az + bz) / 2 / house.walls.length;

					if (count.walls >= Most.walls || count.edges + 3 > Most.edges) {
						continue;
					}

					const x = house.x + (ax + bx) / 2, z = house.z + (az + bz) / 2;
					const long = Math.hypot(bx - ax, bz - az);
					const angle = Math.atan2(az - bz, bx - ax);

					put(walls, count.walls++, x, (floor + top) / 2, z, angle, long, top - floor, 1);
					put(edges, count.edges++, x, floor, z, angle, long, thick, thick);
					put(edges, count.edges++, x, top, z, angle, long, thick, thick);
					put(edges, count.edges++, house.x + ax, (floor + top) / 2, house.z + az, angle, thick, top - floor, thick);
				}

				if (count.marks < Most.marks) {
					const bob = Math.sin(performance.now() / 260) * 0.25;
					const x = house.x + middleX, z = house.z + middleZ;
					const facing = Math.atan2(context.camera.position.x + context.pivot.x - x, context.camera.position.z + context.pivot.y - z);
					put(marks, count.marks++, x, top + (Above + bob) * scale, z, facing, Mark * scale, Mark * 1.6 * scale, 1);
				}
			}

			edges.count = count.edges;
			walls.count = count.walls;
			marks.count = count.marks;

			for (const mesh of all) {
				mesh.instanceMatrix.needsUpdate = true;
			}
		}
	};
}
