import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";

// What lies between a town road and the houses along it (#222): a sidewalk beside the bigger roads, and concrete from
// there, or from the edge of a lane, up to the front of the houses. The kerb is the road's own (kerbs.ts). Open country keeps its earth. All sizes are in meters

/** How wide the sidewalk is, by class of road. Lanes have none: their concrete runs to the edge of the asphalt */
const WalkWidths: Record<string, number> = {trunk: 3, primary: 3, secondary: 2.6, tertiary: 2.2};
/** A house further from the road than this has a garden, not a forecourt */
const YardReach: Record<string, number> = {trunk: 14, primary: 14, secondary: 14, tertiary: 12, service: 8};
const LaneYardReach = 12;
/** In town a lane has this much concrete along its edge where no house stands */
const LaneShoulder = 1.4;
const Step = 2;
/** Openings between two houses up to this long are paved as well */
const MaxGap = 9;
/** From the last house to the corner of the street the forecourt goes on, up to this far */
const MaxCorner = 16;
/** Town: beside this share of the road, this far before and after a place, stand houses */
const TownShare = 0.35;
const TownWindow = 50;
/** Under the wall, so that no earth shows at its foot */
const UnderWall = 0.3;
/** A guessed stretch of concrete up to this long follows the paving stones beside it (#506) */
const MaxFollow = 40;
/** A road which runs this close along the other side leaves a verge, not a sidewalk */
const VergeReach = 5;
/** The same for the other half of a divided road */
const MedianReach = 20;
/** Sidewalks on the map are drawn as wider paths over the same points: at least this much wider */
const MinMappedWalk = 1;
const RoadGap = 0.15;
/** Samples in one piece of paving */
const PieceSamples = 12;
/** Bends smaller than this do not get a corner of their own */
const Flatness = 0.04;

export type Point = [number, number];

export interface TownRoad {
	points: Point[];
	halfWidth: number;
	/** Null for footways, railways, lanes into a yard */
	roadClass: string | null;
	id: number;
	/** 1: traffic runs only along the points, -1: only against them */
	oneway?: number;
	/** People walk on it: a sidewalk goes on across */
	isFootway?: boolean;
}

export interface Paving {
	/** Closed outlines of paving stones */
	walks: Point[][];
	/** Closed outlines of concrete */
	yards: Point[][];
	/** Closed outlines of paving stones where concrete would be: before shops, offices, public buildings (forecourts.ts) */
	tiled: Point[][];
	/** Places along the edge of the road which face its other half */
	medians: Point[];
}

/** A place where concrete or paving stones go: at the edge of the road, looking away from it */
/**
 * Before a house: true paving stones, false concrete the object asks for, 'homes' concrete because people live there,
 * 'guess' concrete because nothing is known
 */
export type Ground = boolean | 'homes' | 'guess';

export interface Forecourt {
	x: number;
	z: number;
	nx: number;
	nz: number;
	/** From the edge of the road to where the paving ends */
	depth: number;
	roadClass: string;
	/** Its number among `buildings`, -1 without a house */
	building: number;
}

interface Segment {
	a: Point;
	b: Point;
	road: TownRoad;
}

interface Wall {
	a: Point;
	b: Point;
	/** The edge of a park, a field or water: there is no forecourt beyond it */
	isLand: boolean;
	building: number;
}

interface Sample {
	/** At the edge of the asphalt */
	x: number;
	z: number;
	/** Away from the road */
	nx: number;
	nz: number;
	/** From the edge to the first wall, Infinity without one */
	wall: number;
	/** Whose wall that is, -1 without one */
	building: number;
	shoulder: number;
	/** A park, a field or water begins within reach */
	isLand: boolean;
	isTown: boolean;
	/** On the asphalt of another road, or outside the tile */
	isBlocked: boolean;
	isMedian: boolean;
}

function getDistance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** How far along the ray from x, z in the direction nx, nz the segment is. Infinity if they do not meet */
function getHit(x: number, z: number, nx: number, nz: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const cross = nx * dz - nz * dx;

	if (Math.abs(cross) < 1e-9) {
		return Infinity;
	}

	const d = ((ax - x) * dz - (az - z) * dx) / cross;
	const t = ((ax - x) * nz - (az - z) * nx) / cross;

	return d >= 0 && t >= 0 && t <= 1 ? d : Infinity;
}

/** Leaves out the points which lie on the line between their neighbors */
export function straighten(points: Point[], flatness: number = Flatness): Point[] {
	if (points.length < 3) {
		return points;
	}

	const [first, last] = [points[0], points[points.length - 1]];
	const far = points.map((p, i) => ({i, d: getDistance(p[0], p[1], first, last)})).reduce((a, b) => b.d > a.d ? b : a);

	return far.d < flatness ? [first, last] :
		straighten(points.slice(0, far.i + 1), flatness).slice(0, -1).concat(straighten(points.slice(far.i), flatness));
}

/** The numbers of the samples in a row for which `test` holds, cut where it does not */
function getRuns(samples: Sample[], test: (sample: Sample, i: number) => boolean): number[][] {
	const runs: number[][] = [];
	let run: number[] = [];

	samples.forEach((sample, i) => {
		if (test(sample, i)) {
			run.push(i);
			return;
		}

		runs.push(run);
		run = [];
	});

	return runs.concat([run]).filter(r => r.length > 1);
}

/** Paving between two distances from the edge of the road, in pieces that are easy to cut into triangles */
function pave(samples: Sample[], run: number[], from: (i: number) => number, to: (i: number) => number): Point[][] {
	const pieces: Point[][] = [];
	const at = (i: number, d: number): Point => [samples[i].x + samples[i].nx * d, samples[i].z + samples[i].nz * d];

	for (let k = 0; k < run.length - 1; k += PieceSamples) {
		const piece = run.slice(k, k + PieceSamples + 1);

		// Nothing left between the two
		if (Math.max(...piece.map(i => to(i) - from(i))) < 0.1) {
			continue;
		}

		const inner = straighten(piece.map(i => at(i, from(i))));
		const outer = straighten(piece.map(i => at(i, Math.max(to(i), from(i) + 0.02))));

		pieces.push([...inner, ...outer.reverse(), inner[0]]);
	}

	return pieces;
}

/** Walks along one side of a road and looks away from it */
function takeSamples(
	road: TownRoad, side: number, reach: number, size: number, segments: Grid<Segment>, walls: Grid<Wall>,
	isUrban: (x: number, z: number) => boolean
): Sample[] {
	const samples: Sample[] = [];
	const {points, halfWidth} = road;

	for (let i = 0; i < points.length - 1; i++) {
		const [[ax, az], [bx, bz]] = [points[i], points[i + 1]];
		const length = Math.hypot(bx - ax, bz - az);

		if (length < 0.01) {
			continue;
		}

		const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
		const [nx, nz] = [-dz * side, dx * side];
		const steps = Math.max(1, Math.ceil(length / Step));

		for (let j = 0; j <= steps; j++) {
			const [mx, mz] = [ax + dx * length * j / steps, az + dz * length * j / steps];
			const [x, z] = [mx + nx * halfWidth, mz + nz * halfWidth];
			const look = Math.max(reach, MedianReach);
			const box: [number, number, number, number] = [
				Math.min(x, x + nx * look), Math.min(z, z + nz * look), Math.max(x, x + nx * look), Math.max(z, z + nz * look)
			];
			let wall = Infinity;
			let land = Infinity;
			let building = -1;
			let isMedian = false;
			let isBlocked = x < 0 || z < 0 || x > size || z > size;

			for (const {a, b, isLand, building: owner} of walls.find(...box)) {
				const hit = getHit(x, z, nx, nz, a, b);

				if (isLand) {
					land = Math.min(land, hit);
				} else if (hit < wall) {
					[wall, building] = [hit, owner];
				}
			}

			for (const {a, b, road: next} of segments.find(...box)) {
				// A street cut in two goes on in a straight line: its edge is exactly this far away
				if (next !== road && !next.isFootway && getDistance(x, z, a, b) < next.halfWidth - RoadGap) {
					isBlocked = true;
				}

				const along = (dx * (b[0] - a[0]) + dz * (b[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);

				if (next !== road && next.roadClass !== null && Math.abs(along) > 0.85) {
					const isOtherHalf = road.oneway && next.oneway && along * road.oneway * next.oneway < 0;
					const gap = getHit(x, z, nx, nz, a, b) - next.halfWidth;

					isMedian = isMedian || gap < wall && gap < (isOtherHalf ? MedianReach : VergeReach);
				}
			}

			samples.push({
				x, z, nx, nz, isBlocked, isTown: isUrban(x, z), shoulder: 0, isLand: land <= reach,
				wall: wall <= reach && wall <= land ? wall : Infinity,
				building: wall <= reach && wall <= land ? building : -1,
				isMedian
			});
		}
	}

	return samples;
}

/** Gaps between houses take the distance of the houses beside them, and a place among many houses is town */
function fillIn(samples: Sample[]): void {
	const known = samples.map(({wall}) => wall < Infinity);
	const around = Math.round(TownWindow / Step);

	samples.forEach((sample, i) => {
		const near = known.slice(Math.max(0, i - around), i + around + 1);

		sample.isTown = sample.isTown || near.filter(v => v).length > near.length * TownShare;
	});

	for (let i = 0, last = -1; i < samples.length; i++) {
		if (!known[i]) {
			continue;
		}

		if (last >= 0 && i - last > 1 && (i - last) * Step <= MaxGap + Step) {
			for (let k = last + 1; k < i; k++) {
				samples[k].wall = samples[last].wall + (samples[i].wall - samples[last].wall) * (k - last) / (i - last);
				samples[k].building = samples[k - last < i - k ? last : i].building;
			}
		}

		last = i;
	}

	for (const samplesToCorner of [samples, samples.slice().reverse()]) {
		let last = -Infinity;

		samplesToCorner.forEach((sample, i) => {
			if (sample.wall < Infinity) {
				last = i;
			} else if (sample.isBlocked && samplesToCorner[i - 1]?.isBlocked === false && (i - last) * Step <= MaxCorner) {
				// Past land that is no forecourt, or another half of the road, the house says nothing
				const corner = samplesToCorner.slice(last + 1, i);

				if (corner.every(({isLand, isMedian}) => !isLand && !isMedian)) {
					corner.forEach(s => {
						s.wall = samplesToCorner[last].wall;
						s.building = samplesToCorner[last].building;
					});
				}
			}
		});
	}
}

/**
 * Which places along a run get stones. Concrete which nobody asked for follows its neighbours (#506): between stones on
 * both sides it takes them, and where nothing is known about a house, stones on one side are enough. Only stones the
 * rule itself gave count, so they do not creep on down the street
 */
function followNeighbours(ground: Ground[], buildings: number[]): boolean[] {
	const tiled = ground.map(g => g === true);
	const isShort = (from: number, to: number): boolean => (to - from) * Step <= MaxFollow;
	const fill = (isSoft: (i: number) => boolean, isSame: (i: number, k: number) => boolean, sides: number): void => {
		for (let from = 0, to = 0; from < ground.length; from = to) {
			for (to = from + 1; isSoft(from) && to < ground.length && isSoft(to) && isSame(from, to); to++) {
				// To the end of the stretch
			}

			if (isSoft(from) && isShort(from, to) && Number(ground[from - 1] === true) + Number(ground[to] === true) >= sides) {
				tiled.fill(true, from, to);
			}
		}
	};

	fill(i => ground[i] === 'homes' || ground[i] === 'guess', () => true, 2);
	fill(i => ground[i] === 'guess', (i, k) => buildings[i] === buildings[k], 1);

	return tiled;
}

/**
 * `roads` has every road and path, `buildings` and `land` (parks, fields, water) closed outlines.
 * `isUrban` says where a main road gets a sidewalk even without houses right beside it,
 * `getGround` where paving stones take the place of concrete
 */
export default function getPaving(
	roads: TownRoad[],
	buildings: Point[][],
	land: Point[][],
	size: number,
	isUrban: (x: number, z: number) => boolean,
	getGround: (place: Forecourt) => Ground = (): Ground => false
): Paving {
	const segments = new Grid<Segment>();
	const walls = new Grid<Wall>();
	const paving: Paving = {walks: [], yards: [], tiled: [], medians: []};

	for (const road of roads) {
		road.points.slice(1).forEach((b, i) => {
			const segment = {a: road.points[i], b, road};
			segments.addAround(segment, [segment.a, b], road.halfWidth);
		});
	}

	for (const [outlines, isLand] of <const>[[buildings, false], [land, true]]) {
		outlines.forEach((outline, building) => {
			outline.slice(1).forEach((b, i) => walls.addAround({a: outline[i], b, isLand, building}, [outline[i], b], 0));
		});
	}

	const getKey = ({points}: TownRoad): string => [points[0], points[points.length - 1]].flat().map(Math.round).join();
	const widest = new Map<string, number>();

	roads.forEach(road => widest.set(getKey(road), Math.max(widest.get(getKey(road)) ?? 0, road.halfWidth)));

	for (const road of roads) {
		if (road.roadClass === null) {
			continue;
		}

		const mapped = widest.get(getKey(road)) - road.halfWidth;
		const walkWidth = Math.max(WalkWidths[road.roadClass] ?? 0, mapped >= MinMappedWalk ? mapped : 0);
		const reach = YardReach[road.roadClass] ?? LaneYardReach;

		for (const side of [1, -1]) {
			const samples = takeSamples(road, side, reach, size, segments, walls, road.roadClass === 'trunk' ? (): boolean => false : isUrban);

			paving.medians.push(...samples.filter(({isMedian}) => isMedian).map(({x, z}): Point => [x, z]));

			if (walkWidth === 0) {
				samples.filter(({isTown}) => isTown).forEach(sample => sample.shoulder = LaneShoulder);
			}

			fillIn(samples);

			const isOpen = ({isBlocked, isMedian, isTown}: Sample): boolean => !isBlocked && !isMedian && isTown;
			// Where a wall stands closer than the sidewalk is wide, it ends there
			const getWalkEnd = (i: number): number => Math.min(walkWidth, samples[i].wall + UnderWall);

			// Where there is no house, up to the end of the shoulder
			const getYardEnd = ({wall, shoulder}: Sample): number => wall < Infinity ? wall + UnderWall : shoulder;

			for (const run of getRuns(samples, sample => !sample.isBlocked && !sample.isMedian && getYardEnd(sample) > 0)) {
				const tiled = followNeighbours(run.map(i => {
					const {x, z, nx, nz, building} = samples[i];

					return getGround({x, z, nx, nz, building, depth: getYardEnd(samples[i]), roadClass: road.roadClass});
				}), run.map(i => samples[i].building));

				// Cut where the material changes; the two pieces share the place of the cut
				for (let from = 0, to = 1; to < run.length; to++) {
					if (to === run.length - 1 || tiled[to] !== tiled[from]) {
						(tiled[from] ? paving.tiled : paving.yards).push(...pave(
							samples, run.slice(from, to + 1),
							i => Math.max(0, getWalkEnd(i) - 0.1), i => getYardEnd(samples[i])
						));
						from = to;
					}
				}
			}

			if (walkWidth === 0) {
				continue;
			}

			for (const run of getRuns(samples, isOpen)) {
				paving.walks.push(...pave(samples, run, () => -0.05, getWalkEnd));
			}
		}
	}

	return paving;
}
