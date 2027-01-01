import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import InstancedObject from "~/app/objects/InstancedObject";
import {InstanceStructure, InstanceStructureSchemas} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

export default class AdvancedInstancedObject extends InstancedObject {
	protected schema = InstanceStructureSchemas[InstanceStructure.Advanced];

	public constructor(instanceBuffers: ModelSourceBuffers) {
		super(instanceBuffers);
	}
}
