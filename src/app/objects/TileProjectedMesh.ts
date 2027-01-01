import RenderableObject3D from "./RenderableObject3D";
import {Tile3DBuffersProjected} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import Vec3 from "~/lib/math/Vec3";

import {requestProjectedTextures} from "~/app/surfaces/requestMeshTextures";

export default class TileProjectedMesh extends RenderableObject3D {

	public constructor(private buffers: Tile3DBuffersProjected) {
		super();

		requestProjectedTextures(buffers.textureIdBuffer);

		const box = buffers.boundingBox;

		this.setBoundingBox(
			new Vec3(box.minX, box.minY, box.minZ),
			new Vec3(box.maxX, box.maxY, box.maxZ)
		);
	}

	public get data(): Tile3DBuffersProjected {
		return this.buffers;
	}

	/** Somebody else has copied the vertices: they are not kept twice */
	public release(): void {
		this.buffers = {
			...this.buffers,
			positionBuffer: new Float32Array(0),
			normalBuffer: new Float32Array(0),
			uvBuffer: new Float32Array(0),
			textureIdBuffer: new Uint8Array(0),
			far: null,
			flowBuffer: null
		};
	}
}
