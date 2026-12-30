import type {WallBuffers} from "~/lib/earthworks/coast";
import MathUtils from "~/lib/math/MathUtils";
import Tile3DExtrudedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DExtrudedGeometry";
import Tile3DBuffers from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import {VectorNodeDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

export function applyMercatorFactorToExtrudedFeatures(extruded: Tile3DExtrudedGeometry[], x: number, y: number, zoom: number): void {
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, zoom);

	for (const geometry of extruded) {
		geometry.boundingBox.min.y *= scale;
		geometry.boundingBox.max.y *= scale;

		for (let i = 1; i < geometry.positionBuffer.length; i += 3) {
			geometry.positionBuffer[i] *= scale;
		}
	}
}

/**
 * U range of the road texture for these lanes. The whole number in front carries the lanes and the seed
 * (3 * (forward + 9 * backward + 81 * seed) + 1, seed 0..7; times 3 because a wide road spans -0.5..1.5): the texture repeats, so the picture is the same,
 * and projected.frag reads from it where the edges of the road are.
 */
export function getRoadUV(lanesForward: number, lanesBackward: number, seed: number = 0, hasCenterLine: boolean = true): {minX: number; maxX: number} {
	const texLanes = 8;
	const laneMarkWidth = 1 / texLanes * 0.05;
	const laneWidth = 1 / texLanes;

	lanesForward = Math.min(texLanes, lanesForward);
	lanesBackward = Math.min(texLanes, lanesBackward);

	const minLane = -lanesForward;
	const maxLane = lanesBackward;

	const min = minLane * laneWidth + 0.5;
	const max = maxLane * laneWidth + 0.5;

	const code = 3 * (lanesForward + 9 * lanesBackward + 81 * (Math.abs(Math.floor(seed)) % 8 + (hasCenterLine ? 0 : 8))) + 1;

	return {
		minX: code + min + laneMarkWidth,
		maxX: code + max - laneMarkWidth
	};
}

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
		buffers.extruded.noHomeBuffer.buffer,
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

	if (buffers.water) {
		transferables.push(buffers.water.buffer);
	}

	for (const instance of Object.values(buffers.instances)) {
		transferables.push(instance.interleavedBufferLOD0.buffer);
		transferables.push(instance.interleavedBufferLOD1.buffer);
	}

	return transferables;
}

export function getTreeTextureIdFromType(type: VectorNodeDescriptor['treeType']): number[] {
	const lookup: Record<VectorNodeDescriptor['treeType'], number[]> = {
		beech: [0],
		fir: [1],
		linden: [2],
		oak: [2],
		genericBroadleaved: [0, 0, 2, 2, 3],
		genericNeedleleaved: [1]
	};

	return lookup[type] ?? lookup.genericBroadleaved;
}

/** What grows in a mapped forest: the same, without the banyan (3), a temple tree with a red cloth around its trunk */
export function getForestTextureIdFromType(type: VectorNodeDescriptor['treeType']): number[] {
	return getTreeTextureIdFromType(type).filter(id => id !== 3);
}

export function getTreeHeightRangeFromTextureId(textureId: number): [number, number] {
	const lookup: Record<number, [number, number]> = {
		0: [9, 14],
		1: [15, 22],
		2: [8, 12],
		3: [9, 14]
	};

	return lookup[textureId];
}

export function getTreeTextureScaling(textureId: number): number {
	const lookup: Record<number, number> = {
		0: 1,
		1: 1,
		2: 1.175,
		3: 1
	};

	return lookup[textureId];
}