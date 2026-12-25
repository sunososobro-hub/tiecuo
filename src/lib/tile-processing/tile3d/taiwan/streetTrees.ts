import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import {getTreeTextureScaling} from "~/lib/tile-processing/tile3d/utils";

// Street trees along one side of town roads. All sizes are in meters

const Spacing = 10;
/** Roads narrower than this (half width) are lanes and alleys: no trees */
const MinHalfWidth = 2.5;
/** From the edge of the road (and its sidewalk) to the trunk */
const RoadOffset = 0.8;
const RoadClearance = 0.6;
/** The crown of a small tree must not grow into a wall */
const WallClearance = 2;
/** Gap to poles and pots already standing */
const ObjectClearance = 2.5;
const CornerClearance = 6;

type Point = [number, number];

export interface TreeRoad {
	points: Point[];
	halfWidth: number;
	roadClass: string | null;
	id: number;
}

export interface StreetTree {
	x: number;
	z: number;
	rotation: number;
}

function distance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

function isNearOutline(x: number, z: number, polygon: Point[]): boolean {
	let inside = false;

	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [[xi, zi], [xj, zj]] = [polygon[i], polygon[j]];

		if (distance(x, z, polygon[j], polygon[i]) < WallClearance) {
			return true;
		}

		if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) {
			inside = !inside;
		}
	}

	return inside;
}

/** `roads` has every road and path, `blocked` closed outlines of buildings and water, `taken` what already stands */
export function getStreetTrees(roads: TreeRoad[], blocked: Point[][], taken: {x: number; z: number}[], size: number): StreetTree[] {
	const trees: StreetTree[] = [];
	// Sidewalks are separate, wider paths with the same ends
	const getKey = ({points}: TreeRoad): string => [points[0], points[points.length - 1]].flat().map(Math.round).join();
	const widths = new Map<string, number>();

	for (const road of roads) {
		widths.set(getKey(road), Math.max(widths.get(getKey(road)) ?? 0, road.halfWidth));
	}

	const segments = new Grid<{a: Point; b: Point; reach: number}>();
	const walls = new Grid<Point[]>();
	const standing = new Grid<{x: number; z: number}>();

	for (const {points, halfWidth} of roads) {
		const reach = halfWidth + RoadClearance;

		points.slice(1).forEach((b, i) => segments.addAround({a: points[i], b, reach}, [points[i], b], reach));
	}

	blocked.forEach(polygon => walls.addAround(polygon, polygon, WallClearance));
	taken.forEach(other => standing.add(other, other.x, other.z, other.x, other.z));

	const isNear = <T extends {x: number; z: number}>(grid: Grid<T>, x: number, z: number, gap: number): boolean =>
		Array.from(grid.find(x - gap, z - gap, x + gap, z + gap)).some(other => Math.hypot(other.x - x, other.z - z) < gap);
	const planted = new Grid<StreetTree>();
	const fits = (x: number, z: number): boolean =>
		x >= 0 && z >= 0 && x < size && z < size &&
		!isNear(standing, x, z, ObjectClearance) &&
		!isNear(planted, x, z, Spacing / 2) &&
		!Array.from(segments.find(x, z, x, z)).some(({a, b, reach}) => distance(x, z, a, b) < reach) &&
		!Array.from(walls.find(x, z, x, z)).some(polygon => isNearOutline(x, z, polygon));

	for (const road of roads) {
		if (road.roadClass === null || road.halfWidth < MinHalfWidth) {
			continue;
		}

		const offset = widths.get(getKey(road)) + RoadOffset;
		// Utility poles take the side where the id is even, trees the other one
		const side = road.id % 2 === 0 ? -1 : 1;
		let position = CornerClearance;

		for (let i = 0; i < road.points.length - 1; i++) {
			const [[ax, az], [bx, bz]] = [road.points[i], road.points[i + 1]];
			const length = Math.hypot(bx - ax, bz - az);
			const [dx, dz] = [(bx - ax) / length, (bz - az) / length];

			for (; position < length; position += Spacing) {
				const x = ax + dx * position - dz * side * offset;
				const z = az + dz * position + dx * side * offset;

				if (fits(x, z)) {
					trees.push({x, z, rotation: Math.abs(x * 7 + z * 13) % (Math.PI * 2)});
					planted.add(trees[trees.length - 1], x, z, x, z);
				}
			}

			position -= length;
		}
	}

	return trees;
}

/** A small broadleaf or banyan, the same one every time for the same place. Sizes of the pole come in meters */
export function getStreetTreeInstance(tree: {x: number; y: number; z: number; rotation: number}, mercatorScale: number): Tile3DInstance {
	const pick = Math.floor(Math.abs(tree.x * 31 + tree.z * 17));
	// Indices into the tree pictures: 2 is the wide broadleaf, 3 the banyan
	const textureId = pick % 3 === 0 ? 3 : 2;
	const height = 4.5 + pick % 4 * 0.4;

	return {
		type: 'instance',
		instanceType: 'tree',
		x: tree.x * mercatorScale,
		y: tree.y * mercatorScale,
		z: tree.z * mercatorScale,
		scale: height * getTreeTextureScaling(textureId) * mercatorScale,
		rotation: tree.rotation,
		textureId,
		seed: pick % 100 / 100
	};
}
