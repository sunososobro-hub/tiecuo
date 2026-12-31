import Tile3DInstance, {Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import RoadSpace, {Point} from "~/lib/tile-processing/tile3d/taiwan/roadSpace";
import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";

// The one gate every standing thing of a tile goes through (#267), whether it is a point of OpenStreetMap or was made
// up here: what reaches onto a carriageway is pushed beside it, or left out when there is no room

/**
 * Things that are on a road by right, or do not stand on the ground: wires overhead, boards and houses (the outline of
 * a house is the map's own), scooters parked at the roadside
 */
const Exempt = /^(wire|house|shopSign|scooter)/;
/** How far from a road's edge the middle of a thing stays, metres. A type not listed gets `DefaultClearance` */
const Clearances: Partial<Record<Tile3DInstanceType, number>> = {
	hydrant: 0.35, utilityPole: 0.3, trafficLight: 0.4, flowerPot: 0.35,
	streetLamp: 0.3, transformerBox: 0.4, mailboxPair: 0.35, trafficCone: 0.2, litter_bricks: 0.3, litter_glass: 0.3, litter_paper: 0.3, trash_bags: 0.3, tree: 0.5, shrubbery: 0.6, betelPalm: 0.5, banana: 1, rice: 1.3, acacia: 1, riverRocks: 1.5, giantTaro: 1,
	adColumn: 0.7, bench: 1, picnicTable: 1.2, busStop: 1.2, memorial: 1, statueSmall: 1, statueBig: 2,
	sculpture: 2, windTurbine: 4, towerCrane: 4, trackedCrane: 4, transmissionTower: 5
};
const DefaultClearance = 0.5;
/** Plants of a wood or an orchard: one that is moved needs this much room to the others, or it is left out */
const Plants = new Set<Tile3DInstanceType>(['tree', 'shrubbery', 'betelPalm', 'banana', 'rice', 'acacia', 'riverRocks', 'giantTaro']);
const PlantGap = 2;
/** Turned to look at the road again once moved */
const FacingRoad = new Set<Tile3DInstanceType>([
	'bench', 'picnicTable', 'busStop', 'memorial', 'statueSmall', 'statueBig', 'sculpture'
]);

export function getClearance(type: Tile3DInstanceType): number | null {
	return Exempt.test(type) ? null : Clearances[type] ?? DefaultClearance;
}

/**
 * `space` is in metres; instances are in map units, `scale` of them to a metre. Moved ones take the height of their
 * new spot. `heights` wants x, z pairs in map units and answers in metres
 */
export default async function keepOffRoads(
	instances: Tile3DInstance[],
	space: RoadSpace,
	scale: number,
	heights: (positions: Float64Array) => Promise<Float64Array>
): Promise<Tile3DInstance[]> {
	const moved: {instance: Tile3DInstance; to: Point}[] = [];
	// Where the plants stand that need no moving, so that the moved ones do not crowd the roadside
	const planted = new Grid<Point>();
	const plant = (p: Point): void => planted.add(p, p[0], p[1], p[0], p[1]);
	const isCrowded = ([x, z]: Point): boolean => Array.from(planted.find(x - PlantGap, z - PlantGap, x + PlantGap, z + PlantGap))
		.some(other => Math.hypot(other[0] - x, other[1] - z) < PlantGap);

	for (const {instanceType, x, z} of instances) {
		if (Plants.has(instanceType) && space.gap(x / scale, z / scale) >= getClearance(instanceType)) {
			plant([x / scale, z / scale]);
		}
	}

	const kept = instances.filter(instance => {
		const radius = getClearance(instance.instanceType);

		if (radius === null) {
			return true;
		}

		const [x, z] = [instance.x / scale, instance.z / scale];
		const to = space.place(x, z, radius);

		if (!to) {
			return false;
		}

		if (to[0] !== x || to[1] !== z) {
			if (Plants.has(instance.instanceType)) {
				if (isCrowded(to)) {
					return false;
				}

				plant(to);
			}

			moved.push({instance, to});
		}

		return true;
	});

	if (moved.length === 0) {
		return kept;
	}

	const found = await heights(new Float64Array(moved.flatMap(({instance, to}) =>
		[instance.x, instance.z, to[0] * scale, to[1] * scale])));

	moved.forEach(({instance, to}, i) => {
		// What stood above the ground stays as far above it
		instance.y += (found[i * 2 + 1] - found[i * 2]) * scale;
		instance.x = to[0] * scale;
		instance.z = to[1] * scale;

		const road = FacingRoad.has(instance.instanceType) && space.nearest(...to);

		if (road) {
			instance.rotation = -Math.atan2(road[1] - to[1], road[0] - to[0]) + Math.PI / 2;
		}
	});

	return kept;
}
