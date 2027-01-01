import RenderableObject3D from "./RenderableObject3D";
import {Tile3DBuffersHugging} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import Vec3 from "~/lib/math/Vec3";
import {readGardenWalls} from "~/app/controls/gardenWalls";

import {requestProjectedTextures} from "~/app/surfaces/requestMeshTextures";

export default class TileHuggingMesh extends RenderableObject3D {
	private keptWalls: Float32Array = null;

	public constructor(private buffers: Tile3DBuffersHugging) {
		super();

		requestProjectedTextures(buffers.textureIdBuffer);

		const box = buffers.boundingBox;

		this.setBoundingBox(
			new Vec3(box.minX, box.minY, box.minZ),
			new Vec3(box.maxX, box.maxY, box.maxZ)
		);
	}

	public get data(): Tile3DBuffersHugging {
		return this.buffers;
	}

	/** The garden walls among them, for the camera (#950) */
	public get walls(): Float32Array {
		return this.keptWalls ??= readGardenWalls(this.buffers);
	}

	/** Somebody else has copied the vertices: they are not kept twice */
	public release(): void {
		void this.walls;
		this.buffers = {
			...this.buffers,
			positionBuffer: new Float32Array(0),
			normalBuffer: new Float32Array(0),
			uvBuffer: new Float32Array(0),
			textureIdBuffer: new Uint8Array(0),
			far: null
		};
	}
}
