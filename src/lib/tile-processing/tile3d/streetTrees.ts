import {getTreeTextureScaling, StreetTreePicture} from "~/lib/tile-processing/tile3d/utils";
import type Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import type VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import type VectorNode from "~/lib/tile-processing/vector/features/VectorNode";

// Which trees of a tile stand along a road (#1301): those get the tree of the sidewalks instead of one of the woods. The map has no word for
// it, so the distance to the nearest road decides, in all of Taiwan alike. What the map says about a tree itself comes first

/** `streetTrees` of config.json. Everything in meters */
export interface StreetTreeRules {
	/** From the edge of the road to the trunk, at most. The roads are only known to about 6 m away */
	toRoad: number;
	/** Trees on ground that rises more than this per meter belong to the hill */
	steepest: number;
	/** From the smallest to the largest */
	height: number[];
	/** Half the width of the crown, per meter of height */
	crown: number;
	/** Beside a wall a tree is smaller, so that the crown stays outside, but not below this: people walk under it */
	lowest: number;
}

interface Places {
	map: {nodes: VectorNode[]; areas: VectorArea[]};
	/** Meters in, meters out: `RoadSpace` of mapmoor */
	space: {gap: (x: number, z: number) => number};
	/** Map units to a meter */
	scale: number;
	/** x, z pairs in map units in, meters out */
	getHeights: (positions: Float64Array) => Promise<Float64Array>;
	rules: StreetTreeRules;
}

type Ring = {points: [number, number][]; box: [number, number, number, number]};

/** Trees there are not of the street, however near it is */
const Planted = ['forest', 'garden'];
const SlopeStep = 4;

const toRings = (areas: VectorArea[], types: string[]): Ring[] => areas.filter(({descriptor}) => types.includes(descriptor.type))
	.flatMap(({rings}) => rings.map(({nodes}) => {
		const points = nodes.map(({x, y}): [number, number] => [x, y]);
		const [xs, zs] = [points.map(p => p[0]), points.map(p => p[1])];

		return {points, box: <Ring['box']>[Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]};
	}));

const isNear = ({box: [x0, z0, x1, z1]}: Ring, x: number, z: number, reach: number): boolean =>
	x > x0 - reach && x < x1 + reach && z > z0 - reach && z < z1 + reach;

/** Holes count as outside: asked of all rings of the areas together */
function isInside(rings: Ring[], x: number, z: number): boolean {
	let inside = false;

	for (const {points} of rings.filter(ring => isNear(ring, x, z, 0))) {
		for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
			const [[xi, zi], [xj, zj]] = [points[i], points[j]];

			if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) {
				inside = !inside;
			}
		}
	}

	return inside;
}

/** To the nearest line of the rings, or `reach` when there is none within it */
function getGap(rings: Ring[], x: number, z: number, reach: number): number {
	let gap = reach;

	for (const {points} of rings.filter(ring => isNear(ring, x, z, reach))) {
		for (let i = 1; i < points.length; i++) {
			const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
			const [dx, dz] = [bx - ax, bz - az];
			const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

			gap = Math.min(gap, Math.hypot(ax + dx * t - x, az + dz * t - z));
		}
	}

	return gap;
}

/**
 * The trees the map says something about: how high they are, or of what kind. They stay as they are.
 * To be asked before anything is moved: a tree is known by where the map has it
 */
export function getDescribedTrees(instances: Tile3DInstance[], nodes: VectorNode[]): Set<Tile3DInstance> {
	const described = new Set(nodes
		.filter(({descriptor}) => descriptor?.type === 'tree' && (
			descriptor.height !== undefined || (descriptor.treeType ?? 'genericBroadleaved') !== 'genericBroadleaved'
		))
		.map(({x, y}) => `${x},${y}`));

	return new Set(instances.filter(({instanceType, x, z}) => instanceType === 'tree' && described.has(`${x},${z}`)));
}

/** Changes the trees along the roads, where they stand in the end: picture and height */
export default async function markStreetTrees(
	instances: Tile3DInstance[], described: Set<Tile3DInstance>, {map, space, scale, getHeights, rules}: Places
): Promise<void> {
	const planted = toRings(map.areas, Planted);
	const beside = instances.filter(instance => instance.instanceType === 'tree' && !described.has(instance) &&
		space.gap(instance.x / scale, instance.z / scale) <= rules.toRoad && !isInside(planted, instance.x, instance.z));

	if (beside.length === 0) {
		return;
	}

	const step = SlopeStep * scale;
	const heights = await getHeights(new Float64Array(beside.flatMap(({x, z}) => [x + step, z, x - step, z, x, z + step, x, z - step])));
	const walls = toRings(map.areas, ['building', 'buildingPart']);

	beside.forEach((tree, i) => {
		const [north, south, east, west] = heights.subarray(i * 4, i * 4 + 4);

		if (Math.hypot(north - south, east - west) / (2 * SlopeStep) > rules.steepest) {
			return;
		}

		const [least, most] = rules.height;
		// the same every time for the same place
		const wanted = least + (most - least) * (Math.floor(Math.abs(tree.x * 31 + tree.z * 17)) % 100 / 99);
		const room = getGap(walls, tree.x, tree.z, wanted * rules.crown * scale) / scale;

		tree.textureId = StreetTreePicture;
		tree.scale = Math.max(rules.lowest, Math.min(wanted, room / rules.crown)) * getTreeTextureScaling(StreetTreePicture) * scale;
	});
}
