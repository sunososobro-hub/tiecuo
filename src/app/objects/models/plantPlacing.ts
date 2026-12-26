import plants from "~/app/objects/models/plantList";
import {getTreeTextureScaling} from "~/lib/tile-processing/tile3d/utils";

// Which plant of objects/models/plantList.ts stands for an instance of the map tiles, how large, and in how much detail

export type PlantSource = 'tree' | 'shrubbery' | 'flowerPot';
export type PlantGroup = 'tree' | 'bush' | 'pot';

export const PlantSources: readonly string[] = ['tree', 'shrubbery', 'flowerPot'];

/** How far each level of detail is drawn, in metres: near, middle, far (pots have no far one). Trees become flat pictures beyond the last */
export const PlantDistances: Record<PlantGroup, number[]> = {
	tree: [30, 130, 500],
	bush: [20, 60, 250],
	pot: [18, 100]
};

/** Below this the shrubbery instances are the weeds between houses, above it the plants of a mapped shrubbery */
const WeedScale = 0.5;
/** Metres across the old shrub cluster, which the sizes of the tiles are meant for */
const ClusterWidth = 7.4;
/** Where the plants of a mapped shrubbery stand around its point, in metres */
const Cluster: [number, number][] = [[-2.3, 0.2], [0.2, -0.3], [2.4, 0.3]];
const PotScale = 0.9;

export const getPlantGroup = (kind: string): PlantGroup =>
	kind.startsWith('pots/') ? 'pot' : (plants.trees.some(list => list.includes(kind)) ? 'tree' : 'bush');

export const getPlantKinds = (): string[] =>
	Array.from(new Set([...plants.trees.flat(), ...plants.shrubs, ...plants.weeds, ...plants.pots]));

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
		const kind = pick(plants.trees[textureId] ?? plants.trees[0], rawX, rawZ);
		const height = scale / (getTreeTextureScaling(textureId) ?? 1);

		out(kind).push(x, y, z, height / size(kind).height, rotation);
		return;
	}

	if (source === 'flowerPot') {
		out(pick(plants.pots, rawX, rawZ)).push(x, y, z, scale * PotScale, rotation);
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
