import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";
import fitRow, {Row} from "~/lib/tile-processing/tile3d/taiwan/rowParts";
import type {MappedLot} from "~/lib/tile-processing/tile3d/taiwan/mappedHouses";

// Rows of townhouses are often recognized as one block. Big untagged blocks are cut into houses about
// 4.5 m wide along the nearest road. Every house is a part of the original outline, made of parts where they fit
// (rowParts.ts). All sizes are in meters.

const MinArea = 250;
const MaxArea = 1200;
const MinDepth = 5;
const MaxDepth = 22;
// Deeper blocks are two rows back to back, if each of them has its own road this close in front of it
const MaxDoubleDepth = 32;
const MaxFrontRoadDistance = 15;
const MinFrontage = 8;
const MinRectangularity = 0.65;
// The wings of an L-shaped block must be closer to a rectangle than a block cut as a whole
const MinWingRectangularity = 0.8;
const HouseWidth = 4.5;
const MinHouseArea = 15;
const MaxRoadDistance = 40;
const TileSize = 611.4962158203125;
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

/** The closest point on a road and the angle of the road there, or null if there is none within reach */
function getClosestRoad([x, y]: Point, roads: VectorPolyline[], reach: number): {point: Point; angle: number} | null {
	let best = reach;
	let closest: {point: Point; angle: number} = null;

	for (const road of roads) {
		for (let i = 1; i < road.nodes.length; i++) {
			const a = road.nodes[i - 1];
			const b = road.nodes[i];
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
			const point: Point = [a.x + dx * t, a.y + dy * t];
			const distance = Math.hypot(point[0] - x, point[1] - y);

			if (distance < best) {
				best = distance;
				closest = {point, angle: Math.atan2(dy, dx)};
			}
		}
	}

	return closest;
}

/** Angle of the road segment closest to a point, or null if there is none within reach */
export function getRoadAngle(point: Point, roads: VectorPolyline[], reach: number): number | null {
	return getClosestRoad(point, roads, reach)?.angle ?? null;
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

function getCenter(points: Point[]): Point {
	return [
		points.reduce((s, p) => s + p[0], 0) / points.length,
		points.reduce((s, p) => s + p[1], 0) / points.length
	];
}

interface HousePart {
	index: number;
	points: Point[];
	row: Row;
}

/** Is the road on the side the across axis points to (1) or on the other (-1)? */
function getRoadSide(points: Point[], along: Point, across: Point, roads: VectorPolyline[], scale: number): number {
	const [start, end] = getSpan(points, along);
	const [near, far] = getSpan(points, across);
	const u = (start + end) / 2;
	const [toNear, toFar] = [near, far].map(v => {
		const middle: Point = [along[0] * u + across[0] * v, along[1] * u + across[1] * v];
		const road = getClosestRoad(middle, roads, (MaxRoadDistance + MaxDepth) * scale);

		return road ? Math.hypot(road.point[0] - middle[0], road.point[1] - middle[1]) : Infinity;
	});

	return toFar < toNear ? 1 : -1;
}

/** Cuts an outline into houses along its nearest road, or null if it is not the shape of a row of houses */
function cutRow(points: Point[], roads: VectorPolyline[], minRectangularity: number, scale: number): HousePart[] | null {
	// Distance from the middle of a deep block to its road
	const roadAngle = getRoadAngle(getCenter(points), roads, (MaxRoadDistance + MaxDepth / 2) * scale);

	if (roadAngle === null) {
		return null;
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
	const size = Math.abs(getSignedArea(points)) / scale ** 2;

	const isDouble = depth > MaxDepth && depth <= MaxDoubleDepth && [near, far].every(side => {
		const u = (start + end) / 2;
		const front: Point = [along[0] * u + across[0] * side, along[1] * u + across[1] * side];
		const faced = getRoadAngle(front, roads, MaxFrontRoadDistance * scale);

		return faced !== null && Math.abs(Math.atan(Math.tan(faced - angle))) < SnapAngle;
	});

	if (depth < MinDepth || (depth > MaxDepth && !isDouble) || frontage < MinFrontage || size / (frontage * depth) < minRectangularity) {
		return null;
	}

	const count = Math.max(2, Math.round(frontage / HouseWidth));
	const step = (end - start) / count;
	const houses: HousePart[] = [];

	const middle = (near + far) / 2;
	const rows = isDouble ? [clip(points, across, middle, -1), clip(points, across, middle, 1)] : [points];

	rows.forEach((row, rowIndex) => {
		// The two rows of a deep block face away from each other, a single row faces the nearer road
		const side = isDouble ? rowIndex * 2 - 1 : getRoadSide(row, along, across, roads, scale);
		const face: Row = {points: row, along, front: [across[0] * side, across[1] * side]};

		for (let i = 0; i < count; i++) {
			const part = clip(clip(row, along, start + step * i, 1), along, start + step * (i + 1), -1);

			if (part.length >= 3 && Math.abs(getSignedArea(part)) / scale ** 2 >= MinHouseArea) {
				houses.push({index: rowIndex * 1000 + i, points: part, row: face});
			}
		}
	});

	return houses;
}

/** Is there only one stretch of the outline on this side of the line? Otherwise clipping glues separate parts together */
function isOnePart(points: Point[], axis: Point, limit: number, side: number, tolerance: number): boolean {
	const isIn = points.map(p => side * (p[0] * axis[0] + p[1] * axis[1] - limit) > tolerance);

	return isIn.filter((value, i) => value && !isIn[(i + 1) % isIn.length]).length === 1;
}

/** Removes corners where the outline runs out and straight back, which clipping along a wall leaves behind */
function removeSpikes(points: Point[], width: number): Point[] {
	const spike = points.findIndex((p, i) => {
		const a = points[(i + points.length - 1) % points.length];
		const b = points[(i + 1) % points.length];
		const [ax, ay, bx, by] = [a[0] - p[0], a[1] - p[1], b[0] - p[0], b[1] - p[1]];

		return ax * bx + ay * by >= 0 &&
			Math.abs(ax * by - ay * bx) <= width * Math.max(Math.hypot(ax, ay), Math.hypot(bx, by));
	});

	return spike < 0 || points.length <= 3 ? points : removeSpikes(points.filter((_, i) => i !== spike), width);
}

/** Can the houses of a wing get to their road without going through the other wing? */
function hasOwnRoad(wing: Point[], other: Point[], roads: VectorPolyline[], scale: number): boolean {
	const center = getCenter(wing);
	const road = getClosestRoad(center, roads, (MaxRoadDistance + MaxDepth / 2) * scale);

	return road !== null && !other.some((a, i) => isCrossing(center, road.point, a, other[(i + 1) % other.length]));
}

/**
 * Cuts an L-shaped block into two wings at its inner corner, each a row along its own road. Null if a wing doesn't
 * make a row. Only one cut, so U shapes stay whole: those may be old courtyard houses.
 */
function cutWings(points: Point[], roads: VectorPolyline[], scale: number): HousePart[] | null {
	const orientation = Math.sign(getSignedArea(points));
	let best: HousePart[] = null;
	let bestFill = 0;

	points.forEach((corner, i) => {
		const previous = points[(i + points.length - 1) % points.length];
		const next = points[(i + 1) % points.length];
		const turn = (corner[0] - previous[0]) * (next[1] - corner[1]) - (corner[1] - previous[1]) * (next[0] - corner[0]);

		if (turn * orientation >= 0) {
			return;
		}

		for (const neighbour of [previous, next]) {
			const length = Math.hypot(corner[0] - neighbour[0], corner[1] - neighbour[1]);

			if (length === 0) {
				continue;
			}

			// Go on straight along the wall
			const axis: Point = [(neighbour[1] - corner[1]) / length, (corner[0] - neighbour[0]) / length];
			const limit = corner[0] * axis[0] + corner[1] * axis[1];

			if (![-1, 1].every(side => isOnePart(points, axis, limit, side, 0.5 * scale))) {
				continue;
			}

			const wings = [-1, 1].map(side => removeSpikes(clip(points, axis, limit, side), 0.5 * scale));

			if (!hasOwnRoad(wings[0], wings[1], roads, scale) || !hasOwnRoad(wings[1], wings[0], roads, scale)) {
				continue;
			}

			const rows = wings.map(wing => cutRow(wing, roads, MinWingRectangularity, scale));

			if (rows.includes(null)) {
				continue;
			}

			// How well the two wings are filled by houses decides which of them gets the corner
			const fill = rows.flat().reduce((sum, part) => sum + Math.abs(getSignedArea(part.points)), 0) / scale ** 2;

			if (fill > bestFill + 0.01) {
				bestFill = fill;
				best = rows.flatMap((row, w) => row.map(part => ({...part, index: part.index + 2000 * (w + 1)})));
			}
		}
	});

	return best;
}

function toHouseArea(area: VectorArea, index: number, points: Point[]): VectorArea {
	return {
		type: 'area',
		osmReference: {
			type: OSMReferenceType.Way,
			id: getHouseId(area.osmReference.type, area.osmReference.id, index)
		},
		descriptor: {...area.descriptor, ombb: undefined, poi: undefined},
		rings: [{
			type: VectorAreaRingType.Outer,
			nodes: [...points, points[0]].map(([x, y]) =>
				({type: 'node', osmReference: null, descriptor: null, x, y, rotation: 0}))
		}]
	};
}

/** Puts houses of parts where the rows of a cut block have room for them, and says what to still draw of each house */
function useParts(area: VectorArea, houses: HousePart[], areas: VectorArea[], scale: number, parts: RowParts): void {
	const rows = [...new Set(houses.map(house => house.row))];

	// A block near the edge of a tile is on the next one too, whole: only the tile with its middle puts the houses there
	const points = rows.flatMap(row => row.points);
	const isOwnTile = getCenter(points).every(v => v >= 0 && v < TileSize);

	rows.forEach((row, rowIndex) => {
		const own = areas.filter((_, i) => houses[i].row === row);
		const fitted = fitRow(row, scale);

		own.forEach(house => parts.extruded.set(house, fitted ? [] : [house]));

		if (!fitted) {
			return;
		}

		if (fitted.rear) {
			parts.extruded.set(own[0], [toHouseArea(area, 9000 + rowIndex, fitted.rear)]);
		}

		if (!isOwnTile) {
			return;
		}

		fitted.houses.forEach(([x, z], i) => parts.lots.push({
			id: getHouseId(area.osmReference.type, area.osmReference.id, rowIndex * 1000 + i),
			x: x / scale,
			z: z / scale,
			fx: row.front[0],
			fz: row.front[1]
		}));
	});
}

function splitBlock(
	area: VectorArea, roads: VectorPolyline[], compounds: Point[][], scale: number, parts?: RowParts
): VectorArea[] {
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

	if (size <= MinArea || size > MaxArea || isInCompound(getCenter(points), compounds, roads, CompoundReach * scale)) {
		return [area];
	}

	const houses = cutRow(points, roads, MinRectangularity, scale) ?? cutWings(points, roads, scale);

	if (!houses) {
		return [area];
	}

	const areas = houses.map(house => toHouseArea(area, house.index, house.points));

	if (parts) {
		useParts(area, houses, areas, scale, parts);
	}

	return areas;
}

/** Houses of parts in the rows, and for every house cut out of a block what is still to be drawn of its outline */
export interface RowParts {
	lots: MappedLot[];
	extruded: Map<VectorArea, VectorArea[]>;
}

export default function splitRowHouses(
	areas: VectorArea[],
	polylines: VectorPolyline[],
	mercatorScale: number,
	keep: (area: VectorArea) => boolean = (): boolean => false,
	parts?: RowParts
): VectorArea[] {
	const roads = polylines.filter(p => p.descriptor.type === 'path' && p.descriptor.pathType === 'roadway');
	const compounds = getCompoundOutlines(areas, mercatorScale);

	return areas.flatMap(area => keep(area) ? [area] : splitBlock(area, roads, compounds, mercatorScale, parts));
}
