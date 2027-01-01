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
	// Stretched too, by one: `setInstances` puts that in. So both have the same shaders (#1330)
	[InstanceStructure.Generic]: [['place', 4, 0], ['turn', 1, 4], ['stretch', 3, 5]],
	[InstanceStructure.Tree]: [['place', 4, 0], ['turn', 1, 4], ['seed', 1, 5]],
	[InstanceStructure.Advanced]: [['place', 3, 0], ['stretch', 3, 3], ['turns', 3, 6]],
	[InstanceStructure.Stretched]: [['place', 4, 0], ['turn', 1, 4], ['stretch', 3, 5]]
};

export function createInstanceGeometry(model: ModelSourceBuffers, structure: InstanceStructure, count: number): any {
	const geometry = new THREE.InstancedBufferGeometry();
	const given = InstanceStructureSchemas[structure].componentsPerInstance;
	const stride = Math.max(...Layouts[structure].map(([, size, offset]) => offset + size));
	const room = Math.ceil(Math.max(1, count) * SpareInstances);
	const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(room * stride).fill(1), stride, 1);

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

	geometry.userData = {buffer, stride, given};

	return geometry;
}

/** False when there is no room for them */
export function setInstances(geometry: any, instances: Float32Array): boolean {
	const {buffer, stride, given} = geometry.userData;
	const {array} = buffer;
	const count = instances.length / given;

	if (count * stride > array.length) {
		return false;
	}

	if (given === stride) {
		array.set(instances);
	} else {
		// The rest of each is one already
		for (let i = 0, from = 0, to = 0; i < count; i++, to += stride - given) {
			for (let k = 0; k < given; k++) {
				array[to++] = instances[from++];
			}
		}
	}

	buffer.clearUpdateRanges();
	buffer.addUpdateRange(0, count * stride);
	buffer.needsUpdate = true;
	geometry.instanceCount = count;

	return true;
}
