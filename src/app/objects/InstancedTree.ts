import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import InstancedObject from "~/app/objects/InstancedObject";
import {InstanceStructure, InstanceStructureSchemas} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

export default class InstancedTree extends InstancedObject {
	protected schema = InstanceStructureSchemas[InstanceStructure.Tree];

	public constructor(instanceBuffers: ModelSourceBuffers) {
		super(instanceBuffers);
	}
}
