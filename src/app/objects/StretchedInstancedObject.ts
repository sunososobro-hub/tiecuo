import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import {InstanceStructure, InstanceStructureSchemas} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

/** Each instance is wider, higher and deeper than the model in its own way: one window for walls of every width (#1330) */
export default class StretchedInstancedObject extends GenericInstancedObject {
	protected override schema = InstanceStructureSchemas[InstanceStructure.Stretched];
}

/** Places of a `GenericInstancedObject` as this one has them, each as large as the model is */
export function stretchNone(places: Float32Array): Float32Array {
	const [from, to] = [InstanceStructure.Generic, InstanceStructure.Stretched].map(structure => InstanceStructureSchemas[structure].componentsPerInstance);
	const stretched = new Float32Array(places.length / from * to).fill(1);

	for (let i = 0; i < places.length / from; i++) {
		for (let k = 0; k < from; k++) {
			stretched[i * to + k] = places[i * from + k];
		}
	}

	return stretched;
}
