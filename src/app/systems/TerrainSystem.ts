import System from "../System";
import SceneSystem from "./SceneSystem";
import MathUtils from "~/lib/math/MathUtils";
import Vec2 from "~/lib/math/Vec2";
import Config from "../Config";
import HeightTileSource from "../terrain/tile-source/HeightTileSource";
import TileAreaLoader from "../terrain/TileAreaLoader";
import Terrain from "~/app/objects/Terrain";
import Object3D from "~/lib/core/Object3D";
import TerrainHeightProvider from "~/app/terrain/TerrainHeightProvider";
import HeightReusedTileSourceFactory from "~/app/terrain/tile-source/factory/HeightReusedTileSourceFactory";
import HeightTileSourceFactory from "~/app/terrain/tile-source/factory/HeightTileSourceFactory";
import ControlsSystem, {NavigationMode} from "~/app/systems/ControlsSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import {savesMemory} from "~/app/three/engineChoice";
import OwnElevationFetcher from "~/app/terrain/OwnElevationFetcher";
import {addIsland} from "~/app/terrain/islandLand";
import showTerrainNotice from "~/app/terrain/TerrainNotice";

export interface TerrainAreaLoaders {
	height0: TileAreaLoader<HeightTileSource>;
	height1: TileAreaLoader<HeightTileSource>;
}

export default class TerrainSystem extends System {
	private readonly elevation = new OwnElevationFetcher(`${Config.OwnMapEndpoint}/${Config.OwnHeightFile}`, addIsland);
	/** First tile of the square around the camera that `three/BuiltUpLand.ts` knows the built-up land of */
	public maskOrigin: Vec2 = new Vec2();
	public areaLoaders: Readonly<TerrainAreaLoaders>;
	public readonly terrainHeightProvider: TerrainHeightProvider = new TerrainHeightProvider(12, 13, {
		fetchHeights: this.elevation.fetch,
		// the ground is drawn from the half size
		keepsFullSize: false
	});
	private loadTerrainHeight: boolean = true;

	public postInit(): void {
		this.createAreaLoaders();
		this.listenToSettings();
	}

	private createAreaLoaders(): void {
		// each is a megabyte; those around the edge are only there early
		const heightBuffer = savesMemory ? 0 : 1;
		const heightTiles = savesMemory ? 20 : 100;

		this.areaLoaders = {
			height0: new TileAreaLoader({
				sourceFactory: new HeightReusedTileSourceFactory(this.terrainHeightProvider),
				zoom: 12,
				maxStoredTiles: heightTiles,
				viewportSize: 4,
				bufferSize: heightBuffer,
				maxConcurrentRequests: 1
			}),
			height1: new TileAreaLoader({
				sourceFactory: new HeightTileSourceFactory(this.elevation.fetch),
				zoom: 9,
				maxStoredTiles: heightTiles,
				viewportSize: 4,
				bufferSize: heightBuffer,
				maxConcurrentRequests: 1
			}),
		};
	}

	private listenToSettings(): void {
		const settings = this.systemManager.getSystem(SettingsSystem).settings;

		settings.onChange('terrainHeight', ({statusValue}) => {
			const isEnabled = statusValue === 'on';

			this.loadTerrainHeight = isEnabled;
			this.terrainHeightProvider.setFallbackState(!isEnabled);
			showTerrainNotice(isEnabled ? '' : '地形高度被關掉了：到右上角設定打開 Use terrain elevation data');
		}, true);
	}

	public update(deltaTime: number): void {
		const terrain = this.systemManager.getSystem(SceneSystem).objects.terrain;
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const slippyMode = this.systemManager.getSystem(ControlsSystem).mode === NavigationMode.Slippy;

		this.terrainHeightProvider.update();

		if (!slippyMode || camera.position.y < 10000) {
			this.updateAreaLoaders(camera);
		}

		if (!slippyMode) {
			this.updateRingPositions(terrain, camera);
			this.updateMaskOrigin(camera);
		}
	}

	private updateAreaLoaders(camera: Object3D): void {
		if (this.loadTerrainHeight) {
			this.updateHeightLoaders(camera);
		}
	}

	private updateHeightLoaders(camera: Object3D): void {
		const cameraPosition2D = new Vec2(camera.position.x, camera.position.z);

		this.areaLoaders.height0.update(cameraPosition2D);
		this.areaLoaders.height1.update(cameraPosition2D);
	}

	private updateRingPositions(terrain: Terrain, camera: Object3D): void {
		for (const ring of terrain.children) {
			const stepSize = ring.size / ring.segmentCount;

			ring.position.set(
				camera.position.x - MathUtils.mod(camera.position.x, stepSize),
				0,
				camera.position.z - MathUtils.mod(camera.position.z, -stepSize)
			);
			ring.updateMatrix();
		}
	}

	private updateMaskOrigin(camera: Object3D): void {
		const cameraTilePosition = MathUtils.meters2tile(camera.position.x, camera.position.z);
		const startX = Math.floor(cameraTilePosition.x) - Math.floor(Config.TerrainMaskResolution / 2);
		const startY = Math.floor(cameraTilePosition.y) - Math.floor(Config.TerrainMaskResolution / 2);

		this.maskOrigin.set(startX, startY);
	}
}