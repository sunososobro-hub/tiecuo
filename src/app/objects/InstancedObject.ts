import RenderableObject3D from "~/app/objects/RenderableObject3D";
import AbstractMesh from "~/lib/renderer/abstract-renderer/AbstractMesh";
import AbstractRenderer from "~/lib/renderer/abstract-renderer/AbstractRenderer";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import {InstanceStructureSchema} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import AbstractAttributeBuffer from "~/lib/renderer/abstract-renderer/AbstractAttributeBuffer";
import {RendererTypes} from "~/lib/renderer/RendererTypes";

export default abstract class InstancedObject extends RenderableObject3D {
	protected abstract schema: InstanceStructureSchema;
	public mesh: AbstractMesh = null;
	protected instanceBuffers: ModelSourceBuffers;
	private interleavedBuffer: Float32Array = new Float32Array(1);
	protected interleavedAttributeBuffer: AbstractAttributeBuffer = null;
	public instanceCount: number = 0;
	private placedAt: [x: number, y: number, z: number] = [NaN, 0, 0];

	protected constructor(instanceBuffers: ModelSourceBuffers) {
		super();
		this.instanceBuffers = instanceBuffers;
	}

	public get model(): ModelSourceBuffers {
		return this.instanceBuffers;
	}

	public get instances(): Float32Array {
		return this.interleavedBuffer;
	}

	public setInstancesInterleavedBuffer(interleavedBuffer: Float32Array): void {
		this.interleavedBuffer = interleavedBuffer;
		this.instanceCount = interleavedBuffer.length / this.schema.componentsPerInstance;

		if (this.mesh && this.interleavedAttributeBuffer) {
			this.interleavedAttributeBuffer.setData(this.interleavedBuffer);
			this.mesh.instanceCount = this.instanceCount;
		}
	}

	/**
	 * For whoever works out the places in every frame: nearly always they are those of the last one, and everything that follows from new
	 * ones (who sees them, sending them to the graphics card) is saved (#598). Set `position` first
	 */
	public placeInstances(places: number[]): void {
		const {x, y, z} = this.position;
		const last = this.interleavedBuffer;
		const [lastX, lastY, lastZ] = this.placedAt;

		if (x === lastX && y === lastY && z === lastZ && places.length === last.length &&
			this.instanceCount === places.length / this.schema.componentsPerInstance &&
			places.every((value, i) => Math.fround(value) === last[i])) {
			return;
		}

		this.placedAt = [x, y, z];
		this.setInstancesInterleavedBuffer(new Float32Array(places));
	}

	public setModel(instanceBuffers: ModelSourceBuffers): void {
		this.instanceBuffers = instanceBuffers;

		// Will be created again before the next frame
		this.mesh?.delete();
		this.mesh = null;
		this.interleavedAttributeBuffer = null;
	}

	public isMeshReady(): boolean {
		return this.mesh !== null;
	}

	public updateMesh(renderer: AbstractRenderer): void {
		if (!this.mesh) {
			this.interleavedAttributeBuffer = renderer.createAttributeBuffer({
				data: this.interleavedBuffer,
				usage: RendererTypes.BufferUsage.DynamicDraw
			});

			this.mesh = this.createMesh(renderer);
		}
	}

	protected abstract createMesh(renderer: AbstractRenderer): AbstractMesh;

	public getInstancesAABB(interleavedBuffer: Float32Array): AABB3D {
		const modelBoundingBox = this.instanceBuffers.boundingBox;
		const totalBoundingBox = new AABB3D();

		const size = this.schema.componentsPerInstance;
		const components: number[] = new Array(size);

		for (let i = 0; i < interleavedBuffer.length; i += size) {
			for (let k = 0; k < size; k++) {
				components[k] = interleavedBuffer[i + k];
			}

			const transformed = this.schema.transformBoundingBox(modelBoundingBox, components);
			totalBoundingBox.includeAABB(transformed);
		}

		return totalBoundingBox;
	}
}