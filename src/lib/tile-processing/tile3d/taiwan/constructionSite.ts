/**
 * A half-built steel high-rise on a construction site (#199): floors stacked one by one behind a fence, a tower crane beside it.
 * Plain geometry, no handlers: the outline, the houses and roads around it go in, the places of the parts come out.
 * The sizes are those of the meshmoor models (tools/street/site.py).
 */
export type SitePoint = [number, number];

export interface SiteRoad {
	points: SitePoint[];
	halfWidth: number;
}

export interface SiteParams {
	/** The outer ring of the site, in tile units (metres times `scale`) */
	outline: SitePoint[];
	holes?: SitePoint[][];
	/** Where to try first */
	center: SitePoint;
	/** A site is open ground, so all of it stays inside the outline. A building footprint only has to hold the building itself */
	isFootprint: boolean;
	buildings: SitePoint[][];
	roads: SiteRoad[];
	seed: number;
	/** Floors according to the map, if it says */
	levels?: number;
	scale: number;
}

export interface SitePart {
	type: 'steelFloorNet' | 'steelFloorSlab' | 'steelFloorFrame' | 'steelTop' | 'siteFence' | 'towerCrane';
	x: number;
	z: number;
	/** Metres above the ground, already times `scale` */
	dy: number;
	rotation: number;
	scale: number;
}

export interface Site {
	parts: SitePart[];
	/** Corners of the building, to ask the ground height at */
	corners: SitePoint[];
	/** The ground it takes up, so that the next site stays off it */
	taken: SitePoint[][];
	floors: number;
}

export const FloorHeight = 3.2;
export const MinFloors = 14;
const MaxFloors = 40;
const CraneHeight = 55.5;
// Half sizes in metres
const Building: SitePoint = [9, 6];
const Fence: SitePoint = [11.5, 8.5];
const CraneBase = 3.5;
const Clearance = 1;

export function getFloorCount(seed: number, levels?: number): number {
	const own = MinFloors + Math.abs(seed) % 3;

	return levels > own ? Math.min(Math.floor(levels), MaxFloors) : own;
}

interface Box {
	x: number;
	z: number;
	rotation: number;
	halfX: number;
	halfZ: number;
}

/** Local x of a part turned by `rotation` points to (cos, -sin), local z to (sin, cos), as the instance shader does it */
function toWorld(box: Box, x: number, z: number): SitePoint {
	const c = Math.cos(box.rotation), s = Math.sin(box.rotation);

	return [box.x + x * c + z * s, box.z - x * s + z * c];
}

function toLocal(box: Box, [x, z]: SitePoint): SitePoint {
	const c = Math.cos(box.rotation), s = Math.sin(box.rotation);
	const dx = x - box.x, dz = z - box.z;

	return [dx * c - dz * s, dx * s + dz * c];
}

function getCorners(box: Box): SitePoint[] {
	return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => toWorld(box, i * box.halfX, j * box.halfZ));
}

/** Whether the segment passes through the box grown by `margin` (slab test) */
function isSegmentInBox(box: Box, a: SitePoint, b: SitePoint, margin: number): boolean {
	const p = toLocal(box, a), q = toLocal(box, b);
	const half = [box.halfX + margin, box.halfZ + margin];
	let from = 0, to = 1;

	for (let i = 0; i < 2; i++) {
		const d = q[i] - p[i];

		if (Math.abs(d) < 1e-9) {
			if (Math.abs(p[i]) > half[i]) return false;
			continue;
		}

		const t0 = (-half[i] - p[i]) / d, t1 = (half[i] - p[i]) / d;
		from = Math.max(from, Math.min(t0, t1));
		to = Math.min(to, Math.max(t0, t1));
	}

	return from <= to;
}

function isInRing([x, z]: SitePoint, ring: SitePoint[]): boolean {
	let inside = false;

	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [ax, az] = ring[i], [bx, bz] = ring[j];

		if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) {
			inside = !inside;
		}
	}

	return inside;
}

function isRingCrossing(box: Box, ring: SitePoint[], margin: number): boolean {
	return ring.some((point, i) => isSegmentInBox(box, point, ring[(i + 1) % ring.length], margin));
}

function isInside(box: Box, outline: SitePoint[], holes: SitePoint[][]): boolean {
	return !isRingCrossing(box, outline, 0) && isInRing([box.x, box.z], outline) &&
		holes.every(hole => !isRingCrossing(box, hole, 0) && !isInRing([box.x, box.z], hole));
}

function isClear(box: Box, {buildings, roads, scale}: SiteParams, ignore: Set<SitePoint[]>): boolean {
	return buildings.every(ring => ignore.has(ring) ||
			!isRingCrossing(box, ring, Clearance * scale) && !isInRing([box.x, box.z], ring)) &&
		roads.every(({points, halfWidth}) => points.every((point, i) => i === 0 ||
			!isSegmentInBox(box, points[i - 1], point, (halfWidth + Clearance) * scale)));
}

/** Along the longest sides of the outline first, so the building stands square to its site */
function getRotations(outline: SitePoint[]): number[] {
	let longest = 0, rotation = 0;

	for (let i = 0; i < outline.length; i++) {
		const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % outline.length];
		const length = Math.hypot(bx - ax, bz - az);

		if (length > longest) {
			longest = length;
			rotation = Math.atan2(az - bz, bx - ax);
		}
	}

	return [rotation, rotation + Math.PI / 2];
}

export function planSite(params: SiteParams): Site {
	const {outline, holes = [], center, isFootprint, scale, seed} = params;
	const floors = getFloorCount(seed, params.levels);
	const offsets = [0, -6, 6, -12, 12, -20, 20];
	// The footprint of the building being built is not in its own way, neither is another way that draws it again
	const own = new Set(isFootprint ? params.buildings.filter(ring => isInRing(center, ring)) : []);
	const rotations = getRotations(outline);
	const box = (x: number, z: number, rotation: number, [halfX, halfZ]: SitePoint): Box =>
		({x, z, rotation, halfX: halfX * scale, halfZ: halfZ * scale});
	// The taller the building, the bigger the crane, so it still looks over the top
	const craneSize = Math.max(1, (floors * FloorHeight + 8) / CraneHeight);
	const crane = CraneBase * craneSize;
	const fits = (b: Box, mustBeInside: boolean): boolean =>
		(!mustBeInside || isInside(b, outline, holes)) && isClear(b, params, own);

	// First with the fence and the crane, then without the crane; a footprint may also have the bare building
	for (const [withFence, withCrane] of [[true, true], [true, false], [false, false]]) {
		if (!withFence && !isFootprint) break;

		for (const dx of offsets) {
			for (const dz of offsets) {
				for (const rotation of rotations) {
					const x = center[0] + dx * scale, z = center[1] + dz * scale;
					const building = box(x, z, rotation, Building);

					if (!fits(building, true)) continue;
					if (withFence && !fits(box(x, z, rotation, Fence), !isFootprint)) continue;

					let craneAt: {x: number; z: number; rotation: number} = null;

					if (withCrane) {
						// Beside either end of the building, its jib (local +z) reaching over it
						for (const side of [1, -1]) {
							const [cx, cz] = toWorld(building, side * (Fence[0] + crane) * scale, 0);

							if (fits(box(cx, cz, rotation, [crane, crane]), !isFootprint)) {
								craneAt = {x: cx, z: cz, rotation: rotation - side * Math.PI / 2};
								break;
							}
						}

						if (!craneAt) continue;
					}

					return {
						parts: getParts(building, floors, seed, scale, withFence, craneAt, craneSize),
						corners: getCorners(building),
						taken: [
							getCorners(withFence ? box(x, z, rotation, Fence) : building),
							...craneAt ? [getCorners(box(craneAt.x, craneAt.z, rotation, [crane, crane]))] : []
						],
						floors
					};
				}
			}
		}
	}

	return null;
}

function getParts(
	{x, z, rotation}: Box,
	floors: number,
	seed: number,
	scale: number,
	withFence: boolean,
	crane: {x: number; z: number; rotation: number},
	craneSize: number
): SitePart[] {
	const netted = Math.floor(floors * (0.4 + Math.abs(seed) % 5 * 0.05));
	const poured = netted + 2 + Math.abs(seed) % 2;
	const parts: SitePart[] = [];

	for (let i = 0; i < floors; i++) {
		const type = i < netted ? 'steelFloorNet' : i < poured ? 'steelFloorSlab' : 'steelFloorFrame';

		parts.push({type, x, z, dy: i * FloorHeight * scale, rotation, scale});
	}

	parts.push({type: 'steelTop', x, z, dy: floors * FloorHeight * scale, rotation, scale});

	if (withFence) {
		parts.push({type: 'siteFence', x, z, dy: 0, rotation, scale});
	}

	if (crane) {
		parts.push({type: 'towerCrane', ...crane, dy: 0, scale: scale * craneSize});
	}

	return parts;
}
