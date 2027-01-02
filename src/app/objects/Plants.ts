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
import {device, Limits} from "~/app/device";
import openLibraryPicture from "~/app/world/libraryPicture";
import {
	FarTints, getPlantGroup, getPlantKinds, getPlantLevel, isFarmSource, placePlant, PlantDistances, PlantGroup, PlantSource
} from "~/app/objects/models/plantPlacing";

const Suffixes = ['', '_mid', '_far'];
/** Pictures crossing each other, by the name of their material: how many lie side by side in the one sheet with all of them */
const FarSheets: Record<string, number> = {ForestFar: 8, FarmFar: 4, GardenFar: 8};
/** Added to the place in the picture, down, for a sheet of four across: how the shader knows them (createFoliage in three/materials.ts) */
const FourAcross = 2;

/** Phones show less of every level of detail and half the picture of the pots */
const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;
const PhonePotPicture = 512;

const Far = 2;

/**
 * How many levels of detail of a tree throw their shadows as one, in the shape of the last of them: every shadow map draws each thing that is
 * in it once more. The far ones of the large trees are crossed pictures and have their own, with a tenth of the triangles
 */
const getShaded = (name: string): number => plants.streetTrees.includes(name) ? 3 : 2;

interface Kind {
	group: PlantGroup;
	width: number;
	height: number;
	levels: GenericInstancedObject[];
	/** Trees only, null for those of `farLike`: throws the shadows of the nearest levels (`getShaded`) all at once */
	shade: GenericInstancedObject;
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
 * Trees, shrubs, weeds, flower pots and what grows on farms as the models listed in objects/models/plantList.ts: change a name there and
 * every one on the map is replaced
 */
export default class Plants {
	private readonly kinds: Map<string, Kind> = new Map();
	private readonly sorted: WeakMap<Float32Array, Sorted> = new WeakMap();
	private readonly reach: number = isPhone() ? 0.65 : 1;

	/** Only the plants of these sources */
	public static async load(sources: readonly PlantSource[]): Promise<Plants> {
		const result = new Plants();
		const wanted = new Map(sources.flatMap(source => getPlantKinds(source).map((name): [string, PlantSource] => [name, source])));

		await Promise.all(Array.from(wanted, async ([name, source]) => {
			const group = getPlantGroup(name);
			const kind: Kind = {group, width: 1, height: 1, levels: [], shade: null};

			kind.levels = await Promise.all(PlantDistances[group].slice(0, plants.farLike[name] ? Far : undefined).map(async (_, level) => {
				const path = `${plants.root}${name}${Suffixes[level]}.glb`;
				const {position, normal, color, uv, indices, parts} =
					parseGLB(await ModelLibrary.loadRemote(path));
				const box = new AABB3D();

				for (let i = 0; i < position.length; i += 3) {
					box.includePoint(new Vec3(position[i], position[i + 1], position[i + 2]));
				}

				const across = FarSheets[parts[0].name];

				if (across === 4) {
					for (let i = 1; i < uv.length; i += 2) {
						uv[i] += FourAcross;
					}
				}

				if (level === 0) {
					kind.width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
					kind.height = box.max.y;
				}

				const tint = across ? FarTints[group] ?? 1 : 1;
				const object = new GenericInstancedObject({
					position, normal, uv, indices, color: color.map(value => linearToSRGB(value * tint)), boundingBox: box
				});

				// the woods draw with the same leaves (three/plantAssets.ts): asked for in the same size they are one picture
				object.picture = await openLibraryPicture(
					new URL(parts[0].imageURI, `file:///${path}`).pathname.slice(1),
					group === 'pot' && isPhone() ? PhonePotPicture : Limits[device].leafPicture
				);
				// The far ones are pictures crossing each other, but for a tree with a far model of its own
				object.foliage = across ? 2 : 1;
				// As high as a person: without a shadow it would float. Rice stands too close for that
				object.castsShadow = group === 'tree' && level >= getShaded(name) || source === 'giantTaro' || isFarmSource(source) && source !== 'rice';
				object.standsFor = source;

				return object;
			}));

			if (group === 'tree' && !plants.farLike[name]) {
				const {model, picture, foliage, standsFor} = kind.levels[getShaded(name) - 1];

				kind.shade = Object.assign(new GenericInstancedObject(model), {picture, foliage, standsFor, isShadowOnly: true});
			}

			result.kinds.set(name, kind);
		}));

		return result;
	}

	public getObjects(): [string, GenericInstancedObject][] {
		return Array.from(this.kinds).flatMap(([name, {levels, shade}]) => [
			...levels.map((object, level): [string, GenericInstancedObject] => [`plant:${name}${Suffixes[level]}`, object]),
			...(shade ? [[`plant:${name} shade`, shade] as [string, GenericInstancedObject]] : [])
		]);
	}

	/**
	 * Draws the instances of one source. Returns those of trees that are too far for a model and stay flat pictures.
	 * Shadows are cast by the middle model at the finest
	 * @param end metres from where on something else stands there (FlatBorder)
	 */
	public place(
		source: PlantSource, tiles: TileInstances[], eye: {x: number; y: number; z: number}, origin: Vec2, isShadow: boolean, end: number = Infinity
	): Float32Array {
		const stride = source === 'tree' ? 6 : 5;
		const tileRadius = Config.TileSize * Math.SQRT1_2 + 20;
		const collected: Map<string, (Float32Array | number[])[]> = new Map();
		const beyond: (Float32Array | number[])[] = [];

		const collect = (key: string, values: Float32Array | number[]): void => {
			if (!collected.has(key)) {
				collected.set(key, []);
			}

			collected.get(key).push(values);
		};
		const add = (name: string, level: number, values: Float32Array | number[]): void => {
			const like = plants.farLike[name];
			const shadeOf = like ?? name;
			const asHigh = like ? values.slice() : values;

			if (like) {
				const ratio = this.kinds.get(name).height / this.kinds.get(like).height;

				for (let i = 3; i < asHigh.length; i += 5) {
					asHigh[i] *= ratio;
				}
			}

			if (level === Far) {
				collect(level + shadeOf, asHigh);
			} else {
				collect(level + name, values);
			}

			if (this.kinds.get(shadeOf).shade && level < getShaded(shadeOf)) {
				collect(`shade ${shadeOf}`, asHigh);
			}
		};
		const levelOf = (distance: number, group: PlantGroup): number => {
			const level = getPlantLevel(distance, limits.get(group));

			return isShadow && level === 0 ? 1 : level;
		};
		const distanceTo = (values: Float32Array, i: number): number => Math.hypot(
			values[i] + origin.x - eye.x, values[i + 1] - eye.y, values[i + 2] + origin.y - eye.z
		);
		const limits = new Map(getPlantKinds(source).map(name => getPlantGroup(name)).map((group): [PlantGroup, number[]] => [
			group, this.getLimits(group).map(limit => Math.min(limit, end))
		]));
		const last = Math.max(...Array.from(limits.values(), list => list[list.length - 1]));

		for (const [tile, buffer] of tiles) {
			const from = Math.max(0, tile.distanceToCamera - tileRadius);
			const to = Math.hypot(tile.distanceToCamera + tileRadius, eye.y);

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

		for (const name of getPlantKinds(source)) {
			const {levels, shade} = this.kinds.get(name);
			const show = (object: GenericInstancedObject, key: string): void => {
				object.position.set(origin.x, 0, origin.y);
				object.updateMatrix();
				object.updateMatrixWorld();
				object.setInstancesInterleavedBuffer(merge(collected.get(key) ?? []));
			};

			levels.forEach((object, level) => show(object, level + name));

			if (shade) {
				show(shade, `shade ${name}`);
			}
		}

		return source === 'tree' ? merge(beyond) : new Float32Array(0);
	}

	/** On a phone each level of detail ends sooner. Groves reach as far as anywhere, or there would be bare land where trees stood */
	private getLimits(group: PlantGroup): number[] {
		const distances = PlantDistances[group];

		return distances.map((distance, i) => isFarmSource(group) && group !== 'rice' && i === distances.length - 1 ? distance : distance * this.reach);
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
