import Tile from "../objects/Tile";
import Frustum from "~/lib/core/Frustum";
import Vec2 from "~/lib/math/Vec2";
import Vec3 from "~/lib/math/Vec3";
import ConvexHullGrahamScan from "~/lib/math/ConvexHullGrahamScan";
import MathUtils from "~/lib/math/MathUtils";
import TileObjectsSystem from "./TileObjectsSystem";
import System from "../System";
import SceneSystem from './SceneSystem';
import Camera from "~/lib/core/Camera";
import TerrainSystem from "~/app/systems/TerrainSystem";
import type {HeightLoaderTile} from "../../../mapmoor/terrain";
import ControlsSystem, {NavigationMode} from "~/app/systems/ControlsSystem";
import Tile3DBuffers from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import SettingsSystem from "~/app/systems/SettingsSystem";
import {countEvent, measure} from "~/app/three/timing";
import {savesMemory} from "~/app/three/engineChoice";
import {device, LightReach, Limits} from "~/app/device";
import startRecord from "~/app/startRecord";
import {hasIslandMap} from "~/lib/scenery/island";
import {loadIslandLand} from "~/app/terrain/islandLand";
import getMapmoor from "~/lib/mapmoor";
import type {TilePace} from "~/app/menu/storyEntry";

/** How far the map is loaded, and how many tiles are kept */
const {mapMeters, mapTiles} = startRecord.isLight ? LightReach : Limits[savesMemory ? device : 'computer'];

interface QueueItem {
	position: Vec2;
	onBeforeLoad: () => Promise<void>;
	onLoad: (tileData: Tile3DBuffers) => Promise<void>;
}

export default class TileSystem extends System {
	public readonly tiles: Map<string, Tile> = new Map();
	private readonly queue: QueueItem[] = [];
	/** Tiles the workers have finished. One in every frame is unpacked */
	private readonly arrived: (() => void)[] = [];
	private cameraFrustum: Frustum;
	private objectsManager: TileObjectsSystem;
	public enableTerrainHeight: boolean = true;
	/** Of the usual distance, by picture quality. Phones only */
	public mapReach: number = 1;
	/** No farther than this for now, meters; and how the others come one after the other. Only the survival story sets them (#1148) */
	public mostMeters: number = Infinity;
	public pace: TilePace = null;
	/** So many are taken in in one frame */
	public atOnce: number = 1;
	/** Something that has come is still being built */
	public isBuilding: boolean = false;

	public postInit(): void {
		this.objectsManager = this.systemManager.getSystem(TileObjectsSystem);
		this.listenToSettings();
		this.listenToKeyPresses();
	}

	private listenToKeyPresses(): void {
		window.addEventListener('keydown', (e) => {
			if (e.code === 'KeyP' && (e.ctrlKey || e.metaKey)) {
				e.preventDefault();
				this.purgeTiles();
			}
		});
	}

	private listenToSettings(): void {
		const settings = this.systemManager.getSystem(SettingsSystem).settings;

		settings.onChange('terrainHeight', ({statusValue}) => {
			const isEnabled = statusValue === 'on';

			if (isEnabled !== this.enableTerrainHeight) {
				this.purgeTiles();
				this.enableTerrainHeight = isEnabled;
			}
		}, true);
	}

	public addTile(x: number, y: number): void {
		let tile: Tile;

		this.queue.push({
			position: new Vec2(x, y),
			onBeforeLoad: async () => {
				tile = new Tile(x, y);
				this.tiles.set(`${x},${y}`, tile);

				if (this.enableTerrainHeight) {
					await Promise.all([this.claimHeightDataForTile(x, y, tile), hasIslandMap(x, y, 16) && loadIslandLand()]);
				}
			},
			onLoad: async (tileData) => {
				if (tile.disposed) {
					return;
				}

				if (!tileData) {
					//this.removeTile(x, y);
					return;
				}

				this.arrived.push(() => {
					if (tile.disposed) {
						return;
					}

					tile.load(tileData, this.systemManager.getSystem(SceneSystem).objects.instancedObjects);

					if (tile.earthworks) {
						this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.earthworks.add(tile.earthworks, ...getMapmoor().getFirstCell(x, y));
					}
				});
			}
		});
	}

	public getTile(x: number, y: number): Tile {
		return this.tiles.get(`${x},${y}`);
	}

	public removeTile(x: number, y: number): void {
		const tile = this.getTile(x, y);

		this.objectsManager.removeTile(tile);

		const heightProvider = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;

		for (const pos of tile.usedHeightTiles) {
			heightProvider.heightLoader.getTile(pos.x, pos.y, 12)?.tracker.release(tile);
		}

		if (tile.earthworks) {
			heightProvider.earthworks.remove(tile.earthworks, ...getMapmoor().getFirstCell(x, y));
		}

		tile.dispose();
		this.tiles.delete(`${x},${y}`);
	}

	/** Nothing is wanted that is not here yet */
	public get isWhole(): boolean {
		return this.queue.length === 0 && this.arrived.length === 0 && [...this.tiles.values()].every(tile => tile.extrudedMesh);
	}

	public getTileByLocalId(localId: number): Tile {
		for (const tile of this.tiles.values()) {
			if (tile.localId === localId) {
				return tile;
			}
		}

		return null;
	}

	private async claimHeightDataForTile(x: number, y: number, tile: Tile): Promise<HeightLoaderTile[]> {
		const dataZoom = 16;
		const heightZoom = 12;
		const factor = 2 ** (dataZoom - heightZoom);

		const tile2terrain = (x: number, y: number): Vec2 => {
			return new Vec2(
				Math.floor(x / factor),
				Math.floor(y / factor)
			);
		}

		const positions: Vec2[] = [];

		// Load nearby tiles just in case we need to handle huge features (buildings, etc.)
		for (let dx = -1; dx <= 1; dx++) {
			for (let dy = -1; dy <= 1; dy++) {
				const tileX = x + dx;
				const tileY = y + dy;

				const terrainTile = tile2terrain(tileX, tileY);

				if (!positions.some(pos => pos.equals(terrainTile))) {
					positions.push(terrainTile);
				}
			}
		}

		const heightProvider = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const heightPromises: Promise<HeightLoaderTile>[] = [];

		for (const position of positions) {
			heightPromises.push(
				heightProvider.heightLoader.getOrLoadTile(position.x, position.y, heightZoom, tile)
			);
			tile.usedHeightTiles.push(position);
		}

		return Promise.all(heightPromises);
	}

	public update(deltaTime: number): void {
		const slippyMode = this.systemManager.getSystem(ControlsSystem).mode === NavigationMode.Slippy;

		if (!slippyMode) {
			this.updateTiles();
		}

		this.removeCulledTiles();

		if (this.arrived.length > 0 && (!this.pace || this.pace.mayTake(performance.now(), this.isBuilding))) {
			for (const take of this.arrived.splice(0, this.atOnce)) {
				countEvent('收圖磚');
				measure('收圖磚', take);
			}
		}
	}

	private updateTiles(): void {
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const far = Math.min(mapMeters * this.mapReach, this.mostMeters);

		if (
			!this.cameraFrustum ||
			this.cameraFrustum.fov !== camera.effectiveFov ||
			this.cameraFrustum.far !== far ||
			this.cameraFrustum.aspect !== camera.aspect
		) {
			this.cameraFrustum = new Frustum(camera.effectiveFov, camera.aspect, 1, far);
			this.cameraFrustum.updateViewSpaceVertices();
		}

		const worldSpaceFrustum = this.cameraFrustum.toSpace(camera.matrix);
		// the nearest come first
		const frustumTiles = this.getTilesInFrustum(worldSpaceFrustum, camera.position);

		for (const tile of this.tiles.values()) {
			tile.inFrustum = false;
		}

		this.queue.length = 0;

		for (const tilePosition of savesMemory ? frustumTiles.slice(0, mapTiles) : frustumTiles) {
			if (!this.getTile(tilePosition.x, tilePosition.y)) {
				this.addTile(tilePosition.x, tilePosition.y);
				continue;
			}

			const tile = this.getTile(tilePosition.x, tilePosition.y);

			if (tile) {
				tile.inFrustum = true;
			}
		}

		this.updateTilesDistancesToCamera(camera);
	}

	/** Of the tiles wanted in the nine around (x, y), how far they are by `done`, 0 to 1; 0 before the one there is known */
	public countAround(x: number, y: number, done: (tile: Tile) => number): number {
		const isNear = (tx: number, ty: number): boolean => Math.abs(tx - x) <= 1 && Math.abs(ty - y) <= 1;
		let wanted = this.queue.filter(({position}) => isNear(position.x, position.y)).length;
		let ready = 0;

		for (const tile of this.tiles.values()) {
			if (isNear(tile.x, tile.y)) {
				wanted++;
				ready += done(tile);
			}
		}

		return this.getTile(x, y) ? ready / wanted : 0;
	}

	public getNextTileToLoad(): QueueItem {
		if (this.pace && this.queue.length > 0) {
			const {position} = this.systemManager.getSystem(SceneSystem).objects.camera;
			const [{position: {x, y}}] = this.queue;
			const middle = MathUtils.tile2meters(x + 0.5, y + 0.5);

			if (!this.pace.mayAsk(performance.now(), Math.hypot(middle.x - position.x, middle.y - position.z))) {
				return undefined;
			}
		}

		return this.queue.shift();
	}

	private updateTilesDistancesToCamera(camera: Camera): void {
		for (const tile of this.tiles.values()) {
			tile.updateDistanceToCamera(camera);
		}
	}

	private getTilesInFrustum(frustum: Frustum, cameraPosition: Vec3): Vec2[] {
		const projectedVertices: Vec2[] = [];

		for (let i = 0; i < 4; i++) {
			projectedVertices.push(
				new Vec2(frustum.vertices.near[i].x, frustum.vertices.near[i].z),
				new Vec2(frustum.vertices.far[i].x, frustum.vertices.far[i].z)
			);
		}

		const convexHull = new ConvexHullGrahamScan();

		for (let i = 0; i < projectedVertices.length; i++) {
			convexHull.addPoint(projectedVertices[i].x, projectedVertices[i].y);
		}

		const hullPoints = convexHull.getHull();

		const points: Vec2[] = [];

		for (let i = 0; i < hullPoints.length; i++) {
			points.push(new Vec2(hullPoints[i].x, hullPoints[i].y));
		}

		return this.getTilesInConvexHull(points, cameraPosition);
	}

	private getTilesInConvexHull(points: Vec2[], cameraPosition: Vec3): Vec2[] {
		if (points.length === 0) {
			return [];
		}

		const tilePoints: Vec2[] = [];

		for (let i = 0; i < points.length; i++) {
			const pos = MathUtils.meters2tile(points[i].x, points[i].y);
			tilePoints.push(pos);
		}

		const tilesOnEdges: Vec2[] = [];

		for (let i = 0; i < points.length; i++) {
			const next = (i + 1) % points.length;
			const data = MathUtils.getTilesIntersectingLine(tilePoints[i], tilePoints[next]);

			for (let j = 0; j < data.length; j++) {
				tilesOnEdges.push(data[j]);
			}
		}

		for (let i = 0; i < tilesOnEdges.length; i++) {
			tilesOnEdges[i].x = Math.floor(tilesOnEdges[i].x);
			tilesOnEdges[i].y = Math.floor(tilesOnEdges[i].y);
		}

		const tilesMap: Map<string, Vec2> = new Map();

		for (const tile of tilesOnEdges) {
			tilesMap.set(`${tile.x},${tile.y}`, tile);
		}

		const filteredTiles: Vec2[] = Array.from(tilesMap.values());

		let tileYs: number[] = [];

		for (let i = 0; i < filteredTiles.length; i++) {
			tileYs.push(filteredTiles[i].y);
		}

		tileYs = tileYs.filter((v: number, i: number) => tileYs.indexOf(v) === i);
		tileYs = tileYs.sort((a: number, b: number) => a - b);

		const tiles: Vec2[] = [];

		for (let i = 0; i < tileYs.length; i++) {
			const currentTileY = tileYs[i];
			let row = [];

			for (const tile of filteredTiles) {
				if (tile.y === currentTileY) {
					row.push(tile.x);
				}
			}

			row = row.sort((a: number, b: number) => a - b);

			let cell = row[0];
			let index = 0;

			while (cell <= row[row.length - 1]) {
				tiles.push(new Vec2(cell, currentTileY));

				if (row[index + 1] > cell + 1) {
					row.splice(index + 1, 0, cell + 1);
				}

				index++;
				cell = row[index];
			}
		}

		return this.sortTilesByDistanceToCamera(tiles, cameraPosition);
	}

	private sortTilesByDistanceToCamera(tiles: Vec2[], cameraPosition: Vec3): Vec2[] {
		const tilesList: {distance: number; tile: Vec2}[] = [];

		for (let i = 0; i < tiles.length; i++) {
			const worldPosition = MathUtils.tile2meters(tiles[i].x + 0.5, tiles[i].y + 0.5);

			tilesList.push({
				distance: Math.sqrt((worldPosition.x - cameraPosition.x) ** 2 + (worldPosition.y - cameraPosition.z) ** 2),
				tile: tiles[i]
			});
		}

		tilesList.sort((a, b): number => {
			return a.distance - b.distance;
		});

		return tilesList.map(entry => entry.tile);
	}

	private removeCulledTiles(): void {
		const tileList: {tile: Tile; distance: number}[] = [];

		for (const tile of this.tiles.values()) {
			if (!tile.inFrustum) {
				tileList.push({tile, distance: tile.distanceToCamera});
			}
		}

		tileList.sort((a, b): number => {
			return b.distance - a.distance;
		});

		const tilesToRemove = Math.min(tileList.length, this.tiles.size - mapTiles);

		for (let i = 0; i < tilesToRemove; i++) {
			this.removeTile(tileList[i].tile.x, tileList[i].tile.y);
		}
	}

	/** After a jump to somewhere else: what lies out of reach of the camera is not kept in case one walks back (#1100) */
	public forgetFar(): void {
		for (const tile of [...this.tiles.values()]) {
			if (!tile.inFrustum && tile.distanceToCamera > mapMeters) {
				this.removeTile(tile.x, tile.y);
			}
		}
	}

	private purgeTiles(): void {
		for (const tile of this.tiles.values()) {
			this.removeTile(tile.x, tile.y);
		}
	}
}
