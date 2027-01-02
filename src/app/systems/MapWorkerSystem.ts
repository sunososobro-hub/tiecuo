import MapWorker from "../world/worker/MapWorker";
import System from "../System";
import Config from "../Config";
import TerrainSystem from "~/app/systems/TerrainSystem";
import {getIslandLand} from "~/app/terrain/islandLand";
import {measure} from "~/app/three/timing";
import loadMapCode from "~/app/world/worker/mapmoorLoad";
import {showMapFailed, showMapSlow} from "~/app/startNotice";
import * as config from "~/resources/config.json";

export default class MapWorkerSystem extends System {
	private workers: MapWorker[] = [];
	/** The map code is there, here and in all workers. No tile can be asked for earlier; those that wait are made when it comes */
	public ready: Promise<void> = null;

	public postInit(): void {
		const heightProvider = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const getTerrainHeight = (positions: Float64Array, isFine: boolean): Float64Array => {
			const heights = new Float64Array(positions.length / 2);

			if (isFine) {
				return heights.map((_, i) => getIslandLand(positions[i * 2], positions[i * 2 + 1]) ?? NaN);
			}

			let isError: boolean = false;

			for (let i = 0; i < positions.length; i += 2) {
				const height = heightProvider.getLandHeight(positions[i], positions[i + 1], false);

				if (height === null) {
					isError = true;
				}

				heights[i / 2] = height;
			}

			if (isError) {
				console.warn(`Couldn't sample height`);
			}

			return heights;
		};

		for (let i = 0; i < Config.WorkersCount; i++) {
			this.workers.push(new MapWorker((positions, isFine) => measure('算高度', () => getTerrainHeight(positions, isFine))));
		}

		this.ready = loadMapCode(this.workers);
		this.tellOfWaiting();
	}

	/** Not an empty map without a word (#1498) */
	private tellOfWaiting(): void {
		let hide: () => void = null;
		const slow = setTimeout(() => hide = showMapSlow(), config.mapCode.slowNoticeSeconds * 1000);
		const over = (): void => {
			clearTimeout(slow);
			hide?.();
		};

		this.ready.then(over, error => {
			over();
			console.error('No map code', error);
			showMapFailed();
		});
	}

	public getFreeWorker(): MapWorker {
		for (let i = 0; i < this.workers.length; i++) {
			const worker = this.workers[i];

			if (worker.queueLength < Config.MaxTilesPerWorker) {
				return worker;
			}
		}

		return null;
	}

	public update(deltaTime: number): void {

	}
}
