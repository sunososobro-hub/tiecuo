import RenderableObject3D from "./RenderableObject3D";
import Vec3 from "~/lib/math/Vec3";
import {Tile3DBuffersExtruded} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";

interface MeshDisplayBufferPatch {
	start: number;
	size: number;
	value: number;
}

import {requestExtrudedTextures} from "~/app/surfaces/requestMeshTextures";

export default class TileExtrudedMesh extends RenderableObject3D {
	private meshDisplayBufferPatches: MeshDisplayBufferPatch[] = [];

	public constructor(private buffers: Tile3DBuffersExtruded) {
		super();

		requestExtrudedTextures(buffers.textureIdBuffer);

		const box = buffers.boundingBox;

		this.setBoundingBox(
			new Vec3(box.minX, box.minY, box.minZ),
			new Vec3(box.maxX, box.maxY, box.maxZ)
		);
	}

	/** Triangles in tile coordinates, for walking into them */
	public get positions(): Float32Array {
		return this.buffers.positionBuffer;
	}

	public get data(): Tile3DBuffersExtruded {
		return this.buffers;
	}

	public addDisplayBufferPatch(patch: MeshDisplayBufferPatch): void {
		this.meshDisplayBufferPatches.push(patch);
	}

	/** For an engine that keeps its own copy of what is shown */
	public takeDisplayBufferPatches(): MeshDisplayBufferPatch[] {
		return this.meshDisplayBufferPatches.splice(0);
	}
}
