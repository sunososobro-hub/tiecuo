import * as THREE from 'three/webgpu';
import parseGLB, {GLBGeometry, GLBPart} from "~/app/objects/models/parseGLB";
import ControlsSystem from "~/app/systems/ControlsSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {decrypt, getLandmarkKey} from "~/app/world/landmarks/taipei101";
import {getSites} from "~/app/world/landmarks/outlines";
import {Sites} from "~/app/world/landmarks/site";
import {Landmark, Landmarks} from "~/app/world/landmarks/list";

// Buildings with a model of their own, at their real places (#462, #466, #468, #469). See world/landmarks/list.ts

/** Meters from a landmark: nearer than these the far and the near model are asked for and shown */
const FarFrom = 8000;
const NearFrom = 600;
/** Walls higher than this above the ground are over everybody's head */
const WalkHeight = 6;
/** Seconds before a file that did not come is asked for again */
const RetryAfter = 30;

type Level = 'near' | 'far';
interface Model {
	group: any;
	position: Float32Array;
	indices: Uint32Array;
}

function createLandmark(
	context: ThreeContext,
	landmark: Landmark,
	load: (file: string) => Promise<ArrayBuffer>,
	toTexture: (bytes: ArrayBuffer | Uint8Array, type: string) => Promise<any>
): (deltaTime: number) => void {
	const {systemManager} = context;
	const center = MathUtils.degrees2meters(landmark.center.lat, landmark.center.lon);
	const scale = MathUtils.getMercatorScaleFactor(landmark.center.lat);
	const models: Partial<Record<Level, Model>> = {};
	const loading: Set<Level> = new Set();
	const textures: Map<string, Promise<any>> = new Map();
	let wait = 0;
	let hasWalls = false;

	/** Embedded in the file, or a tiling picture of its own file */
	const getTexture = (part: GLBPart): Promise<any> => {
		if (part.image) {
			return toTexture(part.image.bytes, part.image.type);
		}

		const file = landmark.getPicture(part.imageURI, part.name);

		if (!file) {
			return Promise.resolve(null);
		}

		if (!textures.has(file)) {
			textures.set(file, load(file).then(data => toTexture(data, 'image/webp')));
		}

		return textures.get(file);
	};
	const build = async (glb: GLBGeometry): Promise<Model> => {
		const standing = landmark.stand(glb.position, glb.normal, glb.indices);
		const position = standing.position.map(v => v * scale);
		const shared = {
			position: new THREE.BufferAttribute(position, 3),
			normal: new THREE.BufferAttribute(standing.normal, 3),
			color: new THREE.BufferAttribute(glb.color, 3),
			uv: new THREE.BufferAttribute(glb.uv, 2)
		};
		const group = new THREE.Group();

		for (const part of glb.parts) {
			const geometry = new THREE.BufferGeometry();

			for (const [name, attribute] of Object.entries(shared)) {
				geometry.setAttribute(name, attribute);
			}

			geometry.setIndex(new THREE.BufferAttribute(glb.indices.subarray(part.start, part.start + part.count), 1));
			geometry.computeBoundingSphere();

			const material = new THREE.MeshStandardNodeMaterial({
				map: await getTexture(part),
				vertexColors: true,
				roughness: part.material.roughness,
				// there is nothing around for metal to mirror: it would be black
				metalness: Math.min(part.material.metalness, 0.3)
			});
			const cutoff = part.material.cutoff ?? (/rail/i.test(part.imageURI ?? '') ? 0.5 : undefined);

			if (landmark.cutsHoles && cutoff !== undefined) {
				material.alphaTest = cutoff;
				material.side = THREE.DoubleSide;
			}

			const mesh = new THREE.Mesh(geometry, material);

			mesh.castShadow = mesh.receiveShadow = true;
			group.add(mesh);
		}

		return {group, position, indices: glb.indices};
	};
	const ask = (level: Level): void => {
		if (models[level] || loading.has(level) || wait > 0) {
			return;
		}

		loading.add(level);
		load(landmark.files[level]).then(data => build(parseGLB(data))).then(async model => {
			await context.warmup.prepare(model.group);
			models[level] = model;
			context.world.add(model.group);
		}).catch(e => {
			console.error('Could not load a landmark', e);
			textures.clear();
			wait = RetryAfter;
		}).finally(() => loading.delete(level));
	};
	/** What can be walked into, in the coordinates of a made-up tile around the building */
	const addWalls = (model: Model, ground: number): void => {
		const collision = systemManager.getSystem(ControlsSystem).collision;

		if (hasWalls || !collision) {
			return;
		}

		const half = Config.TileSize / 2;
		const positions: number[] = [];

		for (let i = 0; i < model.indices.length; i += 3) {
			const corners = [0, 1, 2].map(k => model.indices[i + k] * 3);

			if (Math.min(...corners.map(c => model.position[c + 1])) < WalkHeight * scale) {
				for (const c of corners) {
					positions.push(model.position[c] + half, model.position[c + 1] + ground, model.position[c + 2] + half);
				}
			}
		}

		collision.solids.push({
			position: {x: center.x - half, z: center.y - half},
			extrudedMesh: {positions: new Float32Array(positions)},
			instanceBuffers: new Map()
		} as any);
		hasWalls = true;
	};

	return (deltaTime: number): void => {
		wait = Math.max(0, wait - deltaTime);

		const camera = systemManager.getSystem(SceneSystem).objects.camera.position;
		const distance = Math.hypot(camera.x - center.x, camera.z - center.y, camera.y) / scale;

		if (distance < FarFrom) {
			ask('far');
		}

		if (distance < NearFrom) {
			ask('near');
		}

		if (!models.far && !models.near) {
			return;
		}

		const ground = systemManager.getSystem(TerrainSystem).terrainHeightProvider
			.getHeightGlobalInterpolated(center.x, center.y, true);
		const shown = distance < NearFrom && models.near || models.far || models.near;

		for (const model of [models.near, models.far]) {
			if (model) {
				model.group.visible = model === shown && ground !== null && context.mapShare < 1;
				model.group.position.set(center.x, ground ?? 0, center.y);
			}
		}

		if (models.near && ground !== null) {
			addWalls(models.near, ground);
		}
	};
}

/** Before anybody can land, and so before the graphics card is ready. Those beside the line too (#1459) */
export function markSites(): void {
	Sites.splice(0, Infinity, ...getSites(location.search));
}

export default function createLandmarks(context: ThreeContext): ThreePart {
	const key = getLandmarkKey();

	if (!key) {
		return {};
	}

	const load = async (file: string): Promise<ArrayBuffer> => {
		const response = await fetch(`./${file}`);

		if (!response.ok) {
			throw new Error(`${file}: ${response.status}`);
		}

		return decrypt(await response.arrayBuffer(), key);
	};
	const toTexture = async (bytes: ArrayBuffer | Uint8Array, type: string): Promise<any> => {
		const texture = new THREE.Texture(await createImageBitmap(new Blob([bytes], {type})));

		texture.colorSpace = THREE.SRGBColorSpace;
		texture.flipY = false;
		texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
		texture.minFilter = THREE.LinearMipmapLinearFilter;
		texture.generateMipmaps = true;
		texture.anisotropy = 4;
		texture.needsUpdate = true;

		return texture;
	};
	const updates = Landmarks.map(landmark => createLandmark(context, landmark, load, toTexture));

	return {
		update(deltaTime: number): void {
			for (const update of updates) {
				update(deltaTime);
			}
		}
	};
}
