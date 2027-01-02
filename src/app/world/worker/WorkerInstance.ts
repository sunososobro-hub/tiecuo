import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {Tile3DFeaturesToBuffersConverter} from "~/lib/tile-processing/tile3d/buffers/Tile3DFeaturesToBuffersConverter";
import {WorkerMessage} from "~/app/world/worker/WorkerMessage";
import Tile3DBuffers from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import {getTile3DBuffersTransferables} from "~/lib/tile-processing/tile3d/utils";
import MathUtils from "~/lib/math/MathUtils";
import {hasIslandMap, showIsland} from "~/lib/scenery/island";
import {readLands} from "~/lib/scenery/town";
import type {BridgeRules, FootbridgeRules} from "../../../../mapmoor/bridges";
import {setGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import type {FittingRules} from "~/lib/tile-processing/tile3d/fittings";
import type {StreetTreeRules} from "~/lib/tile-processing/tile3d/streetTrees";
import {setFilledWoods} from "~/lib/tile-processing/vector/providers/vectorReader";
import {MapmoorNeeds, setMapmoor} from "~/lib/mapmoor";
import type {Outbreak} from "~/lib/game/story/scenario";
import {getGameParams} from "~/app/world/worker/gameHooks";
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

class WorkerInstance {
	private static TileZoom: number = 16;
	private requestTerrainHeight: boolean = true;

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

				this.requestTerrainHeight = data.isTerrainHeightEnabled;
				setGroundChoices(data.groundChoices);
				showIsland(data.hasIsland);
				setFilledWoods(data.filledWoods === true);

				this.fetchTile(
					x,
					y,
					data.overpassEndpoint,
					data.hasEarthworks,
					data.isForestDense,
					data.roadBridges,
					data.footbridges,
					data.hasTrain,
					line,
					data.storyHome,
					data.townLand,
					data.streetTrees,
					data.fittings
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
		storyHome?: Outbreak['home'],
		townLand?: (ArrayBuffer | null)[],
		streetTrees?: StreetTreeRules,
		fittings?: FittingRules | null
	): void {
		const provider = new Tile3DFromVectorProvider({
			...getGameParams(isForestDense, hasTrain, line, storyHome),
			overpassEndpoint,
			hasEarthworks,
			isForestDense,
			roadBridges,
			footbridges,
			streetTrees,
			fittings,
			heightPromise: (positions: Float64Array): Promise<Float64Array> => this.getTerrainHeight(x, y, positions),
			finePromise: this.requestTerrainHeight && hasIslandMap(x, y, WorkerInstance.TileZoom) ?
				(positions: Float64Array): Promise<Float64Array> => this.getTerrainHeight(x, y, positions, true) : null,
			ownLand: townLand ? readLands(townLand) : null
		});
		const collectionPromise = provider.getCollection({x, y, zoom: WorkerInstance.TileZoom});

		collectionPromise.then(collection => {
			const buffers = Tile3DFeaturesToBuffersConverter.convert(collection);
			//Tile3DFeaturesToBuffersConverter.tileToWorld(buffers, WorkerInstance.TileZoom);

			this.sendBuffers(x, y, buffers);
		}).catch(error => {
			console.error(error);

			this.sendError(x, y, error);
		})
	}

	private sendMessage(msg: WorkerMessage.FromWorker, transferables: Transferable[] = []): void {
		this.ctx.postMessage(msg, transferables);
	}

	private sendBuffers(x: number, y: number, buffers: Tile3DBuffers): void {
		this.sendMessage(
			{
				type: WorkerMessage.FromWorkerType.Success,
				tile: [x, y],
				payload: buffers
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

				if (x !== data.tile[0] || y !== data.tile[1] || data.type !== WorkerMessage.ToWorkerType.Height) {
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
