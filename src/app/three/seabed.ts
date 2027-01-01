import * as THREE from 'three/webgpu';
import {mix, mx_noise_float, smoothstep, texture, uv} from 'three/tsl';
import ResourceLoader from "~/app/world/ResourceLoader";
import SceneSystem from "~/app/systems/SceneSystem";
import ControlsSystem from "~/app/systems/ControlsSystem";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import type SeaFloor from "~/app/controls/seaFloor";
import MathUtils from "~/lib/math/MathUtils";
import {isSeaOpen} from "~/lib/scenery/sea";
import {isUnderSea} from "~/lib/scenery/seaLift";
import type {Reef} from "~/app/three/reef/reef";

// The bottom of the sea around one who snorkels (#1032, #1208): the map draws the sea as flat ground, so it is only here,
// and only drawn while the eyes are under water. Sand and rock are the pictures of the library. The water, the reef on the
// bottom and the fish are in reef/reef.ts

/** Meters */
const Cell = 6;
/** Meters each way of the person in which there is a bottom, and how far they go before it is laid again */
const Near = 90;
const Drift = 30;
/** Seconds between two looks: tiles come in, and one walks */
const Look = 1;
/** Meters of one picture */
const Tile = 4;

const picture = (name: string): any => {
	const map = new THREE.Texture(ResourceLoader.get(name));
	const set = (image: any): void => {
		// the full picture is larger than the stand-in: the graphics card needs a new place for it
		map.dispose();
		map.image = image;
		map.needsUpdate = true;
	};

	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.needsUpdate = true;
	// some pictures only come once something that uses them is there
	ResourceLoader.request(name);
	ResourceLoader.onImageLoad(name, set);
	return map;
};

/** Squares of the bottom around `center`, where there is sea. Null without any */
function buildPositions(floor: SeaFloor, center: {x: number; z: number}, scale: number): {positions: number[]; uvs: number[]} | null {
	const cell = Cell * scale;
	const count = Math.ceil(Near / Cell);
	const [x0, z0] = [(Math.round(center.x / cell) - count) * cell, (Math.round(center.z / cell) - count) * cell];
	const side = count * 2 + 1;
	const floors: (number | null)[] = [];
	const positions: number[] = [];
	const uvs: number[] = [];

	for (let i = 0; i < side; i++) {
		for (let j = 0; j < side; j++) {
			floors.push(floor.get(x0 + i * cell, z0 + j * cell));
		}
	}

	for (let i = 0; i < count * 2; i++) {
		for (let j = 0; j < count * 2; j++) {
			// seen from above, with x to the north and z to the east
			const corners = [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]].map(([u, v]) => [i + u, j + v]);

			if (corners.every(([u, v]) => floors[u * side + v] === null)) {
				continue;
			}

			for (const [u, v] of corners) {
				positions.push(x0 + u * cell - center.x, Math.min(floors[u * side + v] ?? 0, -0.15), z0 + v * cell - center.z);
				uvs.push(u * Cell / Tile, v * Cell / Tile);
			}
		}
	}

	return positions.length ? {positions, uvs} : null;
}

function toGeometry({positions, uvs}: {positions: number[]; uvs: number[]}): any {
	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.computeBoundingSphere();
	return geometry;
}

function buildMaterial(): any {
	const sand = texture(picture('sandDiffuse'), uv()).rgb;
	const rock = texture(picture('rockDiffuse'), uv()).rgb;
	const material = new THREE.MeshBasicNodeMaterial({side: THREE.DoubleSide});
	const patches = smoothstep(-0.1, 0.35, mx_noise_float(uv().mul(0.45)));

	material.colorNode = mix(sand, rock, patches);
	return material;
}

export default function createSeabed(context: ThreeContext): ThreePart {
	if (!isSeaOpen()) {
		return {};
	}

	const {systemManager} = context;
	let mesh: any = null;
	let floor: SeaFloor = null;
	let life: Reef = null;
	let isAsked = false;
	let isReady = false;
	let sinceLook = Look;
	/** Where the bottom was laid, and how much of it */
	let laid = {x: Infinity, z: Infinity, size: 0};

	const lay = (x: number, z: number): void => {
		const {lat} = MathUtils.meters2degrees(x, z);
		const scale = MathUtils.getMercatorScaleFactor(lat);
		const isMoved = Math.hypot(x - laid.x, z - laid.z) > Drift * scale;

		floor.follow(x, z);

		const built = buildPositions(floor, isMoved ? {x, z} : laid, scale);

		if (!built || !isMoved && built.positions.length === laid.size) {
			return;
		}

		const center = isMoved ? {x, z} : {x: laid.x, z: laid.z};
		laid = {...center, size: built.positions.length};

		if (mesh) {
			mesh.geometry.dispose();
			mesh.geometry = toGeometry(built);
			mesh.position.set(center.x, 0, center.z);
			return;
		}

		mesh = new THREE.Mesh(toGeometry(built), life.apply(buildMaterial()));
		mesh.position.set(center.x, 0, center.z);
		context.warmup.prepare(mesh).then(() => {
			context.world.add(mesh);
			isReady = true;
		});
	};

	return {
		update(deltaTime: number): void {
			const camera = systemManager.getSystem(SceneSystem).objects.camera.position;
			const under = isUnderSea(camera.y) && context.mapShare < 1;

			floor ??= systemManager.getSystem(ControlsSystem).seaFloor;

			if (!floor) {
				return;
			}

			// at once: the water has to be there before the town is drawn
			if (!isAsked) {
				isAsked = true;
				import("~/app/three/reef/reef").then(({default: createReef}) =>
					createReef(context, (x, z) => floor.get(x, z))).then(made => {
					life = made;
				}).catch(error => console.error('reef:', error));
			}

			life?.update(deltaTime, mesh, camera);
			sinceLook += deltaTime;

			// made while still on the shore nearby, so that the first dive does not wait for it
			if (life && sinceLook >= Look && camera.y < 40 && context.mapShare < 1) {
				sinceLook = 0;
				lay(camera.x, camera.z);
			}

			if (isReady) {
				mesh.visible = under;
			}
		}
	};
}
