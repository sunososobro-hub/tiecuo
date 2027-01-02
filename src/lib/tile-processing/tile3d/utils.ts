import type {WallBuffers} from "../../../../mapmoor/earthworks";
import Tile3DBuffers from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";

export function getTile3DBuffersTransferables(buffers: Tile3DBuffers): Transferable[] {
	const transferables: Transferable[] = [
		buffers.extruded.positionBuffer.buffer,
		buffers.extruded.uvBuffer.buffer,
		buffers.extruded.normalBuffer.buffer,
		buffers.extruded.textureIdBuffer.buffer,
		buffers.extruded.colorBuffer.buffer,
		buffers.extruded.idBuffer.buffer,
		buffers.extruded.offsetBuffer.buffer,
		buffers.extruded.localIdBuffer.buffer,
		buffers.extruded.flagBuffer.buffer,
		buffers.extruded.floorBuffer.buffer,
		buffers.projected.positionBuffer.buffer,
		buffers.projected.normalBuffer.buffer,
		buffers.projected.uvBuffer.buffer,
		buffers.projected.textureIdBuffer.buffer,
		buffers.hugging.positionBuffer.buffer,
		buffers.hugging.normalBuffer.buffer,
		buffers.hugging.uvBuffer.buffer,
		buffers.hugging.textureIdBuffer.buffer,
		buffers.terrainMask.positionBuffer.buffer,
		buffers.labels.position.buffer,
		buffers.labels.priority.buffer,
		buffers.roads.buffer
	];

	if (buffers.lanes) {
		transferables.push(buffers.lanes.buffer);
	}

	if (buffers.parking) {
		transferables.push(buffers.parking.buffer);
	}

	if (buffers.centreLines) {
		transferables.push(buffers.centreLines.buffer);
	}

	if (buffers.earthworks) {
		transferables.push(buffers.earthworks.index.buffer, buffers.earthworks.blocks.buffer);

		const {wallIndex, walls}: Partial<WallBuffers> = buffers.earthworks;

		if (walls) {
			transferables.push(wallIndex.buffer, walls.buffer);
		}
	}

	if (buffers.projected.flowBuffer) {
		transferables.push(buffers.projected.flowBuffer.buffer);
	}

	for (const far of [buffers.projected.far, buffers.hugging.far]) {
		if (far) {
			transferables.push(far.positionBuffer.buffer, far.normalBuffer.buffer, far.uvBuffer.buffer, far.textureIdBuffer.buffer);

			if (far.flowBuffer) {
				transferables.push(far.flowBuffer.buffer);
			}
		}
	}

	if (buffers.forestRoom) {
		transferables.push(buffers.forestRoom.buffer);
	}

	if (buffers.forestTypes) {
		transferables.push(buffers.forestTypes.buffer);
	}

	if (buffers.water) {
		transferables.push(buffers.water.buffer);
	}

	if (buffers.stairs) {
		transferables.push(buffers.stairs.buffer);
	}

	if (buffers.seaWalls) {
		transferables.push(buffers.seaWalls.buffer);
	}

	if (buffers.ledges) {
		transferables.push(buffers.ledges.buffer);
	}

	for (const instance of Object.values(buffers.instances)) {
		transferables.push(instance.interleavedBufferLOD0.buffer);
		transferables.push(instance.interleavedBufferLOD1.buffer);
	}

	return transferables;
}

/**
 * The picture number of a tree along a road (`streetTrees.ts`). Whatever reads a picture number drops the fraction: too far away for a
 * model it is the wide broadleaf, 2
 */
export const StreetTreePicture = 2.25;
/** The rounder one. An eighth: it has to be 2 when it is rounded too */
export const RoundStreetTreePicture = 2.125;
/** A conifer of a garden, far away the cedar, 1 */
export const ConiferPicture = 1.25;

export function getTreeTextureScaling(textureId: number): number {
	const lookup: Record<number, number> = {
		0: 1,
		1: 1,
		2: 1.175,
		3: 1
	};

	return lookup[Math.trunc(textureId)];
}