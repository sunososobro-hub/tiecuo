import RenderableObject3D from "~/app/objects/RenderableObject3D";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import {InstanceStructureSchema} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

export default abstract class InstancedObject extends RenderableObject3D {
	protected abstract schema: InstanceStructureSchema;
	protected instanceBuffers: ModelSourceBuffers;
	private interleavedBuffer: Float32Array = new Float32Array(1);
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
	}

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