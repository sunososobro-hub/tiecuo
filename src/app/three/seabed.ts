import * as THREE from 'three/webgpu';
import {cameraPosition, mix, mx_noise_float, positionWorld, smoothstep, texture, uv, vec3} from 'three/tsl';
import ResourceLoader from "~/app/world/ResourceLoader";
import SceneSystem from "~/app/systems/SceneSystem";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {getIslandFloor} from "~/app/terrain/islandLand";
import {isIslandShown, toMap} from "~/lib/scenery/island";
import {getReefDistance, SnorkelConfig} from "~/lib/scenery/snorkel";

// The bottom of the sea off the east reef (#1032): the map draws the sea as flat ground, so it is only here, and only
// drawn while the eyes are under water. Sand and rock are the pictures of the library. The colour of the water is a
// stand-in until partmoor's underwater part is taken in (partmoor#116)

/** The island's own meters */
const Cell = 6;
const Margin = 30;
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

/** Squares of the bottom near the reef, around `center`. Null until the heights are there */
function buildGeometry(center: {x: number; z: number}): any {
	const xs = SnorkelConfig.reef.map(p => p[0]);
	const zs = SnorkelConfig.reef.map(p => p[1]);
	const reach = SnorkelConfig.reach + Margin;
	const positions: number[] = [];
	const uvs: number[] = [];

	for (let x = Math.min(...xs) - reach; x < Math.max(...xs) + reach; x += Cell) {
		for (let z = Math.min(...zs) - reach; z < Math.max(...zs) + reach; z += Cell) {
			if (getReefDistance(x + Cell / 2, z + Cell / 2) > reach) {
				continue;
			}

			// seen from above: the island's x is east and its z south
			const corners = [[x, z], [x, z + Cell], [x + Cell, z + Cell], [x, z], [x + Cell, z + Cell], [x + Cell, z]]
				.map(([cx, cz]) => {
					const at = toMap(cx, cz);

					return {x: cx, z: cz, at, floor: getIslandFloor(at.x, at.z)};
				});

			if (corners.some(c => c.floor === null) || corners.every(c => c.floor >= 0)) {
				continue;
			}

			for (const {x: cx, z: cz, at, floor} of corners) {
				positions.push(at.x - center.x, Math.min(floor, -0.15), at.z - center.z);
				uvs.push(cx / Tile, cz / Tile);
			}
		}
	}

	if (!positions.length) {
		return null;
	}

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
	const depth = smoothstep(0, -9, positionWorld.y);
	const far = smoothstep(3, 30, positionWorld.distance(cameraPosition));
	const ground = mix(sand, rock, patches).mul(mix(vec3(0.75, 0.95, 1), vec3(0.3, 0.6, 0.8), depth));

	material.colorNode = mix(ground, vec3(0.015, 0.11, 0.19), far);
	return material;
}

/** Over the picture and under the buttons */
function createVeil(): HTMLElement {
	const veil = document.createElement('div');

	veil.dataset.underwater = '';
	veil.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:0;background:rgba(14,78,120,0.42);display:none';
	document.body.appendChild(veil);
	return veil;
}

export default function createSeabed(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const {systemManager} = context;
	const reef = SnorkelConfig.reef[Math.floor(SnorkelConfig.reef.length / 2)];
	const center = toMap(reef[0], reef[1]);
	let mesh: any = null;
	let veil: HTMLElement = null;
	let isReady = false;

	return {
		update(): void {
			const camera = systemManager.getSystem(SceneSystem).objects.camera.position;
			const under = camera.y < 0 && context.mapShare < 1;

			if (veil) {
				veil.style.display = under ? 'block' : 'none';
			}

			// made while still on the shore nearby, so that the first dive does not wait for it
			if (!mesh && Math.hypot(camera.x - center.x, camera.z - center.z) < 1200 && camera.y < 40) {
				const geometry = buildGeometry(center);

				if (!geometry) {
					return;
				}

				mesh = new THREE.Mesh(geometry, buildMaterial());
				mesh.position.set(center.x, 0, center.z);
				veil = createVeil();
				context.warmup.prepare(mesh).then(() => {
					context.world.add(mesh);
					isReady = true;
				});
			}

			if (isReady) {
				mesh.visible = under;
			}
		}
	};
}
