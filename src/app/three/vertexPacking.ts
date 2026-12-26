import {Tile3DBuffersExtruded, Tile3DBuffersProjected} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import {GroundKind, GroundRun} from "~/app/three/projectedRuns";

/** In the place of the number of a tile: not drawn */
export const Nobody = 255;

/** The numbers for each vertex, by name of the attribute */
export type VertexArrays = Record<string, Float32Array | Uint8Array>;

/** Normal and texture in four bytes instead of thirteen */
export function packNormalId(normals: Float32Array, ids: Uint8Array): Uint8Array {
	const packed = new Uint8Array(ids.length * 4);

	for (let i = 0; i < ids.length; i++) {
		packed[i * 4] = normals[i * 3] * 127 + 128.5;
		packed[i * 4 + 1] = normals[i * 3 + 1] * 127 + 128.5;
		packed[i * 4 + 2] = normals[i * 3 + 2] * 127 + 128.5;
		packed[i * 4 + 3] = ids[i];
	}

	return packed;
}

/** What a house has for each vertex, for `TilePages`. The fourth byte of `paint` is the number of its tile */
export const HouseLayout = {position: 3, uv: 2, normalId: 4, paint: 4};
export const HouseOwner: [string, number] = ['paint', 3];

export function packHouses(data: Tile3DBuffersExtruded, slot: number): VertexArrays {
	const count = data.positionBuffer.length / 3;
	const paint = new Uint8Array(count * 4);

	for (let i = 0; i < count; i++) {
		paint[i * 4] = data.colorBuffer[i * 3];
		paint[i * 4 + 1] = data.colorBuffer[i * 3 + 1];
		paint[i * 4 + 2] = data.colorBuffer[i * 3 + 2];
		paint[i * 4 + 3] = slot;
	}

	return {
		position: data.positionBuffer,
		uv: data.uvBuffer,
		normalId: packNormalId(data.normalBuffer, data.textureIdBuffer),
		paint
	};
}

/** The same for what lies on the ground. Its normal points up or lies flat, so y can be worked out: in its place is the number of the tile */
export const GroundLayout = {position: 3, uv: 2, normalId: 4};
export const GroundOwner: [string, number] = ['normalId', 1];

/** Water also has where it runs to, see `Tile3DProjectedGeometry.flowBuffer`; 128 stands for 0 */
export const WaterLayout = {...GroundLayout, flow: 4};

type GroundData = Omit<Tile3DBuffersProjected, 'flowBuffer'> & {flowBuffer?: Int8Array};

export function packGround(data: GroundData, {kind, start, count}: GroundRun, slot: number): VertexArrays {
	const end = start + count;
	const normalId = packNormalId(data.normalBuffer.subarray(start * 3, end * 3), data.textureIdBuffer.subarray(start, end));

	for (let i = 0; i < count; i++) {
		normalId[i * 4 + 1] = slot;
	}

	return {
		position: data.positionBuffer.subarray(start * 3, end * 3),
		uv: data.uvBuffer.subarray(start * 2, end * 2),
		normalId,
		...(kind === GroundKind.Water && {
			flow: Uint8Array.from({length: count * 4}, (_, i) => (data.flowBuffer?.[start * 4 + i] ?? 0) + 128)
		})
	};
}
