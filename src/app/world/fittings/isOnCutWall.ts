import type {Vertex} from "~/app/world/interiors/openBuilding";
import {FittingKind, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";
import {BalconySize, PipeHeight} from "~/lib/tile-processing/tile3d/wallAddons";
import {ShutterSize} from "~/lib/tile-processing/tile3d/wallShutters";

interface Hung {
	kind: FittingKind;
	x: number;
	y: number;
	z: number;
	rotation: number;
	wider: number;
	higher: number;
}

/** So much of the thing, from its middle, has to have the wall behind it */
const Inset = 0.96;
/** How far off the wall counts as on it, meters */
const OffWall = 0.08;

/** To each side, and from which height to which over its place, meters */
export function getReach(kind: FittingKind): [half: number, bottom: number, top: number] {
	if (kind.startsWith('window')) {
		const [width, height] = WindowSizes[kind.replace('Caged', '') as keyof typeof WindowSizes];

		// A cage is wider, and hangs a little lower
		return kind.endsWith('Caged') ? [width / 2 + 0.18, -0.14, height + 0.1] : [width / 2, 0, height];
	}

	if (kind === 'pipe') {
		return [0.3, 0, PipeHeight];
	}

	if (kind === 'shutter') {
		return [ShutterSize.half, 0, ShutterSize.height];
	}

	return kind === 'balcony' ? [BalconySize.half, BalconySize.bottom, BalconySize.top] : [0.52, -0.36, 0.56];
}

/**
 * Of a building that made room for a shop: is there still wall behind all of this (#1330). The floors over the shop keep what hangs there.
 * A pipe goes, and a shutter: they come down to the ground, and there the shop is
 *
 * @param left what is left of the building, three for each triangle, in the tile like the thing itself
 */
export default function isOnCutWall({kind, x, y, z, rotation, wider, higher}: Hung, left: readonly Vertex[], scale: number): boolean {
	if (kind === 'pipe' || kind === 'shutter') {
		return false;
	}

	const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
	const [half, bottom, top] = getReach(kind);
	const [wide, middle, high] = [half * wider * Inset, (bottom + top) / 2 * higher, (top - bottom) / 2 * higher * Inset].map(v => v * scale);
	const waiting = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([p, q]) => [p * wide, middle + q * high]);

	for (let i = 0; i + 3 <= left.length && waiting.length; i += 3) {
		const corners = [0, 1, 2].map(k => {
			const [px, py, pz] = left[i + k].position;

			return [(px - x) * cos - (pz - z) * sin, py - y, (px - x) * sin + (pz - z) * cos];
		});

		if (corners.some(([, , off]) => Math.abs(off) > OffWall * scale)) {
			continue;
		}

		for (let p = waiting.length - 1; p >= 0; p--) {
			const [s, h] = waiting[p];
			const sides = corners.map(([ax, ay], k) => {
				const [bx, by] = corners[(k + 1) % 3];

				return (bx - ax) * (h - ay) - (by - ay) * (s - ax);
			});

			if (sides.every(side => side >= -1e-4) && sides.some(side => side > 1e-4) || sides.every(side => side <= 1e-4) && sides.some(side => side < -1e-4)) {
				waiting.splice(p, 1);
			}
		}
	}

	return waiting.length === 0;
}
