import Earthworks, {Lie} from "~/lib/earthworks/Earthworks";
import {CellSize, LevelSquares, TileCells} from "~/lib/earthworks/grid";

// Where the land was changed (lib/earthworks) it is drawn on finer squares, and what lies on it has to be cut along
// the same ones. Squares in which it stays plain are left whole

/** Place in the tile and what the picture has there */
export type Corner = [x: number, z: number, u: number, v: number];

export interface CutGeometry {
	position: number[];
	uv: number[];
	/** Of made ground, 0..1; always 0 for what is not soft */
	share: number[];
}

let current: Earthworks = null;

/** For the tile whose features are being built, right now and not across an `await` */
export function useEarthworks<T>(earthworks: Earthworks, build: () => T): T {
	current = earthworks;

	try {
		return build();
	} finally {
		current = null;
	}
}

/** That of the tile being built, for what mapmoor cuts itself */
export const getEarthworks = (): Earthworks => current;

export function isCellChanged(cellX: number, cellZ: number): boolean {
	return current !== null && current.hasCell(cellX, cellZ);
}

/** The part of a triangle in one changed cell. isSoft: plants and water, which end where the ground is made */
export function cutInCell(
	corners: Corner[], cellX: number, cellZ: number, isSoft: boolean, out: CutGeometry, isWater: boolean = false
): void {
	const [x, z] = [cellX * CellSize, cellZ * CellSize];
	const polygon = clip(clip(clip(clip(corners, 1, 0, x), -1, 0, -x - CellSize), 0, 1, z), 0, -1, -z - CellSize);

	// The sea is level, whatever the ground does below it (seaSurface.ts)
	if (isWater && corners.every(([cx, cz]) => current.isSea(cx, cz))) {
		addPolygon(polygon, false, out);

		return;
	}

	cutInSquare(polygon, cellX * LevelSquares[0], cellZ * LevelSquares[0], LevelSquares[0], isSoft, out);
}

/** size: squares of the finest grid along a side */
function cutInSquare(polygon: Corner[], cornerX: number, cornerZ: number, size: number, isSoft: boolean, out: CutGeometry): void {
	if (polygon.length < 3) {
		return;
	}

	const unit = CellSize / LevelSquares[0];
	const lie = current.getLie(cornerX, cornerZ, size);

	if (isSoft && lie & Lie.Bare) {
		return;
	}

	if (size > 1 && (!(lie & Lie.Plain) || isSoft && lie & Lie.HasEdge)) {
		const half = size / 2;
		const [x, z] = [(cornerX + half) * unit, (cornerZ + half) * unit];

		for (const [toX, sideX] of [[0, -1], [half, 1]]) {
			const strip = clip(polygon, sideX, 0, sideX * x);

			for (const [toZ, sideZ] of [[0, -1], [half, 1]]) {
				cutInSquare(clip(strip, 0, sideZ, sideZ * z), cornerX + toX, cornerZ + toZ, half, isSoft, out);
			}
		}

		return;
	}

	// The diagonal the ground has in this square: along it x - z or x + z stays the same
	const isRising = (cornerX / size + cornerZ / size & 1) === 0;
	const turn = isRising ? -1 : 1;
	const limit = (cornerX + turn * cornerZ + (isRising ? 0 : size)) * unit;

	addPolygon(clip(polygon, 1, turn, limit), isSoft, out);
	addPolygon(clip(polygon, -1, -turn, -limit), isSoft, out);
}

/** Keeps what lies where x * nx + z * nz is at least `limit` */
function clip(polygon: Corner[], nx: number, nz: number, limit: number): Corner[] {
	const kept: Corner[] = [];

	for (let i = 0; i < polygon.length; i++) {
		const [a, b] = [polygon[i === 0 ? polygon.length - 1 : i - 1], polygon[i]];
		const [da, db] = [a[0] * nx + a[1] * nz - limit, b[0] * nx + b[1] * nz - limit];

		if (da * db < 0) {
			const t = da / (da - db);

			kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]);
		}

		if (db >= 0) {
			kept.push(b);
		}
	}

	return kept;
}

function addPolygon(polygon: Corner[], isSoft: boolean, out: CutGeometry): void {
	for (let i = 2; i < polygon.length; i++) {
		const [a, b, c] = [polygon[0], polygon[i - 1], polygon[i]];
		const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

		if (Math.abs(area) < 1e-3) {
			continue;
		}

		// Seen from above
		for (const [x, z, u, v] of area < 0 ? [a, b, c] : [a, c, b]) {
			out.position.push(x, 0, z);
			out.uv.push(u, v);
			out.share.push(isSoft ? current.getShareAt(x, z) : 0);
		}
	}
}
