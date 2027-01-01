import * as THREE from 'three/webgpu';
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Terrain from "~/app/objects/Terrain";
import {isIslandGround} from "~/app/three/islandGround";
import {cutRing, fillFineRing, fillRing, fillWalls, FineRings, GroundCut, RingCells, RingCorners} from "~/app/three/ringGrid";
import {CellSize, LevelSquares} from "~/lib/earthworks/grid";

/** Corners of the finest ring from Mercator 0 to the edge of the world: they are the pixels of the height tiles of zoom 12 */
const HalfWorld = 2 ** 19;
const WorldSize = 40075016.68;
const FineZoom = 12;
const CoarseZoom = 9;
/** Tiles that arrive one after the other share an update. Milliseconds */
const RefillDelay = 250;

/**
 * The height of the ground around the camera, one layer of a texture for each ring. Both the ground and what lies on it
 * read it. The first `FineRings` have the roads cut into the land, the others are those of `Terrain`. After all of them
 * come the walls of the fine ones, see `fillWalls`
 */
export default class GroundHeights {
	public readonly texture: any;
	/** South-west corners of the rings in meters, absolute */
	public readonly origins: {x: number; z: number}[] = [];
	public readonly cellSizes: number[] = [];
	/** Goes up with each new lid on the ground: what was planted by the old ground looks again */
	public cutVersion: number = 0;
	/** The cuttings of the scenery train (#1163), when there is one */
	private cut: GroundCut = null;
	/** What else is built on the ground: the town of the island (#1194) */
	private readonly clearings: ((x: number, z: number, room: number) => boolean)[] = [];
	private readonly keys: string[] = [];
	private readonly corners: {x: number; z: number}[] = [];
	private tileCount: number = -1;
	/** A road has been cut into the land of the fine rings since they were filled */
	private hasNewEarthworks: boolean = false;
	private readonly hasWalls: boolean[] = [];
	private lastRefill: number = -Infinity;
	private isEnabled: boolean = true;
	private readonly scales: Map<number, number> = new Map();

	public constructor(
		private readonly terrainSystem: TerrainSystem,
		landRingCount: number,
		private readonly work: PartmoorBudget
	) {
		const ringCount = FineRings + landRingCount;
		const data = new Float32Array(RingCorners ** 2 * 4 * (ringCount + FineRings));

		terrainSystem.terrainHeightProvider.earthworks.onChange = (x, z): void => {
			const {origins: {[FineRings - 1]: origin}, cellSizes: {[FineRings - 1]: cell}} = this;
			const isNear = (at: number, from: number): boolean =>
				at + Config.TileSize * 1.1 > from && at - Config.TileSize * 0.1 < from + cell * RingCells;

			this.hasNewEarthworks ||= isNear(x, origin.x) && isNear(z, origin.z);
		};

		this.texture = new THREE.DataArrayTexture(data, RingCorners, RingCorners, ringCount + FineRings);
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

	public setCut(cut: GroundCut): void {
		this.cut = cut;
		this.cutVersion++;
		// only the fine rings are cut
		this.hasNewEarthworks = true;
	}

	/** Where something is built, nothing grows. It changes neither the land nor its heights */
	public addClearing(isCleared: (x: number, z: number, room: number) => boolean): void {
		this.clearings.push(isCleared);
		this.cutVersion++;
	}

	/** Is this the ground of the track, or otherwise built on, where nothing grows. Mercator meters. `room`: what a tree needs beside a path */
	public isCleared(x: number, z: number, room: number = 0): boolean {
		return !!this.cut?.isCleared(x, z) || this.clearings.some(isCleared => isCleared(x, z, room));
	}

	/** For single places; the tiles behind it may have changed with every frame */
	private reader: (cornerX: number, cornerZ: number) => number = null;

	public update(terrain: Terrain, camera: {x: number; z: number}, now: number): void {
		this.reader = null;

		const {height0, height1} = this.terrainSystem.areaLoaders;
		const tileCount = height0.loadedCount * 1000 + height1.loadedCount;

		if (now - this.lastRefill > RefillDelay) {
			const isNewLand = tileCount !== this.tileCount;

			if (isNewLand || this.hasNewEarthworks) {
				this.tileCount = tileCount;
				this.hasNewEarthworks = false;
				this.lastRefill = now;

				// Heights have arrived, or roads that only change the fine rings: one ring after the other, the nearest first
				for (let ring = 0; ring < (isNewLand ? this.keys.length : Math.min(this.keys.length, FineRings)); ring++) {
					this.work.add(() => this.fill(ring), {order: ring - this.origins.length, key: `height${ring}`});
				}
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
			this.corners[ring] = {x, z};
			// Its place and its heights belong together: this one cannot wait
			this.work.drop(`height${ring}`);
			this.fill(ring);
		}
	}

	private getCorner({position, size}: {position: {x: number; z: number}; size: number}, cell: number): number[] {
		return [Math.round((position.x - size / 2) / cell), Math.round((position.z - size / 2) / cell)];
	}

	private fill(ring: number): void {
		const {x, z} = this.corners[ring];
		const {data} = this.texture.image;
		const offset = ring * RingCorners ** 2 * 4;
		const landAt = this.isEnabled ? this.createHeightReader() : (): number => 0;

		if (ring < FineRings) {
			const {earthworks} = this.terrainSystem.terrainHeightProvider;

			const half = this.cellSizes[ring] * RingCells / 2;
			const isDetailed = isIslandGround(x * this.cellSizes[ring] + half, z * this.cellSizes[ring] + half);

			fillFineRing(data, offset, ring, x, z, landAt, (cellX, cellZ) => earthworks.getBlock(cellX, cellZ), isDetailed);

			if (this.cut && this.isEnabled) {
				cutRing(data, offset, x, z, this.cellSizes[ring], ring + 1 < FineRings, this.cut);
			}

			this.fillWalls(ring, x, z);
		} else {
			const step = 2 ** (ring - FineRings);

			fillRing(data, offset, x, z, this.cellSizes[ring], (cx, cz) => landAt(cx * step, cz * step));
		}

		this.texture.addLayerUpdate(ring);
		this.texture.needsUpdate = true;
	}

	/** Most places have none, and then nothing is sent to the graphics card */
	private fillWalls(ring: number, x: number, z: number): void {
		const layer = this.origins.length + ring;
		const {earthworks} = this.terrainSystem.terrainHeightProvider;
		const hasWalls = this.isEnabled && fillWalls(
			this.texture.image.data, layer * RingCorners ** 2 * 4, ring, x, z, (cellX, cellZ) => earthworks.getWall(cellX, cellZ)
		);

		if (hasWalls || this.hasWalls[ring]) {
			this.texture.addLayerUpdate(layer);
		}

		this.hasWalls[ring] = hasWalls;
	}

	/** The ring a tile lies on; the fine ones are found by each corner of it. -1 where nothing is drawn on the ground any more */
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

	/** Whether all of a tile lies outside the fine rings: there the ground has large squares only, and nothing on it need be cut finer (#948) */
	public isBeyondFine(centerX: number, centerZ: number, tileSize: number): boolean {
		const {x, z} = this.origins[FineRings - 1];
		const half = this.cellSizes[FineRings - 1] * RingCells / 2;

		return Math.max(Math.abs(centerX - x - half), Math.abs(centerZ - z - half)) > half + tileSize / 2;
	}

	/** Whether the height at this place is the real one, not zero or that of the coarse map. Mercator meters */
	public isKnown(x: number, z: number): boolean {
		const column = Math.floor(z / CellSize) + HalfWorld;
		const row = HalfWorld - Math.floor(x / CellSize) - 1;

		return !this.isEnabled || !!this.terrainSystem.terrainHeightProvider.heightLoader.getBitmap(column >> 8, row >> 8, FineZoom, 1);
	}

	/** Of the ground as it is drawn next to the camera, as `GroundShape.getAt`. Mercator meters */
	public getHeightAt(x: number, z: number): number {
		if (!this.isEnabled) {
			return 0;
		}

		const height = this.getLandHeight(x, z) + this.terrainSystem.terrainHeightProvider.earthworks.getChange(x, z);

		return this.cut ? Math.min(height, this.cut.top(x, z, this.cellSizes[0])) : height;
	}

	/** On the triangles of the ring with the known heights */
	private getLandHeight(x: number, z: number): number {
		const cell = CellSize;
		const [cx, cz] = [Math.floor(x / cell), Math.floor(z / cell)];
		const [u, v] = [x / cell - cx, z / cell - cz];
		this.reader ??= this.createHeightReader();

		const corner = (i: number, j: number): number => this.reader(cx + i, cz + j);
		const plane = (h: number, alongX: number, alongZ: number, s: number, t: number): number => h + (alongX - h) * s + (alongZ - h) * t;

		// The diagonals turn from square to square, see `createRingGeometry`
		if ((cx + cz & 1) === 0) {
			return u > v ?
				plane(corner(1, 0), corner(0, 0), corner(1, 1), 1 - u, v) :
				plane(corner(0, 1), corner(1, 1), corner(0, 0), u, 1 - v);
		}

		return u + v > 1 ?
			plane(corner(1, 1), corner(0, 1), corner(1, 0), 1 - u, 1 - v) :
			plane(corner(0, 0), corner(1, 0), corner(0, 1), u, v);
	}

	/** Rise per meter. Mercator meters */
	public getSlopeAt(x: number, z: number): number {
		const here = this.getHeightAt(x, z);

		return Math.hypot(this.getHeightAt(x + 1, z) - here, this.getHeightAt(x, z + 1) - here);
	}

	/** Seventeen thousand corners are asked for in a row, and nearly all lie in the same height tile as the one before */
	private createHeightReader(): (cornerX: number, cornerZ: number) => number {
		const {heightLoader} = this.terrainSystem.terrainHeightProvider;
		const {height1} = this.terrainSystem.areaLoaders;
		let [tileX, tileY] = [NaN, NaN];
		let fine: Float32Array = null;
		let coarse: Float32Array = null;
		let scale = 0;

		return (cornerX, cornerZ) => {
			const column = cornerZ + HalfWorld;
			const row = HalfWorld - cornerX - 1;

			if (column >> 8 !== tileX || row >> 8 !== tileY) {
				tileX = column >> 8;
				tileY = row >> 8;
				// eight fine tiles lie side by side in a coarse one
				fine = heightLoader.getBitmap(tileX, tileY, FineZoom, 1)?.data;
				coarse = fine ? null : height1.getLoadedTile(tileX >> 3, tileY >> 3)?.data;
				scale = fine ? this.getScale(tileX, tileY, FineZoom) : this.getScale(tileX >> 3, tileY >> 3, CoarseZoom);
			}

			if (fine) {
				return fine[(row & 255) * 256 + (column & 255)] * scale;
			}

			return coarse ? coarse[(row >> 2 & 511) * 512 + (column >> 2 & 511)] * scale : 0;
		};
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
