import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import InstancedObject from "~/app/objects/InstancedObject";
import {InstanceStructure, InstanceStructureSchemas} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

export default class GenericInstancedObject extends InstancedObject {
	protected schema = InstanceStructureSchemas[InstanceStructure.Generic]

	/** A picture of its own; without one the shared color palette is used */
	public picture: ImageBitmap = null;
	/**
	 * 1: cut-out leaves, seen from both sides, lit by their own normals, and not thinned out by distance.
	 * 2: whole plants as flat pictures, which also fade when seen from their edge.
	 * Also those of models/flatPlants.ts
	 */
	public foliage: 0 | 1 | 2 = 0;
	/** The name the map tiles have it under, for a level of detail of a plant (Plants.ts) */
	public standsFor: string = null;
	/** Called when its model is on the screen, with everything it needs sent to the graphics card */
	public onShown: () => void = null;
	/** Small things do without a shadow */
	public castsShadow: boolean = true;
	/** Stands in for the shadows of others: nobody sees the thing itself */
	public isShadowOnly: boolean = false;
	/** Not drawn when its radius over its distance is less than this, whatever the picture quality */
	public smallestSeen: number = 0;
	/** Fewer triangles that throw the shadow, in the place of the model itself */
	public shadowModel: ModelSourceBuffers = null;

	public constructor(instanceBuffers: ModelSourceBuffers) {
		super(instanceBuffers);
	}
}
