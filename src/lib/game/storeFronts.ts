// Where a convenience store front stands (#183): on the wall of the building next to the store's point on the map

/** `a` has warm colors, `b` cool ones */
export type StoreFront = 'a' | 'b';

/** Width of the model in metres */
export const FrontWidth = 8;
/** 估：窄於這樣的牆不掛店面 */
const MinWall = 5;
/** 估：店家的點離牆多遠以內才算這棟 */
const WallReach = 20;
/** 估：牆外這幾公尺都要空著，才不會開在防火巷裡 */
const Outside = [1, 5];

/** The two big chains each always get the same colors, so that they can be told apart; others are split by their id */
export function getStoreFront(tags: Record<string, string>, id: number): StoreFront {
	const names = [tags.brand, tags['brand:en'], tags.name, tags['name:en'], tags.operator].join(' ');

	if (/7\s*-?\s*(eleven|11)|統一超商/i.test(names)) {
		return 'a';
	}

	if (/全家|family\s*-?\s*mart/i.test(names)) {
		return 'b';
	}

	return id % 2 === 0 ? 'a' : 'b';
}

/**
 * The two takes on the fronts (#183 and the one drawn after a reference picture, #184) side by side, on open ground
 * in the test area (docs/test-area.md). From west to east, facing south; everywhere else the #183 fronts are used.
 */
export const Showcase = ([
	['storeFrontA', 121.146599],
	['storeFrontAGemini', 121.146713],
	['storeFrontB', 121.146827],
	['storeFrontBGemini', 121.146941]
] as const).map(([model, lon]) => ({model, lat: 24.913759, lon, rotation: -Math.PI / 2}));

export interface Spot {
	x: number;
	z: number;
	/** Which way the front faces, for the instance shader */
	rotation: number;
	/** Of the model: below 1 on a wall narrower than the front */
	size: number;
}

/**
 * The wall nearest to the point, of those wide enough with open ground before them.
 * @param triangles x, y, z of each corner, as the buildings are drawn: outward when turning left
 * @param scale map units per metre
 * @param blocked anything else that stands there: the townhouses are not among the triangles
 */
export function findFrontWall(
	triangles: ArrayLike<number>, x: number, z: number, scale: number,
	blocked: (x: number, z: number) => boolean = (): boolean => false
): Spot | null {
	const walls: {ax: number; az: number; bx: number; bz: number; nx: number; nz: number; distance: number}[] = [];
	const roofs: number[] = [];
	const reach = WallReach * scale;

	for (let i = 0; i + 9 <= triangles.length; i += 9) {
		const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => triangles[i + k]);

		if (Math.min(ax, bx, cx) > x + reach || Math.max(ax, bx, cx) < x - reach ||
			Math.min(az, bz, cz) > z + reach || Math.max(az, bz, cz) < z - reach) {
			continue;
		}

		const ux = bx - ax, uy = by - ay, uz = bz - az;
		const vx = cx - ax, vy = cy - ay, vz = cz - az;
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
		const length = Math.hypot(nx, ny, nz);

		if (length === 0) {
			continue;
		}

		if (Math.abs(ny) / length > 0.2) {
			roofs.push(ax, az, bx, bz, cx, cz);
			continue;
		}

		const [p, q] = [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]]
			.map(([px, pz, qx, qz]) => [[px, pz], [qx, qz]])
			.reduce((a, b) => (
				Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) > Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]) ? b : a
			));
		const dx = q[0] - p[0], dz = q[1] - p[1];
		const wide = Math.hypot(dx, dz);

		if (wide < MinWall * scale) {
			continue;
		}

		const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (wide * wide)));
		const distance = Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z);

		if (distance <= reach) {
			const flat = Math.hypot(nx, nz);
			walls.push({ax: p[0], az: p[1], bx: q[0], bz: q[1], nx: nx / flat, nz: nz / flat, distance});
		}
	}

	const covered = (px: number, pz: number): boolean => {
		for (let i = 0; i < roofs.length; i += 6) {
			const side = (a: number, b: number): number => (
				(roofs[i + b] - roofs[i + a]) * (pz - roofs[i + a + 1]) - (roofs[i + b + 1] - roofs[i + a + 1]) * (px - roofs[i + a])
			);
			const [d, e, f] = [side(0, 2), side(2, 4), side(4, 0)];

			if ((d > 0 && e > 0 && f > 0) || (d < 0 && e < 0 && f < 0)) {
				return true;
			}
		}

		return false;
	};

	for (const {ax, az, bx, bz, nx, nz} of walls.sort((a, b) => a.distance - b.distance)) {
		const dx = bx - ax, dz = bz - az;
		const wide = Math.hypot(dx, dz);
		const size = Math.min(1, wide / (FrontWidth * scale));
		const half = FrontWidth * size * scale / 2;
		// as near to the point as the front can be without hanging over an end of the wall
		const along = Math.max(half, Math.min(wide - half, ((x - ax) * dx + (z - az) * dz) / wide));
		const mx = ax + dx / wide * along, mz = az + dz / wide * along;

		const open = Outside.every(out => {
			const px = mx + nx * out * scale, pz = mz + nz * out * scale;

			return !covered(px, pz) && !blocked(px, pz);
		});

		if (open) {
			return {x: mx, z: mz, rotation: Math.atan2(nx, nz), size};
		}
	}

	return null;
}
