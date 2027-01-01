import * as THREE from 'three/webgpu';
import {Tile3DBuffersExtruded} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {InstanceStructure, InstanceStructureSchemas} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import {HouseLayout, packHouses, VertexArrays} from "~/app/three/vertexPacking";
import {createRingGeometry, FineRings} from "~/app/three/ringGrid";

/** Room for more of the same model, so that the buffer is not made again with every one that comes into view */
const SpareInstances = 1.5;

export function createTerrainGeometry(ringCount: number): any {
	const {position, index, blocks} = createRingGeometry(ringCount, FineRings);
	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
	geometry.setIndex(new THREE.BufferAttribute(index, 1));
	geometry.userData.blocks = blocks;

	return geometry;
}

/** For the hollow houses around the walking person, which change as one mesh */
export function createHouseGeometry(data: Tile3DBuffersExtruded, isHidden: boolean = false): any {
	return createPackedGeometry(packHouses(data, isHidden), HouseLayout);
}

export function createPackedGeometry(arrays: VertexArrays, layout: Record<string, number>): any {
	const geometry = new THREE.BufferGeometry();

	for (const [name, numbers] of Object.entries(layout)) {
		geometry.setAttribute(name, new THREE.BufferAttribute(arrays[name], numbers, arrays[name] instanceof Uint8Array));
	}

	return geometry;
}

const Layouts: Record<InstanceStructure, [name: string, size: number, offset: number][]> = {
	[InstanceStructure.Generic]: [['place', 4, 0], ['turn', 1, 4]],
	[InstanceStructure.Tree]: [['place', 4, 0], ['turn', 1, 4], ['seed', 1, 5]],
	[InstanceStructure.Advanced]: [['place', 3, 0], ['stretch', 3, 3], ['turns', 3, 6]],
	[InstanceStructure.Stretched]: [['place', 4, 0], ['turn', 1, 4], ['stretch', 3, 5]]
};

export function createInstanceGeometry(model: ModelSourceBuffers, structure: InstanceStructure, count: number): any {
	const geometry = new THREE.InstancedBufferGeometry();
	const stride = InstanceStructureSchemas[structure].componentsPerInstance;
	const room = Math.ceil(Math.max(1, count) * SpareInstances);
	const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(room * stride), stride, 1);

	buffer.setUsage(THREE.DynamicDrawUsage);
	geometry.setIndex(new THREE.BufferAttribute(model.indices, 1));
	geometry.setAttribute('position', new THREE.BufferAttribute(model.position, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(model.normal, 3));
	geometry.setAttribute('uv', new THREE.BufferAttribute(model.uv, 2));

	if (structure === InstanceStructure.Generic || structure === InstanceStructure.Stretched) {
		geometry.setAttribute(
			'color',
			new THREE.BufferAttribute(model.color ?? new Float32Array(model.position.length).fill(1), 3)
		);
	}

	if (model.surface) {
		geometry.setAttribute('spatialUv', new THREE.BufferAttribute(model.surface.uv, 2));
		geometry.setAttribute('surfaceMask', new THREE.BufferAttribute(model.surface.mask, 1));
	}

	for (const [name, size, offset] of Layouts[structure]) {
		geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset));
	}

	geometry.userData = {buffer, stride};

	return geometry;
}

/** False when there is no room for them */
export function setInstances(geometry: any, instances: Float32Array): boolean {
	const {buffer, stride} = geometry.userData;

	if (instances.length > buffer.array.length) {
		return false;
	}

	buffer.array.set(instances);
	buffer.clearUpdateRanges();
	buffer.addUpdateRange(0, instances.length);
	buffer.needsUpdate = true;
	geometry.instanceCount = instances.length / stride;

	return true;
}
