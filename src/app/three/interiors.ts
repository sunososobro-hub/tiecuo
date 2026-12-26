import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import SceneSystem from "~/app/systems/SceneSystem";
import type Tile from "~/app/objects/Tile";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import Upstairs, {setRoom} from "~/app/three/upstairs";
import getStoreyShells from "~/app/world/interiors/houseShells";
import type {RoomShell} from "~/app/world/interiors/roomShell";
import buildRoom, {RoomModels, Surface, SurfaceName} from "~/app/three/roomMesh";

// What one sees inside the opened ground floors (#194): walls, floor and ceiling with pictures from the model
// library, and its windows, door frames, skirting boards and lamps. The rooms light themselves: the sun and the sky do
// not get in, so the light of the lamps and the shade of the corners are worked out once, into the colors

const Textures: Record<Exclude<SurfaceName, 'plain' | 'glass' | 'bright'>, string> = {
	wall: 'base/textures/surface/plaster_1024_c.webp',
	wood: 'base/textures/surface/wood_strips_1024_c.webp',
	tile: 'base/textures/surface/floor_tile_1024_c.webp'
};
const Parts = 'styles/taiwan/lowpoly/house_parts/';
const ModelFiles: Record<keyof RoomModels, string> = {
	skirting: `${Parts}interior/skirting.glb`,
	doorFrame: `${Parts}interior/door_frame.glb`,
	window: `${Parts}windows/window_half.glb`,
	lamp: 'styles/modern/realistic/lighting/tube_lamp.glb',
	stairs: `${Parts}interior/stairs.glb`,
	stairRail: `${Parts}interior/stair_rail.glb`,
	floorRail: `${Parts}interior/floor_rail.glb`,
	railPost: `${Parts}interior/rail_post.glb`
};
/** A library that did not answer is asked again after this long */
const RetrySeconds = 30;

interface Library {
	models: RoomModels;
	textures: Record<string, any>;
}

async function loadTexture(path: string): Promise<any> {
	const bitmap = await createImageBitmap(new Blob([await ModelLibrary.loadNewest(path)]));
	const texture = new THREE.Texture(bitmap);

	texture.colorSpace = THREE.SRGBColorSpace;
	texture.flipY = false;
	texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
	texture.minFilter = THREE.LinearMipmapLinearFilter;
	texture.generateMipmaps = true;
	texture.anisotropy = 4;
	texture.needsUpdate = true;

	return texture;
}

async function loadLibrary(): Promise<Library> {
	const load = async <T>(files: Record<string, string>, one: (path: string) => Promise<T>): Promise<Record<string, T>> => (
		Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, path]) => [name, await one(path)])))
	);
	const [models, textures] = await Promise.all([
		load<GLBGeometry>(ModelFiles, async path => parseGLB(await ModelLibrary.loadNewest(path))),
		load<any>(Textures, loadTexture)
	]);

	return {models: models as unknown as RoomModels, textures};
}

export default function createInteriors(context: ThreeContext): ThreePart {
	const {systemManager, view} = context;
	const groups: Map<Tile, {group: any; meshes: any[]; count: number}> = new Map();
	let library: Library = null;
	let materials: Record<SurfaceName, any> = null;
	let isLoading = false;
	let wait = 0;

	function createMaterials(textures: Record<string, any>): Record<SurfaceName, any> {
		const make = (map?: any): any => new THREE.MeshBasicNodeMaterial({map: map ?? null, vertexColors: true});

		return {wall: make(textures.wall), wood: make(textures.wood), tile: make(textures.tile), plain: make(), glass: make(), bright: make()};
	}

	function load(): void {
		isLoading = true;

		loadLibrary().then(loaded => {
			materials = createMaterials(loaded.textures);
			library = loaded;
		}).catch(e => {
			console.warn('Rooms stay plain', e);
			wait = RetrySeconds;
		}).finally(() => isLoading = false);
	}

	function createMesh({position, uv, color}: Surface, material: any): any {
		const geometry = new THREE.BufferGeometry();

		geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
		geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));

		const mesh = new THREE.Mesh(geometry, material);

		mesh.matrixAutoUpdate = false;

		return mesh;
	}

	function clear(entry: {group: any; meshes: any[]}): void {
		for (const mesh of entry.meshes) {
			entry.group.remove(mesh);
			mesh.geometry.dispose();
		}

		entry.meshes = [];
	}

	function addRooms(group: any, shells: RoomShell[]): any[] {
		return (Object.entries(buildRoom(shells, library.models)) as [SurfaceName, Surface][])
			.filter(([, surface]) => surface.position.length)
			.map(([name, surface]) => {
				const mesh = createMesh(surface, materials[name]);

				group.add(mesh);
				mesh.updateMatrixWorld(true);

				return mesh;
			});
	}

	function rebuild(tile: Tile, entry: {group: any; meshes: any[]; count: number}): void {
		clear(entry);
		entry.count = tile.interiors.length;
		entry.meshes = addRooms(entry.group, tile.interiors.flatMap(({house, shell}) => (
			house ? getStoreyShells(house, 0) : shell ?? []
		)));
	}

	const upstairs = new Upstairs(
		(tile, shells) => groups.has(tile) ? addRooms(groups.get(tile).group, shells) : [],
		(tile, meshes) => groups.has(tile) && clear({group: groups.get(tile).group, meshes})
	);

	return {
		addTile(tile: Tile, group: any): void {
			groups.set(tile, {group, meshes: [], count: 0});
		},
		removeTile(tile: Tile): void {
			const entry = groups.get(tile);

			upstairs.removeTile(tile);

			if (entry) {
				clear(entry);
				groups.delete(tile);
			}
		},
		update(deltaTime: number): void {
			wait -= deltaTime;

			if (library) {
				const night = Math.min(1, Math.max(0, view.windowLight.value));

				// Under lamps it is warmer and a little darker than by day; the windows show the sky
				for (const name of ['wall', 'wood', 'tile', 'plain'] as const) {
					materials[name].color.setRGB(1 - 0.2 * night, 1 - 0.28 * night, 1 - 0.42 * night);
				}

				materials.glass.color.setRGB(1 - 0.97 * night, 1 - 0.96 * night, 1 - 0.92 * night);
			}

			for (const tile of systemManager.getSystem(SceneSystem).objects.tiles) {
				const entry = groups.get(tile);

				if (!entry || tile.interiors.length === entry.count) {
					continue;
				}

				if (library) {
					rebuild(tile, entry);
				} else if (!isLoading && wait <= 0) {
					load();
				}
			}

			if (library) {
				const {objects} = systemManager.getSystem(SceneSystem);
				const {position} = objects.camera;

				upstairs.update(objects.tiles, position.x, position.z);
				setRoom(view.room, objects.tiles, position, context.pivot);
			}
		}
	};
}
