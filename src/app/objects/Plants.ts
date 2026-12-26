import plants from "~/app/objects/models/plantList";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import {linearToSRGB} from "~/app/objects/models/ModelPalette";
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import Tile from "~/app/objects/Tile";
import AABB3D from "~/lib/math/AABB3D";
import Vec2 from "~/lib/math/Vec2";
import Vec3 from "~/lib/math/Vec3";
import Config from "~/app/Config";
import {
	getPlantGroup, getPlantKinds, getPlantLevel, placePlant, PlantDistances, PlantGroup, PlantSource
} from "~/app/objects/models/plantPlacing";

const Suffixes = ['', '_mid', '_far'];

/** A file of the list, from R2; the copy bundled by tools/plants.mjs when that cannot be reached */
export async function loadPlantFile(path: string): Promise<ArrayBuffer> {
	try {
		return await ModelLibrary.loadRemote(path, plants.ref);
	} catch (e) {
		console.warn(`Using the bundled copy of ${path}`, e);
	}

	const response = await fetch(`/models/plants/${path.slice(plants.root.length)}`);

	if (!response.ok) {
		throw new Error(`${path}: ${response.status}`);
	}

	return response.arrayBuffer();
}
/** Phones show less of every level of detail and half the picture */
const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;

interface Kind {
	group: PlantGroup;
	width: number;
	height: number;
	levels: GenericInstancedObject[];
}

/** The instances of one tile, sorted by the plant that stands for them */
interface Sorted {
	originX: number;
	originZ: number;
	kinds: Map<string, Float32Array>;
}

/** A tile and its instances of one source, x y z scale rotation (and the tree picture) */
export type TileInstances = [Tile, Float32Array];

/**
 * Trees, shrubs, weeds and flower pots as the models listed in objects/models/plantList.ts: change a name or the commit
 * there and every one on the map is replaced
 */
export default class Plants {
	private readonly kinds: Map<string, Kind> = new Map();
	private readonly sorted: WeakMap<Float32Array, Sorted> = new WeakMap();
	private readonly reach: number = isPhone() ? 0.65 : 1;

	public static async load(): Promise<Plants> {
		const result = new Plants();
		const pictures: Map<string, Promise<ImageBitmap>> = new Map();

		const getPicture = (path: string): Promise<ImageBitmap> => {
			if (!pictures.has(path)) {
				pictures.set(path, loadPlantFile(path).then(async bytes => {
					const blob = new Blob([bytes], {type: 'image/webp'});
					const image = await createImageBitmap(blob, {premultiplyAlpha: 'none'});

					return isPhone() ? createImageBitmap(blob, {
						premultiplyAlpha: 'none', resizeWidth: image.width / 2, resizeHeight: image.height / 2,
						resizeQuality: 'high'
					}) : image;
				}));
			}

			return pictures.get(path);
		};

		await Promise.all(getPlantKinds().map(async name => {
			const group = getPlantGroup(name);
			const kind: Kind = {group, width: 1, height: 1, levels: []};

			kind.levels = await Promise.all(PlantDistances[group].map(async (_, level) => {
				const path = `${plants.root}${name}${Suffixes[level]}.glb`;
				const {position, normal, color, uv, indices, parts} =
					parseGLB(await loadPlantFile(path));
				const box = new AABB3D();

				for (let i = 0; i < position.length; i += 3) {
					box.includePoint(new Vec3(position[i], position[i + 1], position[i + 2]));
				}

				if (level === 0) {
					kind.width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
					kind.height = box.max.y;
				}

				const object = new GenericInstancedObject({
					position, normal, uv, indices, color: color.map(linearToSRGB), boundingBox: box
				});

				object.picture = await getPicture(
					new URL(parts[0].imageURI, `file:///${path}`).pathname.slice(1)
				);
				object.foliage = level === 2 ? 2 : 1;
				object.castsShadow = group === 'tree';

				return object;
			}));

			result.kinds.set(name, kind);
		}));

		return result;
	}

	public getObjects(): [string, GenericInstancedObject][] {
		return Array.from(this.kinds).flatMap(([name, {levels}]) => levels.map(
			(object, level): [string, GenericInstancedObject] => [`plant:${name}${Suffixes[level]}`, object]
		));
	}

	/**
	 * Draws the instances of one source. Returns those of trees that are too far for a model and stay flat pictures.
	 * Shadows are cast by the middle model at the finest
	 */
	public place(
		source: PlantSource, tiles: TileInstances[], eye: Vec3, origin: Vec2, isShadow: boolean
	): Float32Array {
		const stride = source === 'tree' ? 6 : 5;
		const tileRadius = Config.TileSize * Math.SQRT1_2 + 20;
		const collected: Map<string, (Float32Array | number[])[]> = new Map();
		const beyond: (Float32Array | number[])[] = [];

		const add = (name: string, level: number, values: Float32Array | number[]): void => {
			const key = level + name;

			if (!collected.has(key)) {
				collected.set(key, []);
			}

			collected.get(key).push(values);
		};
		const levelOf = (distance: number, group: PlantGroup): number => {
			const level = getPlantLevel(distance / this.reach, PlantDistances[group]);

			return isShadow && level === 0 ? 1 : level;
		};
		const distanceTo = (values: Float32Array, i: number): number => Math.hypot(
			values[i] + origin.x - eye.x, values[i + 1] - eye.y, values[i + 2] + origin.y - eye.z
		);
		const main = source === 'tree' ? 'tree' : (source === 'flowerPot' ? 'pot' : 'bush');

		for (const [tile, buffer] of tiles) {
			const from = Math.max(0, tile.distanceToCamera - tileRadius);
			const to = Math.hypot(tile.distanceToCamera + tileRadius, eye.y);
			const last = PlantDistances[main][PlantDistances[main].length - 1] * this.reach;

			if (from >= last) {
				beyond.push(buffer);
				continue;
			}

			if (to >= last) {
				const far: number[] = [];

				for (let i = 0; i < buffer.length; i += stride) {
					if (distanceTo(buffer, i) >= last) {
						for (let k = 0; k < stride; k++) {
							far.push(buffer[i + k]);
						}
					}
				}

				beyond.push(far);
			}

			for (const [name, values] of this.sort(source, tile, buffer, origin)) {
				const group = this.kinds.get(name).group;
				const near = levelOf(from, group);

				if (near === levelOf(to, group)) {
					if (near !== -1) {
						add(name, near, values);
					}

					continue;
				}

				const picked: number[][] = [[], [], []];

				for (let i = 0; i < values.length; i += 5) {
					const level = levelOf(distanceTo(values, i), group);

					if (level !== -1) {
						picked[level].push(values[i], values[i + 1], values[i + 2], values[i + 3], values[i + 4]);
					}
				}

				picked.forEach((list, level) => list.length > 0 && add(name, level, list));
			}
		}

		const merge = (lists: (Float32Array | number[])[]): Float32Array => {
			const result = new Float32Array(lists.reduce((n, list) => n + list.length, 0));

			lists.reduce((offset, list) => {
				result.set(list, offset);
				return offset + list.length;
			}, 0);

			return result;
		};

		for (const [name, {group, levels}] of this.kinds) {
			if (!isOfSource(source, name, group)) {
				continue;
			}

			levels.forEach((object, level) => {
				object.position.set(origin.x, 0, origin.y);
				object.updateMatrix();
				object.updateMatrixWorld();
				object.setInstancesInterleavedBuffer(merge(collected.get(level + name) ?? []));
			});
		}

		return source === 'tree' ? merge(beyond) : new Float32Array(0);
	}

	private sort(
		source: PlantSource, tile: Tile, buffer: Float32Array, origin: Vec2
	): Map<string, Float32Array> {
		const cached = this.sorted.get(buffer);

		// The buffer of a tile is rewritten in place when the origin moves
		if (cached && cached.originX === origin.x && cached.originZ === origin.y) {
			return cached.kinds;
		}

		const lists: Map<string, number[]> = new Map();
		const stride = source === 'tree' ? 6 : 5;
		const out = (name: string): number[] => {
			if (!lists.has(name)) {
				lists.set(name, []);
			}

			return lists.get(name);
		};

		for (let i = 0; i < buffer.length; i += stride) {
			placePlant(
				source, buffer.subarray(i, i + stride),
				buffer[i] + origin.x - tile.position.x, buffer[i + 2] + origin.y - tile.position.z,
				name => this.kinds.get(name), out
			);
		}

		const kinds = new Map(Array.from(lists, ([name, values]) => [name, new Float32Array(values)]));

		this.sorted.set(buffer, {originX: origin.x, originZ: origin.y, kinds});

		return kinds;
	}
}

/** Weeds and shrubs are both of shrubbery */
function isOfSource(source: PlantSource, name: string, group: PlantGroup): boolean {
	return source === 'tree' ? group === 'tree' : (source === 'flowerPot' ? group === 'pot' : group === 'bush');
}
