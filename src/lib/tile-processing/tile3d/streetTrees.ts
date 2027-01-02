import {ConiferPicture, getTreeTextureScaling, RoundStreetTreePicture, StreetTreePicture} from "~/lib/tile-processing/tile3d/utils";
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
	/** The rounder tree among them, `share` of all */
	round: {share: number} & Size;
	/** What the map calls a conifer and stands beside a road, or so near a house, is one of a garden */
	conifer: {toHouse: number} & Size;
	/** A mapped shrubbery of no more than so many square meters, so near a house or beside a road, is a clipped one */
	shrub: {largest: number; toHouse: number};
}

/** As those of the other trees */
type Size = Pick<StreetTreeRules, 'height' | 'crown' | 'lowest'>;

interface Places {
	map: {nodes: VectorNode[]; areas: VectorArea[]};
	/** Meters in, meters out: `RoadSpace` of mapmoor */
	space: {gap: (x: number, z: number) => number};
	/** Map units to a meter */
	scale: number;
	/** x, z pairs in map units in, meters out */
	getHeights: (positions: Float64Array) => Promise<Float64Array>;
	rules: StreetTreeRules;
	/** Places whose trees are not of the street either, as the parks of the map (mapmoor#173) */
	isParkland?: (x: number, z: number) => boolean;
}

type Ring = {points: [number, number][]; box: [number, number, number, number]};

/** Trees there are not of the street, however near it is */
const Planted = ['forest', 'garden'];
const Walls = ['building', 'buildingPart'];
/** The picture of the conifers, `treeType` of the map */
const ConiferImage = 1;
const SmallestBush = 0.5;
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

/** Square map units */
const getSize = (points: [number, number][]): number => Math.abs(points.reduce((sum, [x, z], i) => {
	const [px, pz] = points[(i + points.length - 1) % points.length];

	return sum + px * z - x * pz;
}, 0)) / 2;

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
 * The trees the map says something about: how high they are, or of what kind, and whether it is the height. They stay as they are,
 * but for the conifers in a town.
 * To be asked before anything is moved: a tree is known by where the map has it
 */
export function getDescribedTrees(instances: Tile3DInstance[], nodes: VectorNode[]): Map<Tile3DInstance, {hasHeight: boolean}> {
	const described = new Map(nodes
		.filter(({descriptor}) => descriptor?.type === 'tree' && (
			descriptor.height !== undefined || (descriptor.treeType ?? 'genericBroadleaved') !== 'genericBroadleaved'
		))
		.map(({x, y, descriptor}) => [`${x},${y}`, {hasHeight: descriptor.height !== undefined}]));

	return new Map(instances.filter(({instanceType, x, z}) => instanceType === 'tree' && described.has(`${x},${z}`))
		.map(tree => [tree, described.get(`${tree.x},${tree.z}`)]));
}

/** 0 to 1, the same every time for the same place. @param salt another number for another question */
const getLot = ({x, z}: Tile3DInstance, salt: number): number =>
	Math.floor(Math.abs(x * 31 + z * 17) * (1 + salt * 0.37) + salt * 29) % 100 / 99;

/** Changes the trees along the roads, where they stand in the end: picture, height and which way they look */
export default async function markStreetTrees(
	instances: Tile3DInstance[], described: Map<Tile3DInstance, {hasHeight: boolean}>, {map, space, scale, getHeights, rules, isParkland}: Places
): Promise<void> {
	const planted = toRings(map.areas, Planted);
	const walls = toRings(map.areas, Walls);
	const isBeside = ({x, z}: Tile3DInstance): boolean => space.gap(x / scale, z / scale) <= rules.toRoad;
	const isConifer = (tree: Tile3DInstance): boolean => described.has(tree) && Math.trunc(tree.textureId) === ConiferImage;
	const beside = instances.filter(tree => tree.instanceType === 'tree' && (described.has(tree) ?
		isConifer(tree) && (isBeside(tree) || getGap(walls, tree.x, tree.z, rules.conifer.toHouse * scale) < rules.conifer.toHouse * scale) :
		isBeside(tree)
	) && !isInside(planted, tree.x, tree.z) && !isParkland?.(tree.x, tree.z));

	if (beside.length === 0) {
		return;
	}

	const step = SlopeStep * scale;
	const heights = await getHeights(new Float64Array(beside.flatMap(({x, z}) => [x + step, z, x - step, z, x, z + step, x, z - step])));

	beside.forEach((tree, i) => {
		const [north, south, east, west] = heights.subarray(i * 4, i * 4 + 4);

		if (Math.hypot(north - south, east - west) / (2 * SlopeStep) > rules.steepest) {
			return;
		}

		if (described.get(tree)?.hasHeight) {
			tree.textureId = ConiferPicture;

			return;
		}

		const [picture, size]: [number, Size] = isConifer(tree) ? [ConiferPicture, rules.conifer] :
			(getLot(tree, 1) < rules.round.share ? [RoundStreetTreePicture, rules.round] : [StreetTreePicture, rules]);
		const [least, most] = size.height;
		const wanted = least + (most - least) * getLot(tree, 0);
		const room = getGap(walls, tree.x, tree.z, wanted * size.crown * scale) / scale;

		tree.textureId = picture;
		tree.scale = Math.max(size.lowest, Math.min(wanted, room / size.crown)) * getTreeTextureScaling(picture) * scale;
		tree.rotation = getLot(tree, 2) * Math.PI * 2;
	});
}

/** The bushes of a small mapped shrubbery in a town are round ones that somebody clips, those of the hills stay wild. All of one shrubbery alike */
export function markTownShrubs(instances: Tile3DInstance[], {map, space, scale, rules: {shrub, toRoad}}: Places): void {
	const walls = toRings(map.areas, Walls);
	const small = map.areas.filter(area => area.descriptor.type === 'shrubbery').map(area => toRings([area], ['shrubbery']))
		.filter(rings => rings.reduce((sum, {points}) => sum + getSize(points), 0) <= shrub.largest * scale ** 2)
		.filter(rings => rings.some(({points}) => points.some(([x, z]) =>
			space.gap(x / scale, z / scale) <= toRoad || getGap(walls, x, z, shrub.toHouse * scale) < shrub.toHouse * scale
		)));

	for (const bush of instances) {
		// the small ones are the weeds between houses (plantPlacing.ts)
		if (bush.instanceType === 'shrubbery' && bush.scale > SmallestBush && small.some(rings => isInside(rings, bush.x, bush.z))) {
			bush.instanceType = 'townShrub';
		}
	}
}
