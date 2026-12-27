import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";
import type {Forecourt, Ground, Point} from "~/lib/tile-processing/tile3d/taiwan/sidewalks";

// Concrete or paving stones before a house and beside the road (#465), see docs/map-rules.md. The first that says
// something counts: the object's own setting or surface, what lies beside, the use of the block, the building itself,
// and concrete where nothing is known. A concrete which is only guessed follows the
// stones beside it (#506, sidewalks.ts). All sizes are in meters

const Commerce = ['commercial', 'office', 'retail', 'mall', 'supermarket', 'department_store', 'hotel'];
const Public = [
	'government', 'civic', 'public', 'school', 'university', 'college', 'kindergarten', 'hospital', 'train_station',
	'transportation', 'museum', 'library'
];
const Homes = ['apartments', 'residential', 'house', 'detached', 'semidetached_house', 'terrace', 'dormitory', 'bungalow'];
/** Narrow streets among houses */
const Lanes = ['residential', 'living_street'];
/** A smaller shop or office is a shophouse like its neighbours */
const LargeArea = 400;
/** The block: the buildings with their middle this near */
const BlockReach = 60;
/** Less commercial floor than this does not make a commercial block */
const BlockCommerce = 1000;
/** A mapped sidewalk or plaza this near touches the forecourt */
const BesideReach = 2;

export interface ForecourtBuilding {
	outline: Point[];
	kind?: string;
	/** What the object itself asks for: its setting or surface tag */
	own?: 'paving_stones' | 'concrete';
}

interface Sized extends ForecourtBuilding {
	area: number;
	x: number;
	z: number;
}

function getArea(outline: Point[]): number {
	return Math.abs(outline.slice(1).reduce((sum, [x, z], i) => sum + outline[i][0] * z - x * outline[i][1], 0)) / 2;
}

function getDistance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/**
 * `footways` are paths mapped on their own (not the sidewalk a road is tagged with), `plazas` outlines of paved areas.
 * Returns what the ground at a place gets, see `Ground`
 */
export default function getForecourtRule(
	buildings: ForecourtBuilding[],
	footways: Point[][],
	plazas: Point[][]
): (place: Forecourt) => Ground {
	const sized: Sized[] = buildings.map(building => {
		const points = building.outline.slice(1);

		return {
			...building,
			area: getArea(building.outline),
			x: points.reduce((sum, p) => sum + p[0], 0) / points.length,
			z: points.reduce((sum, p) => sum + p[1], 0) / points.length
		};
	});
	const middles = new Grid<Sized>();
	const walks = new Grid<{a: Point; b: Point; isArea: boolean}>();
	const blocks = new Map<number, 'commerce' | 'homes' | null>();

	sized.forEach(building => middles.addAround(building, [[building.x, building.z]], 0));

	for (const [lines, isArea] of <const>[[footways, false], [plazas, true]]) {
		for (const line of lines) {
			line.slice(1).forEach((b, i) => walks.addAround({a: line[i], b, isArea}, [line[i], b], BesideReach));
		}
	}

	const getBlock = (x: number, z: number): 'commerce' | 'homes' | null => {
		let [total, commerce, homes] = [0, 0, 0];

		for (const b of middles.find(x - BlockReach, z - BlockReach, x + BlockReach, z + BlockReach)) {
			if (Math.hypot(b.x - x, b.z - z) <= BlockReach) {
				total += b.area;
				commerce += Commerce.includes(b.kind) || Public.includes(b.kind) ? b.area : 0;
				homes += Homes.includes(b.kind) ? b.area : 0;
			}
		}

		return commerce >= BlockCommerce && commerce > total / 2 ? 'commerce' : homes > total / 2 ? 'homes' : null;
	};

	const isBesideWalk = ({x, z, nx, nz, depth}: Forecourt): boolean => {
		for (let d = 0; d <= depth; d += BesideReach) {
			const [px, pz] = [x + nx * d, z + nz * d];

			if (plazas.some(plaza => isInsidePolygon(px, pz, plaza))) {
				return true;
			}

			for (const {a, b, isArea} of walks.find(px, pz, px, pz)) {
				// A path across the forecourt is a way to a door, not a sidewalk: only one along the road counts
				const across = Math.abs((b[0] - a[0]) * nx + (b[1] - a[1]) * nz) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);

				if ((isArea || across < 0.5) && getDistance(px, pz, a, b) <= BesideReach) {
					return true;
				}
			}
		}

		return false;
	};

	return (place: Forecourt): Ground => {
		const building = sized[place.building];

		if (building?.own) {
			return building.own === 'paving_stones';
		}

		if (isBesideWalk(place)) {
			return true;
		}

		let block = blocks.get(place.building);

		if (block === undefined) {
			block = building ? getBlock(building.x, building.z) : getBlock(place.x, place.z);

			if (building) {
				blocks.set(place.building, block);
			}
		}

		if (block !== null) {
			return block === 'commerce' || 'homes';
		}

		if (!Lanes.includes(place.roadClass) && !!building && building.area >= LargeArea &&
			(Commerce.includes(building.kind) || Public.includes(building.kind))) {
			return true;
		}

		return Homes.includes(building?.kind) ? 'homes' : 'guess';
	};
}
