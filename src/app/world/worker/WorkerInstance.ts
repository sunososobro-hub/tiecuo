import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {Tile3DFeaturesToBuffersConverter} from "~/lib/tile-processing/tile3d/buffers/Tile3DFeaturesToBuffersConverter";
import {WorkerMessage} from "~/app/world/worker/WorkerMessage";
import type Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import Tile3DBuffers from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import {getTile3DBuffersTransferables} from "~/lib/tile-processing/tile3d/utils";
import MathUtils from "~/lib/math/MathUtils";
import {hasIslandMap, showIsland} from "~/lib/scenery/island";
import {readLands} from "~/lib/scenery/town";
import type {BridgeRules, FootbridgeRules} from "../../../../mapmoor/bridges";
import {setGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import type {FittingRules} from "~/lib/tile-processing/tile3d/fittings";
import type {StreamBedRules} from "../../../../mapmoor/earthworks";
import type {CanalRules} from "~/lib/tile-processing/tile3d/trenches";
import type {RiverRules} from "~/lib/tile-processing/tile3d/rivers";
import type {VillageRoadRules} from "~/lib/tile-processing/tile3d/villageRoads";
import type {MappedPlaces} from "~/lib/tile-processing/tile3d/mappedTemples";
import {getMapTagLayers, MapTagRules} from "~/lib/tile-processing/tile3d/mapTags";
import type {StreetTreeRules} from "~/lib/tile-processing/tile3d/streetTrees";
import type {BarrierRoomRules, StairRules, StreetOptions} from "../../../../mapmoor/roads";
import {setExtraLayers, setFilledWoods, setForestTypes, setKerbPaint} from "~/lib/tile-processing/vector/providers/vectorReader";
import {MapmoorNeeds, setMapmoor} from "~/lib/mapmoor";
import {getExtraLayers} from "~/lib/tile-processing/tile3d/mappedTemples";
import {getGameParams} from "~/app/world/worker/gameHooks";
import {getApartWays, getOwnWays, isNearLineLandmark, LineLandmarks, loadLineLandmarks} from "~/lib/scenery/landmarks";
import {receiveMapmoor} from "../../../../mapmoor/loader.js";
import type {LineData} from "~/lib/scenery/train";

const ctx: Worker = self as any;
// Before any listener of ours: the page speaks of the map code first (mapmoorLoad.ts)
const mapCode: Promise<void> = receiveMapmoor({needs: MapmoorNeeds}).then(({api}) => setMapmoor(api));

/** The line of the scenery train (#1163), asked for once; null while it cannot be had, then the map's rail stays */
let trainLine: Promise<LineData> = null;

function getTrainLine(url: string): Promise<LineData> {
	trainLine ??= fetch(url).then(response => {
		if (!response.ok) {
			throw new Error(`${url}: ${response.status}`);
		}

		return response.json();
	}).catch(error => {
		console.error('train line:', error);
		trainLine = null;

		return null;
	});

	return trainLine;
}

/** Meters of the map around a tile that still count as near a landmark: more than from its middle to a corner */
const NearTile = 600;

/**
 * Whether this tile is built with the landmarks beside that line: their index is asked for by the first one near them, and once it is
 * there all tiles have them. Without it the map keeps its own bridges there
 */
async function hasLandmarksFor(url: string, x: number, y: number, zoom: number): Promise<boolean> {
	const middle = MathUtils.tile2meters(x + 0.5, y + 0.5, zoom);

	if (isNearLineLandmark(middle.x, middle.y, NearTile)) {
		await loadLineLandmarks(url).catch(error => console.error('landmarks:', error));
	}

	return LineLandmarks.length > 0;
}

class WorkerInstance {
	private static TileZoom: number = 16;
	private requestTerrainHeight: boolean = true;
	private tilesInProgress: number = 0;
	/** What hangs on the blocks of tiles that were sent: when no tile is asked for, or the town would come later (#1330) */
	private readonly afterTiles: (() => Promise<void>)[] = [];

	public constructor(private readonly ctx: Worker) {
		this.addEventListeners();
	}

	private addEventListeners(): void {
		ctx.addEventListener('message', async event => {
			await mapCode;

			const data = event.data as WorkerMessage.ToWorker;
			const x = data.tile[0];
			const y = data.tile[1];

			if (data.type === WorkerMessage.ToWorkerType.Start) {
				const line = data.trainLine ? await getTrainLine(data.trainLine) : null;
				const hasLandmarks = !!data.lineLandmarks && await hasLandmarksFor(data.lineLandmarks, x, y, WorkerInstance.TileZoom);
				const given = hasLandmarks ? {own: getOwnWays(''), apart: getApartWays('')} : {};

				this.requestTerrainHeight = data.isTerrainHeightEnabled;
				setGroundChoices(data.groundChoices);
				showIsland(data.hasIsland);
				setFilledWoods(data.filledWoods === true);
				setForestTypes(data.forestTypes === true);
				setKerbPaint(data.kerbPaint === true);
				setExtraLayers([...getExtraLayers(data.mappedPlaces), ...getMapTagLayers(data.mapTags)]);

				this.fetchTile(
					x,
					y,
					data.overpassEndpoint,
					data.hasEarthworks,
					data.isForestDense,
					data.roadBridges && {...data.roadBridges, ...given},
					data.footbridges && {...data.footbridges, ...given},
					data.hasTrain,
					line,
					data.townLand,
					data.streetTrees,
					data.stairs,
					data.fittings,
					data.villageRoads,
					data.streamBeds,
					data.drainCovers,
					data.canals,
					data.rivers,
					data.barrierRoom,
					data.mapTags,
					data.mappedPlaces,
					hasLandmarks
				);
			}
		});
	}

	private fetchTile(
		x: number,
		y: number,
		overpassEndpoint: string,
		hasEarthworks: boolean,
		isForestDense: boolean,
		roadBridges: BridgeRules,
		footbridges: FootbridgeRules,
		hasTrain?: boolean,
		line?: LineData,
		townLand?: (ArrayBuffer | null)[],
		streetTrees?: StreetTreeRules,
		stairs?: Partial<StairRules> | null,
		fittings?: FittingRules | null,
		villageRoads?: VillageRoadRules | null,
		streamBeds?: Partial<StreamBedRules> | null,
		drainCovers?: StreetOptions['drainCovers'],
		canals?: CanalRules | null,
		rivers?: RiverRules | null,
		barrierRoom?: Partial<BarrierRoomRules> | null,
		mapTags?: MapTagRules | null,
		mappedPlaces?: MappedPlaces,
		hasLineLandmarks: boolean = false
	): void {
		const provider = new Tile3DFromVectorProvider({
			...getGameParams(isForestDense, hasTrain, line, hasLineLandmarks),
			overpassEndpoint,
			hasEarthworks,
			isForestDense,
			roadBridges,
			footbridges,
			streetTrees,
			stairs,
			fittings,
			drainCovers,
			villageRoads,
			streamBeds,
			canals,
			rivers,
			barrierRoom,
			mapTags,
			mappedPlaces,
			heightPromise: (positions: Float64Array): Promise<Float64Array> => this.getTerrainHeight(x, y, positions),
			finePromise: this.requestTerrainHeight && hasIslandMap(x, y, WorkerInstance.TileZoom) ?
				(positions: Float64Array): Promise<Float64Array> => this.getTerrainHeight(x, y, positions, true) : null,
			ownLand: townLand ? readLands(townLand) : null
		});
		++this.tilesInProgress;

		const collectionPromise = provider.getCollection({x, y, zoom: WorkerInstance.TileZoom});

		collectionPromise.then(collection => {
			const buffers = Tile3DFeaturesToBuffersConverter.convert(collection);
			//Tile3DFeaturesToBuffersConverter.tileToWorld(buffers, WorkerInstance.TileZoom);

			this.sendBuffers(x, y, buffers, !!collection.getFittings);

			if (collection.getFittings) {
				this.afterTiles.push(() => this.sendFittings(x, y, collection));
			}
		}).catch(error => {
			console.error(error);

			this.sendError(x, y, error);
		}).finally(() => {
			--this.tilesInProgress;
			this.doAfterTiles();
		});
	}

	private async doAfterTiles(): Promise<void> {
		// A tile that is asked for meanwhile gets its turn first
		await new Promise(resolve => setTimeout(resolve, 0));

		if (this.tilesInProgress === 0 && this.afterTiles.length) {
			await this.afterTiles.shift()();
			this.doAfterTiles();
		}
	}

	private async sendFittings(x: number, y: number, {getFittings}: Tile3DFeatureCollection): Promise<void> {
		const fittings = await getFittings().catch((error): null => {
			console.error(error);

			return null;
		});

		this.sendMessage(
			{type: WorkerMessage.FromWorkerType.Fittings, tile: [x, y], payload: fittings},
			fittings ? [fittings.places.buffer, fittings.buildings.buffer] : []
		);
	}

	private sendMessage(msg: WorkerMessage.FromWorker, transferables: Transferable[] = []): void {
		this.ctx.postMessage(msg, transferables);
	}

	private sendBuffers(x: number, y: number, buffers: Tile3DBuffers, hasFittings: boolean): void {
		this.sendMessage(
			{
				type: WorkerMessage.FromWorkerType.Success,
				tile: [x, y],
				payload: buffers,
				hasFittings
			},
			getTile3DBuffersTransferables(buffers)
		)
	}

	private sendError(x: number, y: number, error: string): void {
		this.sendMessage({
			type: WorkerMessage.FromWorkerType.Error,
			tile: [x, y],
			payload: error
		});
	}

	private sendHeightRequest(x: number, y: number, positions: Float64Array, isFine: boolean): void {
		this.sendMessage({
			type: WorkerMessage.FromWorkerType.RequestHeight,
			tile: [x, y],
			payload: positions,
			isFine
		}, [positions.buffer]);
	}

	/** One after the other for a tile: the answer says only which tile it is for */
	private async getTerrainHeight(x: number, y: number, positions: Float64Array, isFine: boolean = false): Promise<Float64Array> {
		const count = positions.length / 2;

		return new Promise((resolve) => {
			if (!this.requestTerrainHeight) {
				const heightArray = new Float64Array(positions.length / 2);

				for (let i = 0; i < heightArray.length; i++) {
					heightArray[i] = 0;
				}

				resolve(heightArray);
			}

			const handler = async (event: MessageEvent): Promise<void> => {
				const data = event.data as WorkerMessage.ToWorker;

				if (
					x !== data.tile[0] || y !== data.tile[1] || data.type !== WorkerMessage.ToWorkerType.Height ||
					// Of the same tile, asked for once more while its fittings are worked out
					data.height.length !== count
				) {
					return;
				}

				ctx.removeEventListener('message', handler);

				resolve(data.height);
			};

			ctx.addEventListener('message', handler);

			WorkerInstance.applyTileOffsetToHeightPositions(positions, x, y);
			this.sendHeightRequest(x, y, positions, isFine);
		});
	}

	private static applyTileOffsetToHeightPositions(heightPositions: Float64Array, x: number, y: number): void {
		const offset = MathUtils.tile2meters(x, y + 1, this.TileZoom);

		for (let i = 0; i < heightPositions.length; i += 2) {
			heightPositions[i] += offset.x;
			heightPositions[i + 1] += offset.y;
		}
	}
}

new WorkerInstance(self as unknown as Worker);
