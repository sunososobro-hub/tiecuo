import Coast from "~/lib/earthworks/coast";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import {clipToTile} from "~/lib/tile-processing/tile3d/quayWalls";

// What is fixed to the edge of a quay (#915): bollards on top to tie boats to, old tyres on the wall against their
// bumping. They go by the edges of the coast alone, so every harbour of the map has them. Meters

type Point = [number, number];

export const BollardSpacing = 12;
export const FenderSpacing = 5;
/** A bollard stands so far behind the edge: just inside the curb */
const BollardInset = 0.75;
/** Below the top of the quay: the eyes of the chains, the highest of the fender, stay under its curb */
const FenderDepth = 1.25;
/** Out from the edge: nearer than this the wall hides the tyre (seen in pictures) */
const FenderOut = 0.3;
/** Places are tried so often along an edge */
const Step = 1;

export interface Fitting {
	type: 'bollard' | 'tyreFender';
	/** Where it is drawn, and where the quay under it is measured: tile units */
	at: Point;
	ground: Point;
	rotation: number;
}

/** @param size of the tile, `scale` map units to a meter. `isClear` says where nothing is in the way of a bollard */
export function getFittingPlaces(coast: Pick<Coast, 'getQuayEdges' | 'isWater'>, size: number, scale: number, isClear: (at: Point) => boolean = (): boolean => true): Fitting[] {
	const places: Fitting[] = [];
	const taken: Record<Fitting['type'], Point[]> = {bollard: [], tyreFender: []};
	// An edge is only as long as a piece of the outline, so the spacing is kept by what is there already
	const take = (type: Fitting['type'], [x, z]: Point, spacing: number): boolean => {
		if (taken[type].some(([px, pz]) => Math.hypot(px - x, pz - z) < spacing * scale)) {
			return false;
		}

		taken[type].push([x, z]);
		return true;
	};

	for (const edge of coast.getQuayEdges()) {
		const piece = clipToTile(edge, size);

		if (!piece) {
			continue;
		}

		const [a, b] = piece;
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
		let [nx, nz] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];

		if (!coast.isWater((a[0] + b[0]) / 2 + nx * 0.1 * scale, (a[1] + b[1]) / 2 + nz * 0.1 * scale)) {
			[nx, nz] = [-nx, -nz];
		}

		const rotation = Math.atan2(nx, nz);
		const count = Math.ceil(length / (Step * scale));

		for (let i = 0; i < count; i++) {
			const t = (i + 0.5) / count;
			const point: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
			const out = (meters: number): Point => [point[0] + nx * meters * scale, point[1] + nz * meters * scale];
			const inside = out(-BollardInset);

			if (!coast.isWater(...inside) && isClear(inside) && take('bollard', inside, BollardSpacing)) {
				places.push({type: 'bollard', at: inside, ground: inside, rotation});
			}

			// Only where there is water to hang over
			if (coast.isWater(...out(0.5)) && take('tyreFender', point, FenderSpacing)) {
				places.push({type: 'tyreFender', at: out(FenderOut), ground: out(-BollardInset), rotation});
			}
		}
	}

	return places;
}

/** @param heights wants x, z pairs in map units and answers in meters, as for the other instances */
export default async function getQuayFittings(
	coast: Coast, size: number, scale: number, heights: (positions: Float64Array) => Promise<Float64Array>, isClear?: (at: Point) => boolean
): Promise<Tile3DInstance[]> {
	const places = getFittingPlaces(coast, size, scale, isClear);

	if (places.length === 0) {
		return [];
	}

	const ground = await heights(new Float64Array(places.flatMap(place => place.ground)));

	return places.map(({type, at, rotation}, i): Tile3DInstance => ({
		type: 'instance',
		instanceType: type,
		x: at[0],
		y: (ground[i] - (type === 'tyreFender' ? FenderDepth : 0)) * scale,
		z: at[1],
		scale,
		rotation
	}));
}
