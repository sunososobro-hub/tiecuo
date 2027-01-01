import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import {InstanceStructure, InstanceStructureSchemas} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

/** Each instance is wider, higher and deeper than the model in its own way: one window for walls of every width (#1330) */
export default class StretchedInstancedObject extends GenericInstancedObject {
	protected override schema = InstanceStructureSchemas[InstanceStructure.Stretched];
}
