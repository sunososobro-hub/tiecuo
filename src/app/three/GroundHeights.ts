import * as THREE from 'three/webgpu';
import MathUtils from "~/lib/math/MathUtils";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Terrain from "~/app/objects/Terrain";
import {fillFineRing, fillRing, FineRings, RingCells, RingCorners} from "~/app/three/ringGrid";
import {LevelSquares} from "~/lib/earthworks/grid";

/** Corners of the finest ring from Mercator 0 to the edge of the world: they are the pixels of the height tiles of zoom 12 */
const HalfWorld = 2 ** 19;
const WorldSize = 40075016.68;
const FineZoom = 12;
const CoarseZoom = 9;
/** Tiles that arrive one after the other share an update. Milliseconds */
const RefillDelay = 250;

/**
 * The height of the ground around the camera, one layer of a texture for each ring. Both the ground and what lies on it
 * read it. The first `FineRings` have the roads cut into the land, the others are those of `Terrain`
 */
export default class GroundHeights {
	public readonly texture: any;
	/** South-west corners of the rings in meters, absolute */
	public readonly origins: {x: number; z: number}[] = [];
	public readonly cellSizes: number[] = [];
	private readonly keys: string[] = [];
	private tileCount: number = -1;
	private earthworksVersion: number = 0;
	private lastRefill: number = -Infinity;
	private isEnabled: boolean = true;
	private readonly scales: Map<number, number> = new Map();

	public constructor(private readonly terrainSystem: TerrainSystem, landRingCount: number) {
		const ringCount = FineRings + landRingCount;
		const data = new Float32Array(RingCorners ** 2 * 4 * ringCount);

		this.texture = new THREE.DataArrayTexture(data, RingCorners, RingCorners, ringCount);
		this.texture.format = THREE.RGBAFormat;
		this.texture.type = THREE.FloatType;
		this.texture.minFilter = THREE.NearestFilter;
		this.texture.magFilter = THREE.NearestFilter;
		this.texture.generateMipmaps = false;
		this.texture.needsUpdate = true;

		for (let i = 0; i < ringCount; i++) {
			this.origins.push({x: 0, z: 0});
			this.cellSizes.push(WorldSize / (HalfWorld * 2) * (i < FineRings ? 1 / LevelSquares[i] : 2 ** (i - FineRings)));
		}
	}

	public setEnabled(value: boolean): void {
		this.isEnabled = value;
		this.keys.length = 0;
	}

	public update(terrain: Terrain, camera: {x: number; z: number}, now: number): void {
		const {height0, height1} = this.terrainSystem.areaLoaders;
		const {earthworks} = this.terrainSystem.terrainHeightProvider;
		const tileCount = height0.loadedCount * 1000 + height1.loadedCount;

		if (now - this.lastRefill > RefillDelay) {
			if (tileCount !== this.tileCount) {
				this.tileCount = tileCount;
				this.earthworksVersion = earthworks.version;
				this.lastRefill = now;
				this.keys.length = 0;
			} else if (earthworks.version !== this.earthworksVersion) {
				this.earthworksVersion = earthworks.version;
				this.lastRefill = now;
				this.keys.fill('', 0, FineRings);
			}
		}

		for (let ring = 0; ring < this.origins.length; ring++) {
			const cell = this.cellSizes[ring];
			const [x, z] = ring < FineRings ?
				[camera.x, camera.z].map(v => Math.round(v / cell / 2) * 2 - RingCells / 2) :
				this.getCorner(terrain.children[ring - FineRings], cell);
			const key = `${x},${z}`;

			if (this.keys[ring] === key) {
				continue;
			}

			this.keys[ring] = key;
			this.origins[ring].x = x * cell;
			this.origins[ring].z = z * cell;
			this.fill(ring, x, z);
			this.texture.addLayerUpdate(ring);
			this.texture.needsUpdate = true;
		}
	}

	private getCorner({position, size}: {position: {x: number; z: number}; size: number}, cell: number): number[] {
		return [Math.round((position.x - size / 2) / cell), Math.round((position.z - size / 2) / cell)];
	}

	private fill(ring: number, x: number, z: number): void {
		const {data} = this.texture.image;
		const offset = ring * RingCorners ** 2 * 4;
		const landAt = this.isEnabled ? (cx: number, cz: number): number => this.getHeight(cx, cz) : (): number => 0;

		if (ring < FineRings) {
			const {earthworks} = this.terrainSystem.terrainHeightProvider;

			fillFineRing(data, offset, ring, x, z, landAt, (level, cx, cz, out) => {
				earthworks.read(level, cx, cz, out);
			});
			return;
		}

		const step = 2 ** (ring - FineRings);

		fillRing(data, offset, x, z, this.cellSizes[ring], (cx, cz) => landAt(cx * step, cz * step));
	}

	/** The ring a tile lies on, as in `Terrain.getTileParams`; the fine ones are found by each corner of it. -1 where nothing is drawn on the ground any more */
	public getRing(centerX: number, centerZ: number, tileSize: number): number {
		for (let ring = FineRings; ring < this.origins.length - 1; ring++) {
			const {x, z} = this.origins[ring];
			const size = this.cellSizes[ring] * RingCells;
			const margin = tileSize / 2;

			if (centerX > x - margin && centerX < x + size + margin && centerZ > z - margin && centerZ < z + size + margin) {
				return ring;
			}
		}

		return -1;
	}

	private getHeight(cornerX: number, cornerZ: number): number {
		const column = cornerZ + HalfWorld;
		const row = HalfWorld - cornerX - 1;
		const fine = this.terrainSystem.terrainHeightProvider.heightLoader.getBitmap(column >> 8, row >> 8, FineZoom, 1);

		if (fine) {
			return fine.data[(row & 255) * 256 + (column & 255)] * this.getScale(column >> 8, row >> 8, FineZoom);
		}

		const [x, y] = [column >> 2, row >> 2];
		const coarse = this.terrainSystem.areaLoaders.height1.getLoadedTile(x >> 9, y >> 9)?.data;

		return coarse ? coarse[(y & 511) * 512 + (x & 511)] * this.getScale(x >> 9, y >> 9, CoarseZoom) : 0;
	}

	/** Mercator stretches everything with the latitude, heights have to follow */
	private getScale(x: number, y: number, zoom: number): number {
		const key = y * 32 + zoom;

		if (!this.scales.has(key)) {
			this.scales.set(key, MathUtils.getMercatorScaleFactorForTile(x, y, zoom));
		}

		return this.scales.get(key);
	}
}
