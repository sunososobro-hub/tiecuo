import {SeaBarrierKind} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";

/** The types of layer `seaBarrier` of our tiles (tools/map/profile.py, #1081) */
const Kinds: Record<string, SeaBarrierKind> = {
	seaBreakwater: 'breakwater',
	seaGroyne: 'groyne',
	seaWall: 'seawall'
};

/** What a feature says of a wall against the sea, line or area; null when it is none. `surface` comes with the geometry */
export default function getSeaBarrier(tags: VectorTile.FeatureTags): {
	type: 'seaBarrier'; barrierKind: SeaBarrierKind; width?: number; material?: string;
} | null {
	const type = <string>tags.type;

	if (!Object.prototype.hasOwnProperty.call(Kinds, type)) {
		return null;
	}

	return {
		type: 'seaBarrier',
		barrierKind: Kinds[type],
		...(tags.width ? {width: <number>tags.width} : {}),
		...(tags.material ? {material: <string>tags.material} : {})
	};
}
