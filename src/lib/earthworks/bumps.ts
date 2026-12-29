/**
 * The bank beside a road is no board (#297): low humps and hollows between the kerb and the untouched hill. They are part
 * of the earthworks, so whoever asks for the height of the ground gets them: the ground that is drawn, people, cars, poles and plants.
 * Mercator meters, x to the north and z to the east as in a tile
 */

/** From the lowest hollow to the highest hump, for each size of hump. Meters */
const Humps = [{size: 9.5, height: 1.15}, {size: 4.9, height: 0.5}];
/** A hump is left out where a square of the ground is larger than this share of it */
const FinestShare = 0.6;
/** From the level strip along the road to full humps, and from there back to the hill. Meters */
const Rise = 2;
const Fade = 3.5;
/** Built on, wet or tilled land and what is this near to it stays as it is; full humps from so far on. Meters */
const Calm = [1.5, 5];

type Point = [x: number, z: number];

export interface CalmLand {
	/** Closed rings, holes too: houses, water, fields */
	areas: Point[][][];
	/** Streams, paths with steps */
	lines: {points: Point[]; halfWidth: number}[];
}

/** Height to add at a place. from, to: meters from the edge of the road where the level strip and the bank end; square: size of the squares of the ground */
export type GetBump = (x: number, z: number, edge: number, from: number, to: number, square: number) => number;

const smooth = (from: number, to: number, value: number): number => {
	const t = Math.max(0, Math.min(1, (value - from) / (to - from)));

	return t * t * (3 - 2 * t);
};

function hash(x: number, z: number): number {
	let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) | 0;

	h = Math.imul(h ^ h >>> 13, 1274126177);

	return ((h ^ h >>> 16) >>> 0) / 2 ** 32;
}

/** 0 to 1, one hump per unit. Whole numbers go up to a few millions here: the same place has the same humps whichever tile asks */
function noise(x: number, z: number): number {
	const [i, j] = [Math.floor(x), Math.floor(z)];
	const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, z - j)];

	return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

/** @param originX, originZ south-west corner of the tile in the world */
export default function createBumps(originX: number, originZ: number, land: CalmLand): GetBump {
	const getCalmDistance = createCalmDistance(land);

	return (x, z, edge, from, to, square) => {
		const share = smooth(from, from + Rise, edge) * (1 - smooth(to - Fade, to, edge));

		if (share === 0) {
			return 0;
		}

		let bump = 0;

		Humps.forEach(({size, height}, i) => {
			if (square < size * FinestShare) {
				bump += (noise((originX + x) / size + i * 37, (originZ + z) / size) - 0.5) * height;
			}
		});

		return bump === 0 ? 0 : bump * share * smooth(Calm[0], Calm[1], getCalmDistance(x, z));
	};
}

/** Meters to the nearest calm land, 0 inside; anything from `Calm[1]` on is the same */
function createCalmDistance({areas, lines}: CalmLand): (x: number, z: number) => number {
	const reach = Calm[1];
	const shapes = [
		...areas.map(rings => ({rings, isArea: true, extra: 0})),
		...lines.map(({points, halfWidth}) => ({rings: [points], isArea: false, extra: halfWidth}))
	].filter(({rings}) => rings[0]?.length > 1).map(shape => {
		const [xs, zs] = [0, 1].map(i => shape.rings[0].map(point => point[i]));
		const more = reach + shape.extra;
		const box = [Math.min(...xs) - more, Math.max(...xs) + more, Math.min(...zs) - more, Math.max(...zs) + more];

		return {...shape, box};
	});

	return (x, z) => {
		let nearest = reach;

		for (const {rings, isArea, extra, box} of shapes) {
			if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) {
				continue;
			}

			let isInside = false;

			for (const ring of rings) {
				for (let i = isArea ? 0 : 1, last = i === 0 ? ring.length - 1 : 0; i < ring.length; last = i++) {
					const [[ax, az], [bx, bz]] = [ring[last], ring[i]];
					const [dx, dz] = [bx - ax, bz - az];
					const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

					nearest = Math.min(nearest, Math.hypot(ax + dx * t - x, az + dz * t - z) - extra);

					if (isArea && az > z !== bz > z && x < ax + (z - az) / dz * dx) {
						isInside = !isInside;
					}
				}
			}

			if (isInside || nearest <= 0) {
				return 0;
			}
		}

		return nearest;
	};
}
