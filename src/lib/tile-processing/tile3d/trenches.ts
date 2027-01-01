import getMapmoor from "~/lib/mapmoor";
import type Earthworks from "~/lib/earthworks/Earthworks";
import {useEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import WaterFlow from "~/lib/tile-processing/tile3d/flow";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

// Ditches with a depth (#1156). mapmoor digs them (`digDitches`, src/tile3d/shore/ditches.ts there); here they are only put into the tile,
// beside the flat strips of `DitchHandler`, which stay for the distance

/** Meters from the land to the bed */
export const TrenchDepth = 0.75;
/** `getShoreMarks` of mapmoor: the V of the water in a trench, and of its concrete, which is less by a quarter of its depth. The shaders are made before the map code comes: trenches.test.ts */
export const TrenchFlag = 3;
export const TrenchMark = -64;

export default function digTrenches(
	collection: Tile3DFeatureCollection, ditches: VectorPolyline[], others: VectorPolyline[], flow: WaterFlow, earthworks: Earthworks, scale: number
): void {
	if (ditches.length === 0) {
		return;
	}

	const {digDitches} = getMapmoor();
	const {ground, concrete, opening, cutGround} = useEarthworks(earthworks, () => digDitches({
		lines: <Parameters<typeof digDitches>[0]['lines']>ditches, others: <Parameters<typeof digDitches>[0]['lines']>others, flow, scale, sizes: {depth: TrenchDepth},
		materialNumbers: ShoreNumbers
	}));

	if (!concrete) {
		return;
	}

	collection.projected = cutGround(collection.projected);
	collection.projected.push(...ground.map(toBox));
	collection.hugging.push(toBox(concrete));
	collection.trenches = opening;
}

/** The rim of a ditch beside its water, as `DitchWall` of mapmoor. Meters */
const Rim = 0.3;
/** Smaller shrubbery instances are the clumps of weeds of the town (`plantPlacing.ts`), `scale` (already in map units) of the 7.4 m of a cluster across */
const [WeedScale, ClusterHalf] = [0.5, 3.7];

/** Takes away the clumps of weeds that would hang into a ditch: mapmoor keeps them clear of roads and areas only (mapmoor#82) */
export function keepWeedsOffDitches<T extends {type: string; instanceType?: string; x: number; z: number; scale?: number}>(
	instances: T[], ditches: VectorPolyline[], scale: number
): T[] {
	const isOver = ({x, z, scale: size}: T): boolean => ditches.some(({nodes, descriptor}) => nodes.some((b, i) => {
		const a = nodes[Math.max(0, i - 1)];
		const [dx, dz] = [b.x - a.x, b.y - a.y];
		const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz || 1)));

		return Math.hypot(a.x + dx * t - x, a.y + dz * t - z) < (descriptor.width / 2 + Rim) * scale + size * ClusterHalf;
	}));

	return ditches.length === 0 ? instances :
		instances.filter(thing => !(thing.instanceType === 'shrubbery' && thing.scale < WeedScale && isOver(thing)));
}
