import {EarthworksBuffers} from "~/lib/earthworks/Earthworks";
import Object3D from "~/lib/core/Object3D";
import MathUtils from "~/lib/math/MathUtils";
import Camera from "~/lib/core/Camera";
import Vec2 from "~/lib/math/Vec2";
import TileExtrudedMesh from "./TileExtrudedMesh";
import TileProjectedMesh from "./TileProjectedMesh";
import TileLabelBuffers from "./TileLabelBuffers";
import Tile3DBuffers, {
	Tile3DBuffersExtruded,
	Tile3DBuffersLabels
} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import TileHuggingMesh from "~/app/objects/TileHuggingMesh";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {
	InstanceStructureSchemas,
	Tile3DInstanceLODConfig,
	Tile3DInstanceType
} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import InstancedObject from "~/app/objects/InstancedObject";
import TerrainMask from "~/app/objects/TerrainMask";
import EventEmitter from "~/app/EventEmitter";
import {OpenedBuilding, Vertex} from "~/app/world/interiors/openBuilding";

export type InstanceBufferInterleaved = Float32Array;

export type TileInstanceBuffers = Map<Tile3DInstanceType, {
	rawLOD0: InstanceBufferInterleaved;
	rawLOD1: InstanceBufferInterleaved;
	transformedLOD0: InstanceBufferInterleaved;
	transformedLOD1: InstanceBufferInterleaved;
	transformOriginLOD0: Vec2;
	transformOriginLOD1: Vec2;
	boundingBoxLOD0: AABB3D;
	boundingBoxLOD1: AABB3D;
}>;

export default class Tile extends Object3D {
	private static counter = 0;

	public readonly x: number;
	public readonly y: number;
	public readonly localId: number;

	public readonly emitter: EventEmitter<{
		delete: () => void;
	}> = new EventEmitter();

	public readonly buildingLocalToPackedMap: Map<number, number> = new Map();
	public readonly buildingPackedToLocalMap: Map<number, number> = new Map();
	public readonly buildingOffsetMap: Map<number, [number, number]> = new Map();
	/** Buildings whose use says nobody lives there */
	public readonly nonHomes: Set<number> = new Set();
	/** Where cars drive, see `unpackRoads` */
	public roads: Float32Array = null;
	/** How roads change the land here, null where they do not */
	public earthworks: EarthworksBuffers = null;
	/** Where the wood stands, see `forestRoom.ts`; null without one */
	public forestRoom: Uint8Array = null;
	/** Where water is seen, see `waterMap.ts`; null without any */
	public water: Uint8Array = null;
	public readonly buildingVisibilityMap: Map<number, boolean> = new Map();

	public inFrustum: boolean = true;
	public distanceToCamera: number = null;
	public disposed = false;
	public readonly labelBuffersList: TileLabelBuffers[] = [];
	public labelsAABB: AABB3D = null;
	public readonly instanceBuffers: TileInstanceBuffers = new Map();

	public extrudedMesh: TileExtrudedMesh;
	public projectedMesh: TileProjectedMesh;
	public huggingMesh: TileHuggingMesh;
	public terrainMaskMesh: TerrainMask;
	/** The buildings around the walking person, hollow. Drawn instead of their solid selves */
	public interiorMesh: TileExtrudedMesh;
	public readonly interiors: OpenedBuilding[] = [];
	private readonly openedBuildings: Set<number> = new Set();
	private isChangingInteriors: boolean = false;
	/** What is left of the buildings that have a shop in them (#243), three vertices per triangle. Drawn with the interiors */
	public readonly cutBuildings: Map<number, Vertex[]> = new Map();
	/** The shops, for walking into them: nine numbers per triangle, in tile coordinates */
	public readonly shopTriangles: Float32Array[] = [];
	/** The pavements the shops stand on, seen from above, and how high they are */
	public readonly shopFloors: {floor: number[][][]; floorHeight: number}[] = [];

	public readonly usedHeightTiles: Vec2[] = [];

	public terrainMaskSliceIndex: number = null;

	public constructor(x: number, y: number) {
		super();

		this.x = x;
		this.y = y;

		this.localId = Tile.counter++;

		if (Tile.counter > 65535) {
			Tile.counter = 0;
		}

		this.updatePosition();
	}

	private updatePosition(): void {
		const positionInMeters = MathUtils.tile2meters(this.x, this.y + 1);

		this.position.set(positionInMeters.x, 0, positionInMeters.y);
		this.updateMatrix();
	}

	public load(buffers: Tile3DBuffers, instancedObjects: Map<string, InstancedObject>): void {
		this.updateExtrudedGeometryOffsets(buffers.extruded);
		this.roads = buffers.roads;
		this.earthworks = buffers.earthworks;
		this.forestRoom = buffers.forestRoom;
		this.water = buffers.water;

		this.extrudedMesh = new TileExtrudedMesh(buffers.extruded);
		this.projectedMesh = new TileProjectedMesh(buffers.projected);
		this.huggingMesh = new TileHuggingMesh(buffers.hugging);
		this.terrainMaskMesh = new TerrainMask(buffers.terrainMask.positionBuffer);

		this.add(this.extrudedMesh, this.projectedMesh, this.huggingMesh);
		this.updateLabelBufferList(buffers.labels);

		for (const [key, instanceBuffers] of Object.entries(buffers.instances)) {
			const LOD0 = instanceBuffers.interleavedBufferLOD0;
			const LOD1 = instanceBuffers.interleavedBufferLOD1;

			this.instanceBuffers.set(key as Tile3DInstanceType, {
				rawLOD0: LOD0,
				rawLOD1: LOD1,
				transformedLOD0: new Float32Array(LOD0),
				transformedLOD1: new Float32Array(LOD1),
				transformOriginLOD0: new Vec2(NaN, NaN),
				transformOriginLOD1: new Vec2(NaN, NaN),
				boundingBoxLOD0: instancedObjects.get(key).getInstancesAABB(LOD0),
				boundingBoxLOD1: instancedObjects.get(key).getInstancesAABB(LOD1)
			});
		}
	}

	/** Takes one thing away, or puts it back: 0 is not seen and not bumped into. `at` is where it starts in the buffer */
	public setInstanceScale(instanceName: Tile3DInstanceType, at: number, scale: number): void {
		const buffers = this.instanceBuffers.get(instanceName);
		buffers.rawLOD0[at + 3] = scale;
		// copied when the tile was loaded: only the place is worked out anew
		buffers.transformedLOD0[at + 3] = scale;
	}

	public getInstancesBoundingBox(instanceName: Tile3DInstanceType, lod: number): AABB3D {
		const buffers = this.instanceBuffers.get(instanceName);

		if (!buffers) {
			return null;
		}

		const lodKey = lod === 0 ? 'LOD0' : 'LOD1';

		return buffers[`boundingBox${lodKey}`];
	}

	public getInstanceBufferWithTransform(instanceName: Tile3DInstanceType, lod: number, origin: Vec2): InstanceBufferInterleaved {
		const buffers = this.instanceBuffers.get(instanceName);

		if (!buffers) {
			return null;
		}

		const lodKey = lod === 0 ? 'LOD0' : 'LOD1';
		const transformed = buffers[`transformed${lodKey}`];
		const transformOrigin = buffers[`transformOrigin${lodKey}`];

		if (transformOrigin.equals(origin)) {
			return transformed;
		}

		const raw = buffers[`raw${lodKey}`];
		const config = Tile3DInstanceLODConfig[instanceName];
		const structure = InstanceStructureSchemas[config.structure];

		for (let i = 0; i < raw.length; i += structure.componentsPerInstance) {
			transformed[i] = raw[i] - origin.x + this.position.x;
			transformed[i + 2] = raw[i + 2] - origin.y + this.position.z;
		}

		transformOrigin.x = origin.x;
		transformOrigin.y = origin.y;

		return transformed;
	}

	private updateLabelBufferList(buffers: Tile3DBuffersLabels): void {
		for (let i = 0; i < buffers.text.length; i++) {
			const text = buffers.text[i];
			const priority = buffers.priority[i];
			const mercatorScale = MathUtils.getMercatorScaleFactorForTile(this.x, this.y, 16);
			const x = this.position.x + buffers.position[i * 3];
			const y = this.position.y + buffers.position[i * 3 + 1] * mercatorScale;
			const z = this.position.z + buffers.position[i * 3 + 2];

			const label = new TileLabelBuffers({
				text,
				priority,
				x,
				y,
				z
			});
			this.labelBuffersList.push(label);
		}

		const box = buffers.boundingBox;
		this.labelsAABB = new AABB3D(
			new Vec3(box.minX, box.minY, box.minZ),
			new Vec3(box.maxX, box.maxY, box.maxZ)
		);
	}

	public updateDistanceToCamera(camera: Camera): void {
		const worldPosition = MathUtils.tile2meters(this.x + 0.5, this.y + 0.5);
		this.distanceToCamera = Math.sqrt((worldPosition.x - camera.position.x) ** 2 + (worldPosition.y - camera.position.z) ** 2);
	}

	private updateExtrudedGeometryOffsets(extrudedBuffers: Tile3DBuffersExtruded): void {
		const ids = extrudedBuffers.idBuffer;
		const offsets = extrudedBuffers.offsetBuffer;
		const vertexCount = extrudedBuffers.positionBuffer.length / 3;

		for (let i = 0; i < ids.length; i += 2) {
			const id = MathUtils.shiftLeft(ids[i + 1] & 0x7FFFF, 32) + ids[i];
			const type = ids[i + 1] >> 19;

			const packedId = Tile.packFeatureId(id, type);

			const offset = offsets[i / 2];
			const nextOffset = offsets[i / 2 + 1] || vertexCount;
			this.buildingLocalToPackedMap.set(i / 2, packedId);
			this.buildingPackedToLocalMap.set(packedId, i / 2);
			this.buildingOffsetMap.set(packedId, [offset, nextOffset - offset]);
			this.buildingVisibilityMap.set(packedId, true);

			if (extrudedBuffers.noHomeBuffer[i / 2]) {
				this.nonHomes.add(packedId);
			}
		}
	}

	/** Swaps one solid building for its hollow self */
	public addInterior(packedId: number, interior: OpenedBuilding): void {
		this.hideBuilding(packedId);
		this.openedBuildings.add(packedId);
		this.interiors.push(interior);
		this.updateInteriorMesh();
	}

	/** All opened buildings are solid again */
	public closeInteriors(): void {
		for (const id of this.openedBuildings) {
			if (!this.cutBuildings.has(id)) {
				this.showBuilding(id);
			}
		}

		this.openedBuildings.clear();
		this.interiors.length = 0;
		this.updateInteriorMesh();
	}

	/** Swaps solid buildings for what is left of them. Close the interiors first */
	public cut(buildings: Map<number, Vertex[]>): void {
		for (const [id, vertices] of buildings) {
			if (this.isBuildingVisible(id)) {
				this.hideBuilding(id);
			}

			this.cutBuildings.set(id, vertices);
		}

		this.updateInteriorMesh();
	}

	/** Another tile draws them now */
	public forgetCuts(ids: Iterable<number>): void {
		let isChanged = false;

		for (const id of ids) {
			isChanged = this.cutBuildings.delete(id) || isChanged;
		}

		if (isChanged) {
			this.updateInteriorMesh();
		}
	}

	/** Takes away the street things and townhouses for which `isGone` says yes */
	public removeInstances(isGone: (type: Tile3DInstanceType, x: number, z: number) => boolean): void {
		for (const [type, buffers] of this.instanceBuffers) {
			const {structure} = Tile3DInstanceLODConfig[type];
			const size = InstanceStructureSchemas[structure].componentsPerInstance;

			for (const lod of ['LOD0', 'LOD1'] as const) {
				const raw = buffers[`raw${lod}`];
				const kept: number[] = [];

				for (let i = 0; i < raw.length; i += size) {
					if (!isGone(type, raw[i], raw[i + 2])) {
						kept.push(i);
					}
				}

				if (kept.length * size === raw.length) {
					continue;
				}

				const left = new Float32Array(kept.length * size);

				kept.forEach((from, i) => left.set(raw.subarray(from, from + size), i * size));
				buffers[`raw${lod}`] = left;
				buffers[`transformed${lod}`] = left.slice();
				buffers[`transformOrigin${lod}`] = new Vec2(NaN, NaN);
			}
		}
	}

	/** Several changes to the interiors and cuts, with one new mesh at the end instead of one for each */
	public changeInteriors(change: () => void): void {
		this.isChangingInteriors = true;

		try {
			change();
		} finally {
			this.isChangingInteriors = false;
			this.updateInteriorMesh();
		}
	}

	private updateInteriorMesh(): void {
		if (this.isChangingInteriors) {
			return;
		}

		const parts = [...this.interiors.map(i => i.vertices), ...this.cutBuildings.values()];
		const count = parts.reduce((sum, vertices) => sum + vertices.length, 0);
		const boundingBox = {minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity};

		if (this.interiorMesh) {
			this.remove(this.interiorMesh);
			this.interiorMesh.dispose();
			this.interiorMesh = null;
		}

		if (count === 0) {
			return;
		}

		// Straight into the buffers: again for every house that opens while one walks (#617)
		const positionBuffer = new Float32Array(count * 3);
		const uvBuffer = new Float32Array(count * 2);
		const normalBuffer = new Float32Array(count * 3);
		const colorBuffer = new Uint8Array(count * 3);
		const textureIdBuffer = new Uint8Array(count);
		const localIdBuffer = new Uint32Array(count);
		let i = 0;

		for (const vertices of parts) {
			for (const {position, uv, normal, color, textureId, localId} of vertices) {
				const [x, y, z] = position;

				for (let k = 0; k < 3; k++) {
					positionBuffer[i * 3 + k] = position[k];
					normalBuffer[i * 3 + k] = normal[k];
					colorBuffer[i * 3 + k] = color[k];
				}

				uvBuffer[i * 2] = uv[0];
				uvBuffer[i * 2 + 1] = uv[1];
				textureIdBuffer[i] = textureId;
				localIdBuffer[i] = localId;

				boundingBox.minX = Math.min(boundingBox.minX, x);
				boundingBox.minY = Math.min(boundingBox.minY, y);
				boundingBox.minZ = Math.min(boundingBox.minZ, z);
				boundingBox.maxX = Math.max(boundingBox.maxX, x);
				boundingBox.maxY = Math.max(boundingBox.maxY, y);
				boundingBox.maxZ = Math.max(boundingBox.maxZ, z);
				i++;
			}
		}

		this.interiorMesh = new TileExtrudedMesh({
			positionBuffer, uvBuffer, normalBuffer, colorBuffer, textureIdBuffer, localIdBuffer,
			idBuffer: new Uint32Array(0),
			noHomeBuffer: new Uint8Array(0),
			offsetBuffer: new Uint32Array(0),
			boundingBox
		});
		this.add(this.interiorMesh);
		this.interiorMesh.updateMatrix();
		this.interiorMesh.updateMatrixWorld();
	}

	public hideBuilding(id: number): void {
		const [start, size] = this.buildingOffsetMap.get(id);

		this.extrudedMesh.addDisplayBufferPatch({start, size, value: 255});
		this.buildingVisibilityMap.set(id, false);
	}

	public showBuilding(id: number): void  {
		const [start, size] = this.buildingOffsetMap.get(id);

		this.extrudedMesh.addDisplayBufferPatch({start, size, value: 0});
		this.buildingVisibilityMap.set(id, true);
	}

	public isBuildingVisible(id: number): boolean {
		return this.buildingVisibilityMap.get(id);
	}

	/** Not left to another tile: solid, opened or cut */
	public isDrawnHere(id: number): boolean {
		return this.isBuildingVisible(id) || this.openedBuildings.has(id) || this.cutBuildings.has(id);
	}

	public dispose(): void  {
		this.disposed = true;

		if (this.extrudedMesh) {
			this.extrudedMesh.dispose();
			this.extrudedMesh = null;
		}

		if (this.interiorMesh) {
			this.interiorMesh.dispose();
			this.interiorMesh = null;
		}

		if (this.projectedMesh) {
			this.projectedMesh.dispose();
			this.projectedMesh = null;
		}

		if (this.huggingMesh) {
			this.huggingMesh.dispose();
			this.huggingMesh = null;
		}

		if (this.parent) {
			this.parent.remove(this);
		}

		this.emitter.emit('delete');
	}

	public static packFeatureId(id: number, type: number): number {
		return MathUtils.shiftLeft(type, 51) + id;
	}

	public static unpackFeatureId(packedId: number): [number, number] {
		const type = MathUtils.shiftRight(packedId, 51);
		let id = packedId;

		if (id >= 2 ** 52) {
			id -= 2 ** 52;
		}
		if (id >= 2 ** 51) {
			id -= 2 ** 51;
		}

		return [type, id];
	}
}
