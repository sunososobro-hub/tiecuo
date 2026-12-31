// Where the armour of a breakwater lies (#1069): tetrapods heaped against the side that faces the open sea, with a sea
// rock here and there between them. Map code that other games can use, written to move to mapmoor as it is (mapmoor#1):
// it imports nothing, every number comes in through `ArmourRules`.
//
// Each piece belongs to one cell of a grid fixed to the world, and to the tile its middle lies on: two tiles that both
// see a breakwater put the same pieces on it, each its own share, so nothing is laid twice or left out at their seam.
// The same place gives the same heap every time. Positions are in the units of the caller (`unit` of them to a meter),
// heights in meters.

export type ArmourPoint = [number, number];
/** The outlines of one area; holes are rings too, inside is where an odd number of them is around */
export type ArmourShape = ArmourPoint[][];

export interface ArmourRules {
	/** Meters between the cells of the grid, about the width of a tetrapod */
	spacing: number;
	/** How far a piece may lie from the middle of its cell, a share of `spacing` */
	jitter: number;
	/** The heap reaches so far out from the foot of the wall. Meters */
	band: number;
	/** Height of the top of the breakwater, and how far below it the heap ends there. Meters above the sea */
	top: number;
	below: number;
	/** Height of the heap at the outer end of `band`: under the water */
	bed: number;
	/** The pieces are so much smaller or bigger than the models */
	tetrapodSize: [number, number];
	rockSize: [number, number];
	/** Height of the models at their size 1. Meters */
	tetrapodHeight: number;
	rockHeight: number;
	/** The share of pieces that are rocks */
	rockShare: number;
	/** With a basin this near, the side of the harbour is where the basin is. Meters */
	basinNear: number;
	/** No piece this near to a basin: the inside of the harbour and its mouth stay clear. Meters */
	basinClear: number;
	/** Straight out from the wall there is open water this far, or it is not the side of the sea. Meters */
	openReach: number;
	openStep: number;
	/** A breakwater with no basin drawn near: the sea side is where every way out in `fan` stays on open water for
	 * `openFar` meters; the side where one of them soon meets land or another breakwater is the inside. Open on both
	 * sides, both are armoured. `fan`: degrees from straight out */
	openFar: number;
	openFarStep: number;
	fan: number[];
	/** Places of the water are asked on a grid of this many meters: the same answer for what lies so near */
	probeGrid: number;
}

/** A breakwater or groyne with no wall drawn (#1069): a line along its middle with its width, or its outline. The
 * heap covers it whole, and the side of the sea beside it */
export interface ArmourMound {
	line?: ArmourPoint[];
	/** Half the width of the line. Units */
	halfWidth?: number;
	shape?: ArmourShape;
	/** A groyne: both sides are the side of the sea */
	bothSides?: boolean;
}

export interface ArmourInput {
	breakwaters: ArmourShape[];
	/** Breakwaters and groynes the map has as lines, or as areas of their own: no wall stands there */
	mounds?: ArmourMound[];
	basins: ArmourShape[];
	/** Where the water is, as the map has it */
	isWater: (x: number, z: number) => boolean;
	/** Where nothing else is in the way: roads, paths, stairs */
	isClear?: (x: number, z: number) => boolean;
	/** Only pieces in [from, to) are wanted */
	from: ArmourPoint;
	to: ArmourPoint;
	/** Where the origin of these positions is in the world, so that the grid stays put from tile to tile */
	origin: ArmourPoint;
	/** Units to a meter of the positions */
	unit: number;
	/** The step of the grid in units: the same on all tiles, also where `unit` differs a little */
	grid: number;
}

export interface ArmourPiece {
	kind: 'tetrapod' | 'rock';
	x: number;
	z: number;
	/** Of the bottom of the model. Meters */
	y: number;
	rotation: number;
	scale: number;
}

interface Segment {
	ax: number;
	az: number;
	bx: number;
	bz: number;
}

interface Prepared {
	segments: Segment[];
	box: [number, number, number, number];
	rings: ArmourShape;
	/** Of a line: how far from it is still on it. Units */
	pad?: number;
	/** No wall: the heap is on it too */
	isMound?: boolean;
	bothSides?: boolean;
}

function prepareMound({line, halfWidth = 0, shape, bothSides}: ArmourMound): Prepared | null {
	if (shape) {
		return shape.length > 0 ? {...prepare(shape), isMound: true, bothSides} : null;
	}

	if (!line || line.length < 2) {
		return null;
	}

	const {segments, box} = prepare([line]);
	const [first, last] = [line[0], line[line.length - 1]];

	// open: no way back from the last point to the first
	if (first[0] !== last[0] || first[1] !== last[1]) {
		segments.pop();
	}

	return {
		segments,
		box: [box[0] - halfWidth, box[1] - halfWidth, box[2] + halfWidth, box[3] + halfWidth],
		rings: [],
		pad: halfWidth,
		isMound: true,
		bothSides
	};
}

function prepare(shape: ArmourShape): Prepared {
	const segments: Segment[] = [];
	const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];

	for (const ring of shape) {
		for (let i = 0; i < ring.length; i++) {
			const [ax, az] = ring[i];
			const [bx, bz] = ring[(i + 1) % ring.length];

			if (ax !== bx || az !== bz) {
				segments.push({ax, az, bx, bz});
			}

			box[0] = Math.min(box[0], ax);
			box[1] = Math.min(box[1], az);
			box[2] = Math.max(box[2], ax);
			box[3] = Math.max(box[3], az);
		}
	}

	return {segments, box, rings: shape};
}

const isNearBox = ({box}: Prepared, x: number, z: number, reach: number): boolean =>
	x >= box[0] - reach && x <= box[2] + reach && z >= box[1] - reach && z <= box[3] + reach;

function isInside(shape: Prepared, x: number, z: number): boolean {
	const {rings, box, pad} = shape;

	if (pad !== undefined) {
		return isNearBox(shape, x, z, 0) && getNearest([shape], x, z, 0, true).distance < pad;
	}

	if (x < box[0] || x > box[2] || z < box[1] || z > box[3]) {
		return false;
	}

	let inside = false;

	for (const ring of rings) {
		for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			const [xi, zi] = ring[i];
			const [xj, zj] = ring[j];

			if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) {
				inside = !inside;
			}
		}
	}

	return inside;
}

/** The nearest point of the outlines, how far it is, and of which of them. From the edge of a line with its width, the
 * point on its middle, unless `toMiddle` */
function getNearest(
	shapes: Prepared[], x: number, z: number, reach: number, toMiddle = false
): {distance: number; at: ArmourPoint; shape: Prepared | null} {
	let best = {distance: Infinity, at: <ArmourPoint>[x, z], shape: <Prepared | null>null};

	for (const shape of shapes) {
		if (!isNearBox(shape, x, z, reach)) {
			continue;
		}

		const pad = toMiddle ? 0 : shape.pad ?? 0;

		for (const {ax, az, bx, bz} of shape.segments) {
			const [dx, dz] = [bx - ax, bz - az];
			const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
			const [px, pz] = [ax + dx * t, az + dz * t];
			const distance = Math.hypot(x - px, z - pz) - pad;

			if (distance < best.distance) {
				best = {distance, at: [px, pz], shape};
			}
		}
	}

	return best;
}

/** How near two areas come; 0 where they overlap */
function getGap(a: Prepared, b: Prepared, reach: number): number {
	if (a.box[0] > b.box[2] + reach || b.box[0] > a.box[2] + reach || a.box[1] > b.box[3] + reach || b.box[1] > a.box[3] + reach) {
		return Infinity;
	}

	let gap = Infinity;

	for (const [from, to] of [[a, b], [b, a]]) {
		for (const ring of from.pad === undefined ? from.rings : [from.segments.map(({ax, az}): ArmourPoint => [ax, az])]) {
			for (const [x, z] of ring) {
				if (isInside(to, x, z)) {
					return 0;
				}

				gap = Math.min(gap, getNearest([to], x, z, reach).distance);
			}
		}
	}

	return gap;
}

/** A number in [0, 1) for a cell of the grid and what it is wanted for */
export function getCellRandom(i: number, j: number, k: number): number {
	let h = Math.imul(i | 0, 0x8da6b343) ^ Math.imul(j | 0, 0xd8163841) ^ Math.imul(k | 0, 0xcb1ab31f);

	h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
	h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
	h ^= h >>> 16;

	return (h >>> 0) / 4294967296;
}

export default function stackArmour(input: ArmourInput, rules: ArmourRules): ArmourPiece[] {
	const {from, to, origin, unit, grid, isClear = (): boolean => true} = input;
	// Asked many times along the ways out: on a grid, so that most answers are known already
	const probe = rules.probeGrid * unit;
	const water = new Map<string, boolean>();
	const isWater = (x: number, z: number): boolean => {
		const [i, j] = [Math.round(x / probe), Math.round(z / probe)];
		const key = `${i} ${j}`;
		let is = water.get(key);

		if (is === undefined) {
			is = input.isWater(i * probe, j * probe);
			water.set(key, is);
		}

		return is;
	};
	const walled = input.breakwaters.filter(shape => shape.length > 0).map(prepare);
	const mounds = (input.mounds ?? []).map(prepareMound).filter((mound): mound is Prepared => mound !== null);
	const breakwaters = [...walled, ...mounds];
	const basins = input.basins.filter(shape => shape.length > 0).map(prepare);
	const band = rules.band * unit;
	const near = rules.basinNear * unit;
	// Of a harbour that is drawn, where the harbour lies is known, so the side of the sea is too. The others go by
	// what lies around them
	const harboured = new Set(breakwaters.filter(breakwater => basins.some(basin => getGap(breakwater, basin, near) <= near)));
	const armoured = breakwaters;
	const pieces: ArmourPiece[] = [];

	if (armoured.length === 0) {
		return pieces;
	}

	const isInBasin = (x: number, z: number): boolean => basins.some(basin => isInside(basin, x, z));
	const isOpen = (x: number, z: number, dx: number, dz: number, start: number, reach = rules.openReach, step = rules.openStep): boolean => {
		for (let d = start; d <= reach * unit; d += step * unit) {
			const [px, pz] = [x + dx * d, z + dz * d];

			if (!isWater(px, pz) || isInBasin(px, pz) || breakwaters.some(breakwater => isInside(breakwater, px, pz))) {
				return false;
			}
		}

		return true;
	};
	const left = Math.max(from[0], Math.min(...armoured.map(({box}) => box[0])) - band);
	const top = Math.max(from[1], Math.min(...armoured.map(({box}) => box[1])) - band);
	const right = Math.min(to[0], Math.max(...armoured.map(({box}) => box[2])) + band);
	const bottom = Math.min(to[1], Math.max(...armoured.map(({box}) => box[3])) + band);
	const shift = rules.jitter * grid;

	for (let i = Math.floor((left + origin[0] - shift) / grid); (i - 0.5) * grid - origin[0] <= right + shift; i++) {
		for (let j = Math.floor((top + origin[1] - shift) / grid); (j - 0.5) * grid - origin[1] <= bottom + shift; j++) {
			const x = (i + 0.5 + (getCellRandom(i, j, 1) * 2 - 1) * rules.jitter) * grid - origin[0];
			const z = (j + 0.5 + (getCellRandom(i, j, 2) * 2 - 1) * rules.jitter) * grid - origin[1];

			if (x < from[0] || x >= to[0] || z < from[1] || z >= to[1]) {
				continue;
			}

			// On a breakwater with no wall, the heap is the breakwater: as high there as by a wall
			const isOnMound = mounds.some(mound => isInside(mound, x, z));
			const {distance, at, shape} = isOnMound ? {distance: 0, at: <ArmourPoint>[x, z], shape: null} : getNearest(armoured, x, z, band);

			if (!isOnMound && (distance > band || distance < 0.05 * unit || walled.some(breakwater => isInside(breakwater, x, z)))) {
				continue;
			}

			if (!input.isWater(x, z) || !isClear(x, z) || isInBasin(x, z) || getNearest(basins, x, z, rules.basinClear * unit).distance < rules.basinClear * unit) {
				continue;
			}

			// from the middle of a line
			const away = distance + (shape?.pad ?? 0);
			const [dx, dz] = [(x - at[0]) / away, (z - at[1]) / away];

			// both sides of a groyne are the sea
			if (!isOnMound && !shape?.bothSides && (harboured.has(shape) ? !isOpen(at[0], at[1], dx, dz, away + rules.openStep * unit) : !rules.fan.every(degrees => {
				const [sin, cos] = [Math.sin(degrees * Math.PI / 180), Math.cos(degrees * Math.PI / 180)];

				return isOpen(x, z, dx * cos - dz * sin, dx * sin + dz * cos, rules.openFarStep * unit, rules.openFar, rules.openFarStep);
			}))) {
				continue;
			}

			// Highest at the wall, down to the bed at the end of the band
			const out = distance / band;
			const isRock = getCellRandom(i, j, 3) < rules.rockShare;
			const [low, high] = isRock ? rules.rockSize : rules.tetrapodSize;
			const scale = low + (high - low) * getCellRandom(i, j, 4);
			const height = (isRock ? rules.rockHeight : rules.tetrapodHeight) * scale;
			const surface = rules.top - rules.below - out * (rules.top - rules.below - rules.bed);

			pieces.push({
				kind: isRock ? 'rock' : 'tetrapod',
				x,
				z,
				// sunk a little into the heap, and never over the top of the breakwater
				y: Math.min(surface - height * (0.75 + 0.2 * getCellRandom(i, j, 5)), rules.top - rules.below - height),
				rotation: getCellRandom(i, j, 6) * Math.PI * 2,
				scale
			});
		}
	}

	return pieces;
}
