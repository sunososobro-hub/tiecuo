import * as THREE from 'three/webgpu';
import {Tile3DBuffersExtruded, Tile3DBuffersProjected} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {InstanceStructure, InstanceStructureSchemas} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import {getGroundRuns, GroundKind, GroundRun} from "~/app/three/projectedRuns";
import {createRingGeometry} from "~/app/three/ringGrid";

/** Room for more of the same model, so that the buffer is not made again with every one that comes into view */
const SpareInstances = 1.5;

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

function setBounds(geometry: any, {minX, minY, minZ, maxX, maxY, maxZ}: Tile3DBuffersExtruded['boundingBox']): void {
	geometry.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
	geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
}

export function createTerrainGeometry(ringCount: number): any {
	const {position, index} = createRingGeometry(ringCount);
	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
	geometry.setIndex(new THREE.BufferAttribute(index, 1));

	return geometry;
}

export function createHouseGeometry(data: Tile3DBuffersExtruded): any {
	const geometry = new THREE.BufferGeometry();
	const count = data.positionBuffer.length / 3;
	const paint = new Uint8Array(count * 4);

	for (let i = 0; i < count; i++) {
		paint[i * 4] = data.colorBuffer[i * 3];
		paint[i * 4 + 1] = data.colorBuffer[i * 3 + 1];
		paint[i * 4 + 2] = data.colorBuffer[i * 3 + 2];
	}

	geometry.setAttribute('position', new THREE.BufferAttribute(data.positionBuffer, 3));
	geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvBuffer, 2));
	geometry.setAttribute('normalId', new THREE.BufferAttribute(packNormalId(data.normalBuffer, data.textureIdBuffer), 4, true));
	geometry.setAttribute('paint', new THREE.BufferAttribute(paint, 4, true));
	setBounds(geometry, data.boundingBox);

	return geometry;
}

/** @param value 255 hides the vertices, 0 shows them again */
export function setHidden(geometry: any, start: number, count: number, value: number): void {
	const {paint} = geometry.attributes;

	for (let i = start; i < start + count; i++) {
		paint.array[i * 4 + 3] = value;
	}

	paint.addUpdateRange(start * 4, count * 4);
	paint.needsUpdate = true;
}

/** One geometry for each run; they share their buffers */
export function createGroundGeometries(data: Omit<Tile3DBuffersProjected, 'flowBuffer'> & {flowBuffer?: Int8Array}): {run: GroundRun; geometry: any}[] {
	const position = new THREE.BufferAttribute(data.positionBuffer, 3);
	const uv = new THREE.BufferAttribute(data.uvBuffer, 2);
	const normalId = new THREE.BufferAttribute(packNormalId(data.normalBuffer, data.textureIdBuffer), 4, true);

	let flow: any = null;

	return getGroundRuns(data.textureIdBuffer).map(run => {
		const geometry = new THREE.BufferGeometry();

		geometry.setAttribute('position', position);
		geometry.setAttribute('uv', uv);
		geometry.setAttribute('normalId', normalId);

		if (run.kind === GroundKind.Water) {
			flow ??= new THREE.BufferAttribute(data.flowBuffer ?? new Int8Array(data.textureIdBuffer.length * 4), 4, true);
			geometry.setAttribute('flow', flow);
		}

		geometry.setDrawRange(run.start, run.count);
		setBounds(geometry, data.boundingBox);

		return {run, geometry};
	});
}

const Layouts: Record<InstanceStructure, [name: string, size: number, offset: number][]> = {
	[InstanceStructure.Generic]: [['place', 4, 0], ['turn', 1, 4]],
	[InstanceStructure.Tree]: [['place', 4, 0], ['turn', 1, 4], ['seed', 1, 5]],
	[InstanceStructure.Advanced]: [['place', 3, 0], ['stretch', 3, 3], ['turns', 3, 6]]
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

	if (structure === InstanceStructure.Generic) {
		geometry.setAttribute(
			'color',
			new THREE.BufferAttribute(model.color ?? new Float32Array(model.position.length).fill(1), 3)
		);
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
