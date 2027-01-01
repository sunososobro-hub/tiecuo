// TEMPORARY (mapmoor#69), only on the throwaway branch shots/69-ci: every building of 綠島 as the game builds it.
// The tiles are made the way WorkerInstance makes them (Tile3DFromVectorProvider with getGameParams, earthworks, bridges), the
// heights come the way MapWorkerSystem answers the worker (TerrainHeightProvider.getLandHeight, own heights with Terrain Tiles
// behind them). The map code is a copy with `__scan69`, which only writes down, next to what it builds, the ground floor and
// the highest ground along the walls that face the nearest road (mapmoor slopeFloor.planFloor): nothing built changes.
// Out: SCAN_OUT (JSON lines), one per building and made-up house.
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));
// No page here: the notice that the ground is flat is written down instead
jest.mock("~/app/terrain/TerrainNotice", () => ({__esModule: true, default: (text: string): void => console.warn(text)}));

import {it, jest} from "@jest/globals";
import * as fs from "fs";
import {PNG} from "pngjs";
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import TerrainHeightProvider from "~/app/terrain/TerrainHeightProvider";
import OwnElevationFetcher from "~/app/terrain/OwnElevationFetcher";
import {addIsland} from "~/app/terrain/islandLand";
import {getIslandLand} from "~/app/terrain/islandLand";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {getGameParams} from "~/app/world/worker/gameHooks";
import {hasIslandMap, showIsland} from "~/lib/scenery/island";
import {getGroundChoices, setGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import {getFootbridgeRules, getRoadBridgeRules} from "~/app/world/bridgeRules";

(globalThis as any).__scan69 = true;
// Only what mapmoor's Terrain Tiles reader asks of a page: a picture, drawn and read back
(globalThis as any).createImageBitmap = async (blob: Blob): Promise<unknown> => ({
	png: PNG.sync.read(Buffer.from(await blob.arrayBuffer())), close: (): void => null
});
(globalThis as any).document = {
	createElement: (): unknown => {
		let pixels: Buffer = null;

		return {
			width: 0, height: 0,
			getContext: () => ({
				drawImage: (image: {png: PNG}): void => {
					pixels = image.png.data;
				},
				getImageData: () => ({data: new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length)})
			})
		};
	}
};

const [X0, Y0, X1, Y1] = (process.env.SCAN_TILES ?? '54878,28525,54889,28537').split(',').map(Number);
const Out = process.env.SCAN_OUT ?? 'scan.jsonl';
const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

it('scans the buildings', async () => {
	const elevation = new OwnElevationFetcher(`${Config.OwnMapEndpoint}/${Config.OwnHeightFile}`, addIsland);
	const heights = new TerrainHeightProvider(12, 13, {fetchHeights: elevation.fetch, keepsFullSize: true});
	heights.setFallbackState(false);
	const owner = {};

	// The height tiles the island lies on, as the game has them loaded around the camera
	for (let x = X0 >> 4; x <= X1 >> 4; x++) {
		for (let y = Y0 >> 4; y <= Y1 >> 4; y++) {
			let done = false;
			heights.heightLoader.getOrLoadTile(x, y, 12, owner).then(() => done = true, e => {
				console.error(e);
				done = true;
			});

			for (let i = 0; !done && i < 1200; i++) {
				heights.heightLoader.update();
				heights.update();
				await wait(100);
			}
		}
	}

	setGroundChoices(getGroundChoices());
	showIsland(false);
	fs.writeFileSync(Out, '');
	let count = 0;

	for (let x = X0; x <= X1; x++) {
		for (let y = Y0; y <= Y1; y++) {
			const offset = MathUtils.tile2meters(x, y + 1, 16);
			const getHeights = async (positions: Float64Array): Promise<Float64Array> => {
				const out = new Float64Array(positions.length / 2);

				for (let i = 0; i < out.length; i++) {
					out[i] = heights.getLandHeight(positions[i * 2] + offset.x, positions[i * 2 + 1] + offset.y, false);
				}

				return out;
			};
			const provider = new Tile3DFromVectorProvider({
				...getGameParams(true, false, null),
				overpassEndpoint: Config.OverpassEndpoints[0].url,
				hasEarthworks: true,
				isForestDense: true,
				roadBridges: getRoadBridgeRules(''),
				footbridges: getFootbridgeRules(''),
				heightPromise: getHeights,
				finePromise: hasIslandMap(x, y, 16) ? async p => Float64Array.from({length: p.length / 2}, (_, i) => (
					getIslandLand(p[i * 2] + offset.x, p[i * 2 + 1] + offset.y) ?? NaN
				)) : null,
				ownLand: null
			});
			let collection: any;

			try {
				collection = await provider.getCollection({x, y, zoom: 16});
			} catch (e) {
				fs.appendFileSync(Out, JSON.stringify({tile: [x, y], error: String(e)}) + '\n');
				continue;
			}

			const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
			const lines: string[] = [];
			const toDegrees = (px: number, pz: number): {lat: number; lon: number} => MathUtils.meters2degrees(px + offset.x, pz + offset.y);

			for (const feature of collection.extruded ?? []) {
				const scan = feature.scan;

				if (scan) {
					lines.push(JSON.stringify({kind: 'map', tile: [x, y], ...scan, ...toDegrees(scan.x, scan.z)}));
				}
			}

			for (const instance of collection.instances ?? []) {
				const scan = instance.scan;

				if (scan) {
					lines.push(JSON.stringify({kind: 'part', tile: [x, y], type: instance.instanceType, ...scan, ...toDegrees(scan.x * scale, scan.z * scale)}));
				}
			}

			process.stdout.write(`tile ${x},${y}: ${(collection.extruded ?? []).length} extruded, ${(collection.instances ?? []).length} instances, ${lines.length} scanned\n`);
			count += lines.length;
			fs.appendFileSync(Out, lines.map(line => line + '\n').join(''));
		}
	}

	process.stdout.write(`scanned ${count}\n`);
}, 3600000);
