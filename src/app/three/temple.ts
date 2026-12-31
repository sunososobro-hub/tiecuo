import * as THREE from 'three/webgpu';
import {texture, uv} from 'three/tsl';
import parseGLB, {GLBGeometry, GLBImage} from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Config from "~/app/Config";
import createWorship from "~/app/three/templeWorship";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {isIslandShown} from "~/lib/scenery/island";
import {getTempleCenter, getTempleStep, getTempleWalls, TempleConfig, TempleScale} from "~/lib/scenery/temple";

// The temple of the island (#1033). Only the scenery mode asks for any of its files, and only once somebody is near

/** Meters */
const LoadWithin = 600;
/** How far the pictures of the four turn after whoever looks: from the farthest corner they are still not seen edge on */
const Turn = 75 * Math.PI / 180;
/** Seconds before a file that did not come is asked for again */
const RetryAfter = 30;

const toTexture = async (image: GLBImage): Promise<any> => {
	const bitmap = await createImageBitmap(new Blob([image.bytes as BlobPart], {type: image.type}));
	const map = new THREE.Texture(bitmap);

	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.flipY = false;
	map.generateMipmaps = true;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.anisotropy = 4;
	map.needsUpdate = true;
	return map;
};

async function fetchFile(file: string): Promise<ArrayBuffer> {
	const response = await fetch(`./reserved/temple/${file}`);

	if (!response.ok) {
		throw new Error(`${file}: ${response.status}`);
	}

	return response.arrayBuffer();
}

async function buildModel(glb: GLBGeometry): Promise<any> {
	const shared: [string, Float32Array, number][] = [
		['position', glb.position, 3], ['normal', glb.normal, 3], ['color', glb.color, 3], ['uv', glb.uv, 2]
	];
	const attributes = shared.map(([name, array, size]) => [name, new THREE.BufferAttribute(array, size)] as const);
	const textures: Map<Uint8Array, Promise<any>> = new Map();
	const group = new THREE.Group();

	for (const part of glb.parts) {
		const geometry = new THREE.BufferGeometry();

		for (const [name, attribute] of attributes) {
			geometry.setAttribute(name, attribute);
		}

		geometry.setIndex(new THREE.BufferAttribute(glb.indices.subarray(part.start, part.start + part.count), 1));
		geometry.computeBoundingSphere();

		if (part.image && !textures.has(part.image.bytes)) {
			textures.set(part.image.bytes, toTexture(part.image));
		}

		const material = new THREE.MeshStandardNodeMaterial({
			map: part.image ? await textures.get(part.image.bytes) : null,
			vertexColors: true,
			roughness: part.material.roughness,
			// there is nothing around for metal to mirror: it would be black
			metalness: Math.min(part.material.metalness, 0.3)
		});

		if (part.material.cutoff !== undefined) {
			material.alphaTest = part.material.cutoff;
			material.side = THREE.DoubleSide;
		}

		const mesh = new THREE.Mesh(geometry, material);

		mesh.castShadow = mesh.receiveShadow = true;
		group.add(mesh);
	}

	return group;
}

/** A cut-out picture standing on the middle of its lower edge */
async function buildStandee(file: string, [width, height]: number[]): Promise<any> {
	const map = await toTexture({bytes: new Uint8Array(await fetchFile(file)), type: 'image/webp'});
	const geometry = new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0);
	const uvs = geometry.getAttribute('uv');

	for (let i = 0; i < uvs.count; i++) {
		uvs.setY(i, 1 - uvs.getY(i));
	}

	const material = new THREE.MeshStandardNodeMaterial({map, roughness: 0.9, metalness: 0});

	material.alphaTest = 0.5;
	// the hall is dim under its roof
	material.emissiveNode = texture(map, uv()).rgb.mul(0.3);

	const mesh = new THREE.Mesh(geometry, material);

	mesh.rotation.order = 'YXZ';
	return mesh;
}

export default function createTemple(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const {systemManager} = context;
	const center = getTempleCenter();
	const group = new THREE.Group();
	const standees: {mesh: any; x: number; z: number}[] = [];
	let loading = false;
	let loaded = false;
	let hasWalls = false;
	let wait = 0;
	let worship: ReturnType<typeof createWorship> = null;

	const kept: Map<string, Promise<any>> = new Map();
	const load = async (): Promise<void> => {
		const getModel = (name: string): Promise<any> => {
			const {file, slot, type, size} = TempleConfig.files[name];

			if (!kept.has(name)) {
				kept.set(name, type === 'standee' ? buildStandee(file, size) :
					(slot ? ModelLibrary.loadModel(slot) : fetchFile(file).then(parseGLB)).then(buildModel));
			}

			return kept.get(name);
		};
		const made = await Promise.all(TempleConfig.place.map(async ({item, at, tilt, scale}) => {
			const object = (await getModel(item)).clone();
			const {height, type} = TempleConfig.files[item];

			object.position.set(at[0], at[1], at[2]);
			object.rotation.x = tilt ?? 0;

			if (height) {
				const box = new THREE.Box3();

				object.children.forEach((mesh: any) => {
					mesh.geometry.computeBoundingBox();
					box.union(mesh.geometry.boundingBox);
				});
				object.scale.setScalar(height / (box.max.y - box.min.y));
				object.position.y -= box.min.y * object.scale.y;
			} else {
				object.scale.setScalar(scale ?? 1);
			}

			if (type === 'standee') {
				standees.push({mesh: object, x: at[0], z: at[2]});
			}

			return object;
		}));

		group.add(...made);
		group.scale.setScalar(TempleScale);
		await context.warmup.prepare(group);
		context.world.add(group);
		group.visible = false;
		loaded = true;
		worship = createWorship(context, group, center, getModel);
	};
	/** Walls and floor, once the ground under it is known */
	const addWalls = (ground: number): void => {
		const collision = systemManager.getSystem(ControlsSystem).collision;

		if (hasWalls || !collision) {
			return;
		}

		const half = Config.TileSize / 2;
		const positions = getTempleWalls(-0.5, 4).map((value, i) => (
			value * TempleScale + (i % 3 === 1 ? ground : half)
		));

		collision.solids.push({
			position: {x: center.x - half, z: center.z - half},
			extrudedMesh: {positions: new Float32Array(positions)},
			instanceBuffers: new Map()
		} as any);
		collision.floors.push((x, z) => {
			const step = getTempleStep((x - center.x) / TempleScale, (z - center.z) / TempleScale);

			return step === null ? null : ground + step * TempleScale;
		});
		hasWalls = true;
	};

	return {
		update(deltaTime: number): void {
			wait = Math.max(0, wait - deltaTime);

			const camera = systemManager.getSystem(SceneSystem).objects.camera.position;
			const near = Math.hypot(camera.x - center.x, camera.z - center.z, camera.y) / TempleScale < LoadWithin;

			if (!loaded) {
				if (near && !loading && wait === 0) {
					loading = true;
					load().catch(e => {
						console.error('Could not load the temple', e);
						standees.length = 0;
						wait = RetryAfter;
					}).finally(() => loading = false);
				}

				return;
			}

			const ground = systemManager.getSystem(TerrainSystem).terrainHeightProvider
				.getHeightGlobalInterpolated(center.x, center.z, true);

			group.visible = near && ground !== null && context.mapShare < 1;

			if (ground === null) {
				return;
			}

			group.position.set(center.x, ground, center.z);
			addWalls(ground);
			worship.update(deltaTime);

			for (const {mesh, x, z} of standees) {
				const yaw = Math.atan2(
					(camera.x - center.x) / TempleScale - x, (camera.z - center.z) / TempleScale - z
				);

				mesh.rotation.y = Math.max(-Turn, Math.min(Turn, yaw));
			}
		}
	};
}
