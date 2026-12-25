import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import MathUtils from "~/lib/math/MathUtils";
import {CompoundReach, getCompoundOutlines, getRoadAngle, isInCompound, isPlain} from "~/lib/tile-processing/tile3d/taiwan/rowHouses";
import {HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// Small houses drawn on the map become houses made of parts, where the parts are about the size of the outline.
// Only inside the test area (docs/test-area.md) for now. All sizes are in meters

export const TestArea = {south: 24.91235, north: 24.91505, west: 121.14421, east: 121.14719};

const TileSize = 611.4962158203125;
const MaxHouses = 3;
/** How far the width of one house, and the depth, may be from those of the parts */
const WidthSlack = 1;
const DepthSlack = 3;
const MinRectangularity = 0.8;
const MaxRoadDistance = 40;

type Point = [number, number];

/** Middle of the front wall, and the direction it faces */
export interface MappedLot {
	id: number;
	x: number;
	z: number;
	fx: number;
	fz: number;
	/** Only in a row along a street (streetRows.ts): meters of pavement between the arcade and the road */
	strip?: number;
}

function getArea(points: Point[]): number {
	return Math.abs(points.reduce((sum, [x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		return sum + x * ny - nx * y;
	}, 0) / 2);
}

function fitLots(
	area: VectorArea, roads: VectorPolyline[], compounds: Point[][], size: number, scale: number
): MappedLot[] | null {
	if (!isPlain(area.descriptor) || !area.osmReference || area.rings.length !== 1 ||
		area.rings[0].type !== VectorAreaRingType.Outer) {
		return null;
	}

	const points = area.rings[0].nodes.slice(1).map(n => <Point>[n.x / scale, n.y / scale]);

	// A building over the edge of the tile is left as it is: the next tile has it too
	if (points.length < 3 || points.some(([x, z]) => x < 0 || z < 0 || x >= size || z >= size)) {
		return null;
	}

	const center: Point = [
		points.reduce((s, p) => s + p[0], 0) / points.length,
		points.reduce((s, p) => s + p[1], 0) / points.length
	];
	const roadAngle = getRoadAngle([center[0] * scale, center[1] * scale], roads, MaxRoadDistance * scale);

	// Small buildings of a school or a factory are not townhouses either
	if (roadAngle === null ||
		isInCompound([center[0] * scale, center[1] * scale], compounds, roads, CompoundReach * scale)) {
		return null;
	}

	// The front is parallel to the wall closest to the direction of the road
	let angle = roadAngle;
	let best = Math.PI;

	points.forEach((a, i) => {
		const b = points[(i + 1) % points.length];
		const wall = Math.atan2(b[1] - a[1], b[0] - a[0]);
		const difference = Math.abs(Math.atan(Math.tan(wall - roadAngle)));

		if (difference < best && Math.hypot(b[0] - a[0], b[1] - a[1]) > HouseWidth - WidthSlack) {
			best = difference;
			angle = wall;
		}
	});

	const along: Point = [Math.cos(angle), Math.sin(angle)];
	let normal: Point = [-along[1], along[0]];
	// Which side of the house is the road? The one from which the road is nearer
	const distanceToRoad = (side: number): number => Math.min(...roads.flatMap(road => road.nodes.slice(1).map((b, i) => {
		const a = road.nodes[i];
		const [px, pz] = [(center[0] + normal[0] * side) * scale, (center[1] + normal[1] * side) * scale];
		const [dx, dz] = [b.x - a.x, b.y - a.y];
		const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.y) * dz) / (dx * dx + dz * dz || 1)));

		return Math.hypot(a.x + dx * t - px, a.y + dz * t - pz);
	})));

	if (distanceToRoad(-1) < distanceToRoad(1)) {
		normal = [-normal[0], -normal[1]];
	}

	const span = (axis: Point): [number, number] => {
		const values = points.map(([x, z]) => (x - center[0]) * axis[0] + (z - center[1]) * axis[1]);
		return [Math.min(...values), Math.max(...values)];
	};
	const [start, end] = span(along);
	const [back, front] = span(normal);
	const count = Math.round((end - start) / HouseWidth);

	if (count < 1 || count > MaxHouses ||
		Math.abs((end - start) / count - HouseWidth) > WidthSlack ||
		Math.abs(front - back - HouseDepth) > DepthSlack ||
		getArea(points) / ((end - start) * (front - back)) < MinRectangularity) {
		return null;
	}

	const middle = (start + end) / 2;

	return Array.from({length: count}, (_, i) => {
		const offset = middle + (i - (count - 1) / 2) * HouseWidth;

		return {
			id: area.osmReference.id + i,
			x: center[0] + along[0] * offset + normal[0] * front,
			z: center[1] + along[1] * offset + normal[1] * front,
			fx: normal[0],
			fz: normal[1]
		};
	});
}

export default function replaceMappedHouses(
	areas: VectorArea[],
	polylines: VectorPolyline[],
	tileX: number,
	tileY: number,
	mercatorScale: number
): {areas: VectorArea[]; lots: MappedLot[]} {
	const roads = polylines.filter(p => p.descriptor.type === 'path' && p.descriptor.pathType === 'roadway');
	const size = TileSize / mercatorScale;
	const lots: MappedLot[] = [];

	const compounds = getCompoundOutlines(areas, mercatorScale);

	const rest = areas.filter(area => {
		const fitted = fitLots(area, roads, compounds, size, mercatorScale);

		if (!fitted) {
			return true;
		}

		// x points north and z points east in a tile
		const {lat, lon} = MathUtils.tile2degrees(tileX + fitted[0].z / size, tileY + 1 - fitted[0].x / size, 16);

		if (lat < TestArea.south || lat > TestArea.north || lon < TestArea.west || lon > TestArea.east) {
			return true;
		}

		lots.push(...fitted);
		return false;
	});

	return {areas: rest, lots};
}
