import * as THREE from 'three/webgpu';
import letGo from "~/app/three/letGo";
import ModelLibrary from "~/app/world/ModelLibrary";
import openLibraryPicture from "~/app/world/libraryPicture";
import {device, Limits} from "~/app/device";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import SceneSystem from "~/app/systems/SceneSystem";
import type Tile from "~/app/objects/Tile";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {RoomLight} from "~/app/three/homeLamp";
import Upstairs, {setRoom} from "~/app/three/upstairs";
import getStoreyShells from "~/app/world/interiors/houseShells";
import buildRoom, {joinSurfaces, RoomModels, PackedRoom, Surface, SurfaceName} from "~/app/three/roomMesh";
import planChunks, {Chunk} from "~/app/three/roomChunks";
import type {RoomShell} from "~/app/world/interiors/roomShell";
import type {OpenedBuilding} from "~/app/world/interiors/openBuilding";
import type {House} from "~/app/world/interiors/housePlan";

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
/** Many rooms are one mesh for each material, and a street of doors opens at once: milliseconds between two times that they are put together */
const ShowEvery = 700;
/** Meters. Of a room farther away one sees a doorway a few pixels wide, and that still shows the plain walls of the opened house */
const SeenFrom = 80;

interface RoomChunk extends Chunk<RoomShell> {
	meshes: any[];
	/** Around its floors, in the coordinates of the tile */
	circle: {x: number; z: number; radius: number};
}

function getCircle(rooms: RoomShell[]): RoomChunk['circle'] {
	const points = rooms.flatMap(({floor}) => floor.flat());
	const [xs, zs] = [points.map(p => p[0]), points.map(p => p[1])];
	const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];

	return {x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, radius: Math.hypot(maxX - minX, maxZ - minZ) / 2};
}

interface Rooms {
	group: any;
	chunks: RoomChunk[];
	/** What the meshes show */
	shells: RoomShell[];
	isBuilding: boolean;
}

interface Library {
	models: RoomModels;
	textures: Record<string, any>;
}

async function loadTexture(path: string): Promise<any> {
	const bitmap = await openLibraryPicture(path, Limits[device].modelPicture);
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
	const groups: Map<Tile, Rooms> = new Map();
	/** A room never changes: its light is worked out once, however many doors open beside it (#365) */
	const built: WeakMap<RoomShell, PackedRoom> = new WeakMap();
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

		loadLibrary().then(async loaded => {
			const made = createMaterials(loaded.textures);

			await prepareMaterials(made);
			materials = made;
			library = loaded;
		}).catch(e => {
			console.warn('Rooms stay plain', e);
			wait = RetrySeconds;
		}).finally(() => isLoading = false);
	}

	function createMesh({position, uv, color}: Record<keyof Surface, Float32Array>, material: any): any {
		const geometry = new THREE.BufferGeometry();

		geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
		geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
		geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));

		const mesh = new THREE.Mesh(geometry, material);

		mesh.matrixAutoUpdate = false;

		return mesh;
	}

	/** Their shaders, before the first door opens */
	async function prepareMaterials(made: Record<SurfaceName, any>): Promise<void> {
		const samples = new THREE.Group();

		for (const material of Object.values(made)) {
			samples.add(createMesh({position: new Float32Array(9), uv: new Float32Array(6), color: new Float32Array(9)}, material));
		}

		await context.warmup.prepare(samples);
		samples.children.forEach(letGo);
	}

	function clear(group: any, meshes: any[]): void {
		for (const mesh of meshes) {
			group.remove(mesh);
			letGo(mesh);
		}
	}

	/** Asked in every frame, and the same house has to give the same shells */
	const groundShells: WeakMap<House, RoomShell[]> = new WeakMap();

	function getGroundShells({house, shell}: OpenedBuilding): RoomShell[] {
		if (!house) {
			return shell ? [shell] : [];
		}

		if (!groundShells.has(house)) {
			groundShells.set(house, getStoreyShells(house, 0));
		}

		return groundShells.get(house);
	}

	const getShells = (tile: Tile): RoomShell[] => tile.interiors.flatMap(getGroundShells);
	const isShown = (shells: RoomShell[], entry: Rooms): boolean => (
		shells.length === entry.shells.length && shells.every((shell, i) => shell === entry.shells[i])
	);

	/** Of the rooms that are not worked out yet the one nearest to the camera */
	function getNext(tile: Tile): RoomShell {
		const {x, z} = systemManager.getSystem(SceneSystem).objects.camera.position;
		const getDistance = ({floor: [[[fx, fz]]]}: RoomShell): number => Math.hypot(tile.position.x + fx - x, tile.position.z + fz - z);

		return getShells(tile).filter(shell => !built.has(shell)).sort((a, b) => getDistance(a) - getDistance(b))[0];
	}

	function addRooms(group: any, rooms: PackedRoom[]): any[] {
		const meshes: any[] = [];

		for (const name of Object.keys(materials) as SurfaceName[]) {
			const surface = joinSurfaces(rooms, name);

			if (surface.position.length) {
				const mesh = createMesh(surface, materials[name]);

				group.add(mesh);
				mesh.updateMatrixWorld(true);
				meshes.push(mesh);
			}
		}

		return meshes;
	}

	const countCorners = (shell: RoomShell): number => (
		Object.values(built.get(shell)).reduce((sum, {position}) => sum + position.length / 3, 0)
	);

	/** A chunk at a time. The old ones go when all of their rooms are in new ones, so that no room is missing for a frame */
	function *show(entry: Rooms, shells: RoomShell[]): Generator<void> {
		const {gone, made} = planChunks(entry.chunks, shells, countCorners);

		entry.shells = shells;

		for (const [i, chunk] of made.entries()) {
			if (i > 0) {
				yield;
			}

			entry.chunks.push({
				...chunk,
				circle: getCircle(chunk.rooms),
				meshes: addRooms(entry.group, chunk.rooms.map(shell => built.get(shell)))
			});
		}

		gone.forEach(({meshes}) => clear(entry.group, meshes));
		entry.chunks = entry.chunks.filter(chunk => !gone.includes(chunk));
	}

	function hideFar(x: number, z: number): void {
		for (const [{position}, {chunks}] of groups) {
			for (const {circle, meshes} of chunks) {
				const isSeen = Math.hypot(position.x + circle.x - x, position.z + circle.z - z) < circle.radius + SeenFrom;

				meshes.forEach(mesh => mesh.visible = isSeen);
			}
		}
	}

	/** Among the work of the frames, one room after the other. More doors may open meanwhile */
	function *rebuild(tile: Tile, entry: Rooms): Generator<void> {
		let shownAt = -Infinity;

		for (let shell = getNext(tile); shell; shell = getNext(tile)) {
			built.set(shell, yield* buildRoom(shell, library.models));

			if (performance.now() - shownAt > ShowEvery) {
				yield;
				yield* show(entry, getShells(tile).filter(s => built.has(s)));
				shownAt = performance.now();
			}

			yield;
		}

		// a door may have opened during the last step
		yield* show(entry, getShells(tile).filter(s => built.has(s)));
		entry.isBuilding = false;
	}

	/** The floors above, one room after the other too. They are put into the picture floor by floor */
	const upstairs = new Upstairs({
		build: (key, tile, shells, done) => context.work.add(function *(): Generator<void> {
			const rooms: PackedRoom[] = [];

			for (const shell of shells) {
				rooms.push(yield* buildRoom(shell, library.models));
				yield;
			}

			done(addRooms(groups.get(tile).group, rooms));
		}, {key}),
		drop: key => context.work.drop(key),
		remove: (tile, meshes) => clear(groups.get(tile).group, meshes)
	});

	return {
		addTile(tile: Tile, group: any): void {
			groups.set(tile, {group, chunks: [], shells: [], isBuilding: false});
		},
		removeTile(tile: Tile): void {
			const entry = groups.get(tile);

			if (entry) {
				upstairs.removeTile(tile);
				context.work.drop(entry);
				entry.chunks.forEach(({meshes}) => clear(entry.group, meshes));
				groups.delete(tile);
			}
		},
		update(deltaTime: number): void {
			wait -= deltaTime;

			if (library) {
				const night = Math.min(1, Math.max(0, view.windowLight.value));

				// Under lamps it is warmer and a little darker than by day; the windows show the sky
				for (const name of ['wall', 'wood', 'tile', 'plain'] as const) {
					materials[name].color.setRGB(1 - 0.2 * night, 1 - 0.28 * night, 1 - 0.42 * night).multiplyScalar(RoomLight.share);
				}

				materials.glass.color.setRGB(1 - 0.97 * night, 1 - 0.96 * night, 1 - 0.92 * night);
			}

			for (const tile of systemManager.getSystem(SceneSystem).objects.tiles) {
				const entry = groups.get(tile);

				if (!entry || entry.isBuilding || isShown(getShells(tile), entry)) {
					continue;
				}

				if (library) {
					entry.isBuilding = true;
					context.work.add(() => rebuild(tile, entry), {key: entry});
				} else if (!isLoading && wait <= 0) {
					load();
				}
			}

			if (library) {
				const {objects} = systemManager.getSystem(SceneSystem);
				const {position} = objects.camera;

				upstairs.update(objects.tiles.filter(tile => groups.has(tile)), position.x, position.y, position.z);
				setRoom(view.room, objects.tiles, position, context.pivot);
				hideFar(position.x, position.z);
			}
		}
	};
}
