import type {Point} from "~/lib/tile-processing/tile3d/taiwan/shopFront";
import SeededRandom from "~/lib/math/SeededRandom";
import {ShopSignCount} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import {HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// Arcades (騎樓) and shop signs for the townhouses drawn on the map (#181): the ground floor steps back from the road,
// the upper floors stay on pillars. Sizes are in meters; x and z of points are in map units (meters times the Mercator scale)

/** Also tell openBuilding.ts which triangles are a pillar, and which are the ceiling over the room: exact colors */
export const PillarColor = 0xCFC9BD;
export const RoomCeilingColor = 0xCFC9BC;

export const ArcadeDepth = 2.5;
const PillarSize = 0.35;
const Headroom = 2.4;
/** From the edge of the road to the wall */
const MaxRoadGap = 12;
const MinFront = 3.2;
const MaxFront = 40;
/** How far other corners may stick out past the front wall */
const FrontSlack = 0.6;
const MinRoomArea = 25;
const MinRoomDepth = 4;
const MaxArea = 1500;
/** Buildings of more floors than a townhouse (#91) are longer and larger, and stand further back */
const TallLevels = 6;
const MaxTallArea = 4000;
const MaxTallFront = 70;
const MaxTallRoadGap = 14;
const MinLevels = 2;
const SignProbability = 0.85;
/** In the sign models: the bottom of the board, and how much of it hangs below the upper floor */
const BoardBottom = 2.72;
const BoardDrop = 0.25;

export interface ArcadeRoad {
	points: Point[];
	/** Meters */
	halfWidth: number;
}

export interface Arcade {
	/** The outline of the ground floor, in the order of the outline given, not closed */
	room: Point[];
	/** Facing edge of the recessed room and outline of the covered walk */
	frontEdge: number;
	canopy: Point[];
	/** Terrain height at each corner of it */
	ground: number[];
	/** Four corners each, ordered like an outline, so the walls face out */
	pillars: Point[][];
	pillarGround: number[];
	/** Where the upper floors start */
	ceiling: number;
	signs: {x: number; y: number; z: number; rotation: number; scale: number; sign: number}[];
}

function getArea(points: Point[]): number {
	return Math.abs(points.reduce((sum, [x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		return sum + x * ny - nx * y;
	}, 0) / 2);
}

function getRoadGap([x, z]: Point, [nx, nz]: Point, roads: ArcadeRoad[], scale: number): number {
	let best = Infinity;

	for (const {points, halfWidth} of roads) {
		for (let i = 1; i < points.length; i++) {
			const [ax, az] = points[i - 1];
			const dx = points[i][0] - ax;
			const dz = points[i][1] - az;
			const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
			const px = ax + dx * t - x;
			const pz = az + dz * t - z;
			const distance = Math.hypot(px, pz);

			// Only a road in front of the wall counts
			if (px * nx + pz * nz > distance / 2) {
				best = Math.min(best, distance / scale - halfWidth);
			}
		}
	}

	return best;
}

/**
 * The arcade of one house, or null if it gets none: it needs two floors, a front wall along a road, nothing sticking
 * out past that wall, room enough behind the arcade and headroom above the ground
 */
export default function getArcade(
	{ring, ground, roads, scale, floor, levels, wallTop, id}: {
		ring: Point[];
		ground: number[];
		roads: ArcadeRoad[];
		scale: number;
		/** Where the walls start */
		floor: number;
		levels: number;
		wallTop: number;
		id: number;
	}
): Arcade | null {
	const isTall = levels >= TallLevels;
	const maxGap = isTall ? MaxTallRoadGap : MaxRoadGap;

	if (levels < MinLevels || ring.length < 3 || getArea(ring) / (scale * scale) > (isTall ? MaxTallArea : MaxArea)) {
		return null;
	}

	const front = ring.map((a, i) => {
		const b = ring[(i + 1) % ring.length];
		const units = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const normal: Point = [(b[1] - a[1]) / (units || 1), -(b[0] - a[0]) / (units || 1)];
		const length = units / scale;
		const gap = length >= MinFront && length <= (isTall ? MaxTallFront : MaxFront) ?
			getRoadGap([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], normal, roads, scale) : Infinity;

		return {a, b, i, length, normal, gap};
	}).filter(e => e.gap <= maxGap).sort((a, b) => a.gap - b.gap)[0];

	if (!front) {
		return null;
	}

	const {a, b, i, length, normal} = front;
	/** How far a point is in front of the front wall, in meters */
	const out = ([x, z]: Point): number => ((x - a[0]) * normal[0] + (z - a[1]) * normal[1]) / scale;

	if (ring.some(p => out(p) > FrontSlack)) {
		return null;
	}

	const storey = (wallTop - floor) / levels;
	const ceiling = floor + storey;
	const groundA = ground[i] ?? floor;
	const groundB = ground[(i + 1) % ring.length] ?? floor;

	if (ceiling - Math.max(groundA, groundB) < Headroom) {
		return null;
	}

	const room: Point[] = [];
	const roomGround: number[] = [];
	const canopy: Point[] = [];
	const crossings: number[] = [];

	ring.forEach((p, k) => {
		const next = (k + 1) % ring.length;
		const q = ring[next];
		const sp = -ArcadeDepth - out(p);
		const sq = -ArcadeDepth - out(q);
		const height = ground[k] ?? floor;

		if (sp >= 0) {
			room.push(p);
			roomGround.push(height);
		}
		if (sp <= 0) {
			canopy.push(p);
		}

		if (sp >= 0 !== sq >= 0) {
			const t = sp / (sp - sq);

			const cut: Point = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
			crossings.push(room.length);
			room.push(cut);
			canopy.push(cut);
			roomGround.push(height + ((ground[next] ?? floor) - height) * t);
		}
	});

	// More than two crossings: the line would cut the house into pieces
	if (crossings.length !== 2 || room.length < 3 || getArea(room) / (scale * scale) < MinRoomArea ||
		-ArcadeDepth - Math.min(...room.map(out)) < MinRoomDepth) {
		return null;
	}

	const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
	/** s meters along the front wall, d meters behind it */
	const at = (s: number, d: number): Point => [
		a[0] + along[0] * s - normal[0] * d * scale,
		a[1] + along[1] * s - normal[1] * d * scale
	];
	const bays = Math.max(1, Math.round(length / HouseWidth));
	const pillarGround = Array.from({length: bays + 1}, (_, k) => groundA + (groundB - groundA) * k / bays);
	const pillars = Array.from({length: bays + 1}, (_, k): Point[] => {
		// A hair inside at the ends: the house next door has its pillar in the same place
		const s = Math.max(0.01, Math.min(length - PillarSize - 0.01, k * length / bays - PillarSize / 2));

		return [at(s, 0.01), at(s + PillarSize, 0.01), at(s + PillarSize, PillarSize), at(s, PillarSize)];
	});
	const signs: Arcade['signs'] = [];
	const rnd = new SeededRandom(id);

	if (rnd.generate() < SignProbability) {
		const size = Math.min(1, length / bays / HouseWidth);
		const first = Math.floor(rnd.generate() * ShopSignCount);

		for (let k = 0; k < bays; k++) {
			const [x, z] = at((k + 0.5) * length / bays, 0);

			signs.push({
				x, z,
				y: ceiling - (BoardBottom + BoardDrop) * size,
				rotation: Math.atan2(normal[0], normal[1]),
				scale: size,
				sign: (first + k * 5) % ShopSignCount
			});
		}
	}

	const [first, second] = crossings;
	const frontEdge = second === first + 1 ? first : second;

	return {room, frontEdge, canopy, ground: roomGround, pillars, pillarGround, ceiling, signs};
}
