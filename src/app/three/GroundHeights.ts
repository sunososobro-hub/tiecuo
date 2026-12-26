import * as THREE from 'three/webgpu';
import MathUtils from "~/lib/math/MathUtils";
import TerrainSystem from "~/app/systems/TerrainSystem";
import Terrain from "~/app/objects/Terrain";
import {fillRing, RingCells, RingCorners} from "~/app/three/ringGrid";

/** Corners of the finest ring from Mercator 0 to the edge of the world: they are the pixels of the height tiles of zoom 12 */
const HalfWorld = 2 ** 19;
const WorldSize = 40075016.68;
const FineZoom = 12;
const CoarseZoom = 9;
/** Tiles that arrive one after the other share an update. Milliseconds */
const RefillDelay = 250;

/** The height of the ground around the camera, one layer of a texture for each ring. Both the ground and what lies on it read it */
export default class GroundHeights {
	public readonly texture: any;
	/** South-west corners of the rings in meters, absolute */
	public readonly origins: {x: number; z: number}[] = [];
	public readonly cellSizes: number[] = [];
	private readonly keys: string[] = [];
	private readonly corners: {x: number; z: number}[] = [];
	private tileCount: number = -1;
	private lastRefill: number = -Infinity;
	private isEnabled: boolean = true;
	private readonly scales: Map<number, number> = new Map();

	public constructor(
		private readonly terrainSystem: TerrainSystem,
		ringCount: number,
		private readonly work: PartmoorBudget
	) {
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
			this.cellSizes.push(WorldSize / (HalfWorld * 2) * 2 ** i);
		}
	}

	public setEnabled(value: boolean): void {
		this.isEnabled = value;
		this.keys.length = 0;
	}

	/** For single places; the tiles behind it may have changed with every frame */
	private reader: (cornerX: number, cornerZ: number) => number = null;

	public update(terrain: Terrain, now: number): void {
		this.reader = null;

		const {height0, height1} = this.terrainSystem.areaLoaders;
		const tileCount = height0.loadedCount * 1000 + height1.loadedCount;

		if (tileCount !== this.tileCount && now - this.lastRefill > RefillDelay) {
			this.tileCount = tileCount;
			this.lastRefill = now;

			// Heights have arrived: one ring after the other, the nearest first
			for (let ring = 0; ring < this.keys.length; ring++) {
				this.work.add(() => this.fill(ring), {order: ring - this.origins.length, key: `height${ring}`});
			}
		}

		for (let ring = 0; ring < this.origins.length; ring++) {
			const {position, size} = terrain.children[ring];
			const cell = this.cellSizes[ring];
			const x = Math.round((position.x - size / 2) / cell);
			const z = Math.round((position.z - size / 2) / cell);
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

	private fill(ring: number): void {
		const {x, z} = this.corners[ring];
		const step = 2 ** ring;
		const getHeight = this.createHeightReader();
		const heightAt = this.isEnabled ?
			(cx: number, cz: number): number => getHeight(cx * step, cz * step) :
			(): number => 0;

		fillRing(this.texture.image.data, ring * RingCorners ** 2 * 4, x, z, this.cellSizes[ring], heightAt);
		this.texture.addLayerUpdate(ring);
		this.texture.needsUpdate = true;
	}

	/** The ring a tile lies on, as in `Terrain.getTileParams`. -1 where nothing is drawn on the ground any more */
	public getRing(centerX: number, centerZ: number, tileSize: number): number {
		for (let ring = 0; ring < this.origins.length - 1; ring++) {
			const {x, z} = this.origins[ring];
			const size = this.cellSizes[ring] * RingCells;
			const margin = tileSize / 2;

			if (centerX > x - margin && centerX < x + size + margin && centerZ > z - margin && centerZ < z + size + margin) {
				return ring;
			}
		}

		return -1;
	}

	/** Whether the height at this place is the real one, not zero or that of the coarse map. Mercator meters */
	public isKnown(x: number, z: number): boolean {
		const column = Math.floor(z / this.cellSizes[0]) + HalfWorld;
		const row = HalfWorld - Math.floor(x / this.cellSizes[0]) - 1;

		return !this.isEnabled || !!this.terrainSystem.terrainHeightProvider.heightLoader.getBitmap(column >> 8, row >> 8, FineZoom, 1);
	}

	/** On the triangles of the finest ring, as `GroundShape.getAt`. Mercator meters */
	public getHeightAt(x: number, z: number): number {
		if (!this.isEnabled) {
			return 0;
		}

		const cell = this.cellSizes[0];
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
