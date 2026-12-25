import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";

// Rows of townhouses are often recognized as one block. Big untagged blocks are cut into houses about
// 4.5 m wide along the nearest road. Every house is a part of the original outline. All sizes are in meters.

const MinArea = 250;
const MaxArea = 1200;
const MinDepth = 5;
const MaxDepth = 22;
// Deeper blocks are two rows back to back, if each of them has its own road this close in front of it
const MaxDoubleDepth = 32;
const MaxFrontRoadDistance = 15;
const MinFrontage = 8;
const MinRectangularity = 0.65;
const HouseWidth = 4.5;
const MinHouseArea = 15;
const MaxRoadDistance = 40;
const SnapAngle = Math.PI / 6;
const PlainKinds = [undefined, 'yes', 'house', 'terrace', 'residential', 'detached', 'semidetached_house'];
// The tiles have no school grounds or industrial zones, so the neighbours tell: a block with no public road
// between it and a tagged school or factory, or a sports field, belongs to the same compound.
// Temples, churches and offices are left out: they often stand in the middle of a row of townhouses
const CompoundKinds = [
	'school', 'kindergarten', 'college', 'university', 'dormitory', 'sports_hall', 'sports_centre', 'gymnasium',
	'industrial', 'warehouse', 'factory', 'manufacture', 'storage_tank', 'silo', 'hangar', 'hospital', 'military'
];
export const CompoundReach = 80;
// Larger than the basketball courts in small neighbourhood parks
const MinFieldArea = 1500;
const PublicRoads = [
	'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'
];
// Above any OSM way id and below the footprints (4e9); ids must stay under 2^32
const FirstId = 2500000000;
const IdRange = 1400000000;

type Point = [number, number];

function getSignedArea(points: Point[]): number {
	return points.reduce((sum, [x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		return sum + x * ny - nx * y;
	}, 0) / 2;
}

/** Keeps the part of a polygon where side * (dot(point, axis) - limit) >= 0 */
export function clip(points: Point[], axis: Point, limit: number, side: number): Point[] {
	const result: Point[] = [];

	for (let i = 0; i < points.length; i++) {
		const a = points[i];
		const b = points[(i + 1) % points.length];
		const da = side * (a[0] * axis[0] + a[1] * axis[1] - limit);
		const db = side * (b[0] * axis[0] + b[1] * axis[1] - limit);

		if (da >= 0) {
			result.push(a);
		}

		if ((da < 0) !== (db < 0)) {
			const t = da / (da - db);
			result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}

	return result;
}

/** Angle of the road segment closest to a point, or null if there is none within reach */
export function getRoadAngle([x, y]: Point, roads: VectorPolyline[], reach: number): number | null {
	let best = reach;
	let angle: number = null;

	for (const road of roads) {
		for (let i = 1; i < road.nodes.length; i++) {
			const a = road.nodes[i - 1];
			const b = road.nodes[i];
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
			const distance = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);

			if (distance < best) {
				best = distance;
				angle = Math.atan2(dy, dx);
			}
		}
	}

	return angle;
}

function getSpan(points: Point[], axis: Point): [number, number] {
	const values = points.map(p => p[0] * axis[0] + p[1] * axis[1]);
	return [Math.min(...values), Math.max(...values)];
}

function isCrossing(a: Point, b: Point, c: Point, d: Point): boolean {
	const side = (p: Point, q: Point, r: Point): boolean =>
		(q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0;

	return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

function getOutline(area: VectorArea): Point[] {
	const ring = area.rings.find(r => r.type === VectorAreaRingType.Outer);

	return ring ? ring.nodes.map(n => [n.x, n.y]) : [];
}

/** Outlines of what shows that the land around it is a school, a factory or the like */
export function getCompoundOutlines(areas: VectorArea[], scale: number): Point[][] {
	return areas.filter(area => {
		const {type, buildingKind} = area.descriptor;

		return type === 'building' && CompoundKinds.includes(buildingKind) ||
			type === 'pitch' && Math.abs(getSignedArea(getOutline(area))) / scale ** 2 >= MinFieldArea;
	}).map(getOutline).filter(outline => outline.length > 2);
}

function getClosestPoint([x, y]: Point, outline: Point[]): Point {
	let best = Infinity;
	let closest = outline[0];

	outline.forEach((a, i) => {
		const b = outline[(i + 1) % outline.length];
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
		const point: Point = [a[0] + dx * t, a[1] + dy * t];
		const distance = Math.hypot(point[0] - x, point[1] - y);

		if (distance < best) {
			best = distance;
			closest = point;
		}
	});

	return closest;
}

export function isInCompound(center: Point, compounds: Point[][], roads: VectorPolyline[], reach: number): boolean {
	return compounds.some(outline => {
		const point = getClosestPoint(center, outline);

		if (Math.hypot(point[0] - center[0], point[1] - center[1]) > reach) {
			return false;
		}

		return !roads.some(({descriptor, nodes}) => PublicRoads.includes(descriptor.roadClass?.replace('_link', '')) &&
			nodes.some((node, i) => i > 0 &&
				isCrossing(center, point, [nodes[i - 1].x, nodes[i - 1].y], [node.x, node.y])));
	});
}

function getHouseId(type: number, id: number, index: number): number {
	let hash = (id % 4294967296) >>> 0;
	hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
	hash = Math.imul(hash ^ (type * 31 + index * 0x9e3779b1), 0x45d9f3b);

	return FirstId + ((hash ^ (hash >>> 16)) >>> 0) % IdRange;
}

/** A building the map says nothing about but its outline */
export function isPlain(d: VectorArea['descriptor']): boolean {
	return d.type === 'building' && d.buildingFoundation && d.buildingWindows && !d.label &&
		PlainKinds.includes(d.buildingKind) && d.buildingRoofHeight === 0 && d.buildingRoofType === 'flat' &&
		d.buildingRoofMaterial === 'default' && d.buildingFacadeMaterial === 'plaster' &&
		d.buildingFacadeColor === 0xffffff;
}

function splitBlock(area: VectorArea, roads: VectorPolyline[], compounds: Point[][], scale: number): VectorArea[] {
	const d = area.descriptor;

	if (!isPlain(d) || !area.osmReference || area.rings.length !== 1 || area.rings[0].type !== VectorAreaRingType.Outer) {
		return [area];
	}

	const points: Point[] = area.rings[0].nodes.map(n => [n.x, n.y]);
	const first = points[0];
	const last = points[points.length - 1];

	if (first[0] === last[0] && first[1] === last[1]) {
		points.pop();
	}

	const size = Math.abs(getSignedArea(points)) / scale ** 2;

	if (size <= MinArea || size > MaxArea) {
		return [area];
	}

	const center: Point = [
		points.reduce((s, p) => s + p[0], 0) / points.length,
		points.reduce((s, p) => s + p[1], 0) / points.length
	];
	// Distance from the middle of a deep block to its road
	const roadAngle = getRoadAngle(center, roads, (MaxRoadDistance + MaxDepth / 2) * scale);

	if (roadAngle === null || isInCompound(center, compounds, roads, CompoundReach * scale)) {
		return [area];
	}

	// Follow the walls: take the direction of the longest wall which runs about along the road
	let angle = roadAngle;
	let longest = 0;

	points.forEach((a, i) => {
		const b = points[(i + 1) % points.length];
		const wall = Math.atan2(b[1] - a[1], b[0] - a[0]);
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
		// Difference of two lines, so half a turn doesn't matter
		const difference = Math.abs(Math.atan(Math.tan(wall - roadAngle)));

		if (difference < SnapAngle && length > longest) {
			longest = length;
			angle = wall;
		}
	});

	const along: Point = [Math.cos(angle), Math.sin(angle)];
	const across: Point = [-along[1], along[0]];
	const [start, end] = getSpan(points, along);
	const [near, far] = getSpan(points, across);
	const frontage = (end - start) / scale;
	const depth = (far - near) / scale;

	const isDouble = depth > MaxDepth && depth <= MaxDoubleDepth && [near, far].every(side => {
		const u = (start + end) / 2;
		const front: Point = [along[0] * u + across[0] * side, along[1] * u + across[1] * side];
		const faced = getRoadAngle(front, roads, MaxFrontRoadDistance * scale);

		return faced !== null && Math.abs(Math.atan(Math.tan(faced - angle))) < SnapAngle;
	});

	if (depth < MinDepth || (depth > MaxDepth && !isDouble) || frontage < MinFrontage || size / (frontage * depth) < MinRectangularity) {
		return [area];
	}

	const count = Math.max(2, Math.round(frontage / HouseWidth));
	const step = (end - start) / count;
	const houses: VectorArea[] = [];

	const middle = (near + far) / 2;
	const rows = isDouble ? [clip(points, across, middle, -1), clip(points, across, middle, 1)] : [points];

	rows.forEach((row, rowIndex) => {
		for (let i = 0; i < count; i++) {
			const part = clip(clip(row, along, start + step * i, 1), along, start + step * (i + 1), -1);

			if (part.length < 3 || Math.abs(getSignedArea(part)) / scale ** 2 < MinHouseArea) {
				continue;
			}

			part.push(part[0]);

			houses.push({
				type: 'area',
				osmReference: {
					type: OSMReferenceType.Way,
					id: getHouseId(area.osmReference.type, area.osmReference.id, rowIndex * 1000 + i)
				},
				descriptor: {...d, ombb: undefined, poi: undefined},
				rings: [{
					type: VectorAreaRingType.Outer,
					nodes: part.map(([x, y]) => ({type: 'node', osmReference: null, descriptor: null, x, y, rotation: 0}))
				}]
			});
		}
	});

	return houses;
}

export default function splitRowHouses(
	areas: VectorArea[],
	polylines: VectorPolyline[],
	mercatorScale: number,
	keep: (area: VectorArea) => boolean = (): boolean => false
): VectorArea[] {
	const roads = polylines.filter(p => p.descriptor.type === 'path' && p.descriptor.pathType === 'roadway');
	const compounds = getCompoundOutlines(areas, mercatorScale);

	return areas.flatMap(area => keep(area) ? [area] : splitBlock(area, roads, compounds, mercatorScale));
}
