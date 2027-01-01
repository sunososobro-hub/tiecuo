import * as THREE from 'three/webgpu';
import {texture, uv} from 'three/tsl';
import parseGLB, {GLBGeometry, GLBImage} from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Config from "~/app/Config";
import createTempleGround from "~/app/controls/templeGround";
import createWorship from "~/app/three/templeWorship";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {isIslandShown} from "~/lib/scenery/island";
import {getTempleCenter, getTemplePlaces, TempleConfig, TemplePlace, TempleScale} from "~/lib/scenery/temple";
import {getFirstPiece, getPictureKey, Merged, mergePlaced} from "~/lib/scenery/templeMerge";

// The temple of the island (#1033). Only the scenery mode asks for any of its files, and only once somebody is near

/** Meters */
const LoadWithin = 600;
/** Seconds before a file that did not come is asked for again */
const RetryAfter = 30;

type Level = 'near' | 'mid' | 'far';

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

/** One picture for all the models which carry the same */
const pictures: Map<string, Promise<any>> = new Map();

/** The meshes of what mergePlaced made of models put down */
async function buildMeshes(merged: Merged[]): Promise<any> {
	const group = new THREE.Group();

	for (const part of merged) {
		const geometry = new THREE.BufferGeometry();

		geometry.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
		geometry.setAttribute('normal', new THREE.BufferAttribute(part.normal, 3));
		geometry.setAttribute('color', new THREE.BufferAttribute(part.color, 3));
		geometry.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
		geometry.setIndex(new THREE.BufferAttribute(part.indices, 1));
		geometry.computeBoundingSphere();

		const picture = part.image && getPictureKey(part.image.bytes);

		if (picture && !pictures.has(picture)) {
			pictures.set(picture, toTexture(part.image));
		}

		const material = new THREE.MeshStandardNodeMaterial({
			map: picture ? await pictures.get(picture) : null,
			vertexColors: true,
			roughness: part.roughness,
			// there is nothing around for metal to mirror: it would be black
			metalness: Math.min(part.metalness, 0.3)
		});

		if (part.cutoff !== undefined) {
			material.alphaTest = part.cutoff;
			material.side = THREE.DoubleSide;
		}

		const mesh = new THREE.Mesh(geometry, material);

		mesh.castShadow = mesh.receiveShadow = true;
		group.add(mesh);
	}

	return group;
}

const models: Map<string, Promise<GLBGeometry>> = new Map();

function getGeometry(name: string, level: Level): Promise<GLBGeometry> {
	const {file, slot} = TempleConfig.files[name];
	const key = slot ? `${slot}:${level}` : file;

	if (!models.has(key)) {
		const loading = slot ? ModelLibrary.loadModel(slot, level) : fetchFile(file).then(parseGLB);

		// one that did not come is asked for again
		loading.catch(() => models.delete(key));
		models.set(key, loading);
	}

	return models.get(key);
}

/** Models of temple.json put down where `places` say, as one object */
async function makeGroup(places: TemplePlace[], level: Level = 'near'): Promise<any> {
	const placed = await Promise.all(places.map(async ({item, at, ry, scale}) => {
		const glb = await getGeometry(item, level);
		const {height} = TempleConfig.files[item];

		if (!height) {
			return {glb, at, ry, scale};
		}

		let low = Infinity;
		let high = -Infinity;

		for (let i = 1; i < glb.position.length; i += 3) {
			low = Math.min(low, glb.position[i]);
			high = Math.max(high, glb.position[i]);
		}

		const size = height / (high - low);

		return {glb, at: [at[0], at[1] - low * size, at[2]], ry, scale: size};
	}));

	return buildMeshes(mergePlaced(placed));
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
	const levels: Partial<Record<Level, any>> = {};
	const building: Partial<Record<Level, boolean>> = {};
	let loading = false;
	let loaded = false;
	let placeGround: (ground: number) => void = null;
	let wait = 0;
	let worship: ReturnType<typeof createWorship> = null;

	const isStandee = (item: string): boolean => TempleConfig.files[item].type === 'standee';
	/** All that stands still, as one copy of the library's three: the sticks are only there while they burn */
	const addLevel = async (level: Level): Promise<void> => {
		building[level] = true;

		try {
			const places = getTemplePlaces().filter(({item}) => (
				!isStandee(item) && item !== 'incenseStick' && !(level === 'far' && TempleConfig.files[item].small)
			));
			const made = await makeGroup(places, level);

			await context.warmup.prepare(made);
			made.visible = false;
			group.add(made);
			levels[level] = made;
		} finally {
			building[level] = false;
		}
	};
	const load = async (level: Level): Promise<void> => {
		const four = await Promise.all(getTemplePlaces().filter(({item}) => isStandee(item)).map(async ({item, at, tilt}) => {
			const {file, size} = TempleConfig.files[item];
			const mesh = await buildStandee(file, size);

			mesh.position.set(at[0], at[1], at[2]);
			mesh.rotation.x = tilt ?? 0;
			standees.push({mesh, x: at[0], z: at[2]});
			return mesh;
		}));

		group.add(...four);
		group.scale.setScalar(TempleScale);
		await context.warmup.prepare(group);
		await addLevel(level);
		context.world.add(group);
		group.visible = false;
		loaded = true;
		worship = createWorship(context, group, center, {
			makeGroup,
			makePiece: async name => buildMeshes(mergePlaced([{glb: getFirstPiece(await getGeometry(name, 'near')), at: [0, 0, 0]}]))
		});
	};
	/** Walls and floor, kept at the ground as it is now */
	const setGround = (ground: number): void => {
		const collision = systemManager.getSystem(ControlsSystem).collision;

		if (collision) {
			placeGround ??= createTempleGround(collision, center, Config.TileSize);
			placeGround(ground);
		}
	};

	return {
		update(deltaTime: number): void {
			wait = Math.max(0, wait - deltaTime);

			const camera = systemManager.getSystem(SceneSystem).objects.camera.position;
			const distance = Math.hypot(camera.x - center.x, camera.z - center.z, camera.y) / TempleScale;
			const near = distance < LoadWithin;
			const {lod} = TempleConfig;
			// the height of the eyes counts too: from high above the small things are not seen either
			const level: Level = distance < lod.near ? 'near' : distance < lod.mid ? 'mid' : 'far';

			if (!loaded) {
				if (near && !loading && wait === 0) {
					loading = true;
					load(level).catch(e => {
						console.error('Could not load the temple', e);
						group.clear();
						standees.length = 0;
						wait = RetryAfter;
					}).finally(() => loading = false);
				}

				return;
			}

			if (near && !levels[level] && !building[level] && wait === 0) {
				addLevel(level).catch(e => {
					console.error('Could not load the temple', e);
					wait = RetryAfter;
				});
			}

			const ground = systemManager.getSystem(TerrainSystem).terrainHeightProvider
				.getHeightGlobalInterpolated(center.x, center.z, true);

			group.visible = near && ground !== null && context.mapShare < 1;

			if (ground === null) {
				return;
			}

			// until the wanted copy has come, whichever is there
			const shown = levels[level] ?? levels.near ?? levels.mid ?? levels.far;

			for (const made of Object.values(levels)) {
				made.visible = made === shown;
			}

			group.position.set(center.x, ground, center.z);
			setGround(ground);
			worship.update(deltaTime);

			const turn = TempleConfig.turn * Math.PI / 180;

			for (const {mesh, x, z} of standees) {
				const yaw = Math.atan2(
					(camera.x - center.x) / TempleScale - x, (camera.z - center.z) / TempleScale - z
				);

				mesh.rotation.y = Math.max(-turn, Math.min(turn, yaw));
			}
		}
	};
}
