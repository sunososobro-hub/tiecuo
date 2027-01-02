import plants from "~/app/objects/models/plantList";
import {ConiferPicture, getTreeTextureScaling, RoundStreetTreePicture, StreetTreePicture} from "~/lib/tile-processing/tile3d/utils";

// Which plant of objects/models/plantList.ts stands for an instance of the map tiles, how large, and in how much detail

export type FarmSource = keyof typeof plants.farm;
export type PlantSource = 'tree' | 'shrubbery' | 'flowerPot' | 'giantTaro' | 'townShrub' | FarmSource;
export type PlantGroup = 'tree' | 'bush' | 'pot' | FarmSource;

/** The plants of each are downloaded together, when the first one is there to be seen */
export const PlantSets: readonly (readonly PlantSource[])[] = [
	['tree', 'shrubbery', 'flowerPot', 'giantTaro'], ['townShrub'], ['betelPalm'], ['rice'], ['acacia'], ['banana']
];
export const PlantSources: readonly string[] = PlantSets.flat();

/** Metres across and high, for the box of a tile before the models are there. Each is as large as the simple model of before */
export const FarmSizes: Record<FarmSource, [width: number, height: number]> = {
	betelPalm: [4.4, 9.9],
	rice: [3.1, 0.7],
	acacia: [6.5, 7.4],
	banana: [3.9, 3.3]
};

/**
 * How far each level of detail is drawn, in metres: near, middle, far (pots have no far one). Trees become flat pictures beyond the last,
 * betel palms and acacias much sooner (flatPlants.ts): the last of theirs is for when those pictures do not come
 */
export const PlantDistances: Record<PlantGroup, number[]> = {
	tree: [30, 130, 500],
	bush: [20, 60, 350],
	pot: [18, 100],
	// a grove has five hundred to the hectare, a paddy a patch every two metres
	betelPalm: [25, 110, 1500],
	rice: [10, 50, 180],
	acacia: [25, 90, 900],
	banana: [20, 60, 700]
};

/** Makes the far pictures as bright as the models they take the place of, which have dark feet and blades in each other's shade */
export const FarTints: Partial<Record<PlantGroup, number>> = {rice: 0.68};

/** Below this the shrubbery instances are the weeds between houses, above it the plants of a mapped shrubbery */
const WeedScale = 0.5;
/** Metres across the old shrub cluster, which the sizes of the tiles are meant for */
const ClusterWidth = 7.4;
/** Where the plants of a mapped shrubbery stand around its point, in metres */
const Cluster: [number, number][] = [[-2.3, 0.2], [0.2, -0.3], [2.4, 0.3]];
const PotScale = 0.9;
/** Metres high: the taro which the sizes of the tiles are meant for */
const TaroHeight = 1.64;

/** The trees that have a picture number of their own (`streetTrees.ts`) */
const TreesOfPicture: Record<number, string[]> = {
	[StreetTreePicture]: plants.streetTrees, [RoundStreetTreePicture]: plants.roundStreetTrees, [ConiferPicture]: plants.conifers
};
const trees = [...plants.trees.flat(), ...Object.values(TreesOfPicture).flat()];

export const isFarmSource = (source: string): source is FarmSource => source in plants.farm;

/** The plants that may stand for a source */
export function getPlantKinds(source: PlantSource): string[] {
	const kinds = {tree: trees, shrubbery: [...plants.shrubs, ...plants.weeds], flowerPot: plants.pots, giantTaro: plants.taros, townShrub: plants.townShrubs, ...plants.farm};

	return Array.from(new Set(kinds[source]));
}

export function getPlantGroup(kind: string): PlantGroup {
	const farm = (Object.keys(plants.farm) as FarmSource[]).find(source => plants.farm[source].includes(kind));

	return farm ?? (kind.startsWith('pots/') ? 'pot' : (trees.includes(kind) ? 'tree' : 'bush'));
}

function pick<T>(list: T[], x: number, z: number): T {
	return list[Math.abs(Math.round(x * 7.3) * 31 + Math.round(z * 5.1) * 17) % list.length];
}

/**
 * Adds x, y, z, scale, rotation of the plants that one instance stands for to the list of their kind.
 * `rawX` and `rawZ` say where it is within its tile: the choice of plant must not change when the origin moves
 * @param size width and height in metres of the model of a kind
 */
export function placePlant(
	source: PlantSource,
	instance: ArrayLike<number>,
	rawX: number,
	rawZ: number,
	size: (kind: string) => {width: number; height: number},
	out: (kind: string) => number[]
): void {
	const [x, y, z, scale, rotation] = [instance[0], instance[1], instance[2], instance[3], instance[4]];

	if (source === 'tree') {
		const textureId = instance[5];
		const kind = pick(TreesOfPicture[textureId] ?? plants.trees[textureId] ?? plants.trees[0], rawX, rawZ);
		const height = scale / (getTreeTextureScaling(textureId) ?? 1);

		out(kind).push(x, y, z, height / size(kind).height, rotation);
		return;
	}

	if (source === 'flowerPot') {
		out(pick(plants.pots, rawX, rawZ)).push(x, y, z, scale * PotScale, rotation);
		return;
	}

	if (source === 'giantTaro') {
		const kind = pick(plants.taros, rawX, rawZ);

		out(kind).push(x, y, z, scale * TaroHeight / size(kind).height, rotation);
		return;
	}

	if (source === 'townShrub') {
		const kind = pick(plants.townShrubs, rawX, rawZ);

		out(kind).push(x, y, z, scale * ClusterWidth / size(kind).width, rotation);
		return;
	}

	if (isFarmSource(source)) {
		out(pick(plants.farm[source], rawX, rawZ)).push(x, y, z, scale, rotation);
		return;
	}

	if (scale < WeedScale) {
		const kind = pick(plants.weeds, rawX, rawZ);

		out(kind).push(x, y, z, scale * ClusterWidth / size(kind).width, rotation);
		return;
	}

	const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];

	Cluster.forEach(([dx, dz], i) => {
		const kind = pick(plants.shrubs, rawX + dx, rawZ + dz);

		out(kind).push(
			x + (dx * cos - dz * sin) * scale, y, z + (dx * sin + dz * cos) * scale,
			scale * [0.8, 1, 0.7][i], rotation + i * 2.4
		);
	});
}

/** 0 near, 1 middle, 2 far; -1 beyond the last */
export function getPlantLevel(distance: number, distances: number[]): number {
	return distances.findIndex(limit => distance < limit);
}
