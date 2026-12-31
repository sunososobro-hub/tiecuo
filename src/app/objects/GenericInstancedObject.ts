import AbstractMesh from "~/lib/renderer/abstract-renderer/AbstractMesh";
import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import {RendererTypes} from "~/lib/renderer/RendererTypes";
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
	 * 3: whole plants as a picture that turns to the camera, lit by `normals` (models/flatPlants.ts). New engine only
	 */
	public foliage: 0 | 1 | 2 | 3 = 0;
	/** Normal map that goes with the picture of `foliage` 3 */
	public normals: ImageBitmap = null;
	/** New engine: called when its model is on the screen, with everything it needs sent to the graphics card */
	public onShown: () => void = null;
	/** Small things do without a shadow in the new engine */
	public castsShadow: boolean = true;
	/** New engine: not drawn when its radius over its distance is less than this, whatever the picture quality */
	public smallestSeen: number = 0;
	/** Fewer triangles that throw the shadow in the new engine, in the place of the model itself */
	public shadowModel: ModelSourceBuffers = null;

	public constructor(instanceBuffers: ModelSourceBuffers) {
		super(instanceBuffers);
	}

	protected createMesh(renderer: AbstractRenderer): AbstractMesh {
		return renderer.createMesh({
			indexed: true,
			indices: this.instanceBuffers.indices,
			instanceCount: this.instanceCount,
			instanced: true,
			attributes: [
				renderer.createAttribute({
					name: 'position',
					size: 3,
					type: RendererTypes.AttributeType.Float32,
					format: RendererTypes.AttributeFormat.Float,
					normalized: false,
					buffer: renderer.createAttributeBuffer({
						data: this.instanceBuffers.position
					})
				}),
				renderer.createAttribute({
					name: 'normal',
					size: 3,
					type: RendererTypes.AttributeType.Float32,
					format: RendererTypes.AttributeFormat.Float,
					normalized: false,
					buffer: renderer.createAttributeBuffer({
						data: this.instanceBuffers.normal
					})
				}),
				renderer.createAttribute({
					name: 'uv',
					size: 2,
					type: RendererTypes.AttributeType.Float32,
					format: RendererTypes.AttributeFormat.Float,
					normalized: false,
					buffer: renderer.createAttributeBuffer({
						data: this.instanceBuffers.uv
					})
				}),
				renderer.createAttribute({
					name: 'color',
					size: 3,
					type: RendererTypes.AttributeType.Float32,
					format: RendererTypes.AttributeFormat.Float,
					normalized: false,
					buffer: renderer.createAttributeBuffer({
						data: this.instanceBuffers.color ??
							new Float32Array(this.instanceBuffers.position.length).fill(1)
					})
				}),
				renderer.createAttribute({
					name: 'instancePosition',
					size: 3,
					type: RendererTypes.AttributeType.Float32,
					format: RendererTypes.AttributeFormat.Float,
					normalized: false,
					instanced: true,
					stride: 5 * 4,
					offset: 0,
					buffer: this.interleavedAttributeBuffer
				}),
				renderer.createAttribute({
					name: 'instanceScale',
					size: 1,
					type: RendererTypes.AttributeType.Float32,
					format: RendererTypes.AttributeFormat.Float,
					normalized: false,
					instanced: true,
					stride: 5 * 4,
					offset: 3 * 4,
					buffer: this.interleavedAttributeBuffer
				}),
				renderer.createAttribute({
					name: 'instanceRotation',
					size: 1,
					type: RendererTypes.AttributeType.Float32,
					format: RendererTypes.AttributeFormat.Float,
					normalized: false,
					instanced: true,
					stride: 5 * 4,
					offset: 4 * 4,
					buffer: this.interleavedAttributeBuffer
				})
			]
		});
	}
}