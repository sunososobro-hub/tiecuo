// TEMPORARY (mapmoor#69), only on the throwaway branch shots/69-ci: every building of 綠島 as the game builds it.
// The tiles are made the way WorkerInstance makes them (Tile3DFromVectorProvider with getGameParams, earthworks, bridges), the
// heights come the way MapWorkerSystem answers the worker (TerrainHeightProvider.getLandHeight, own heights with Terrain Tiles
// behind them). The map code is a copy with `__scan69`, which only writes down, next to what it builds, the ground floor and
// the highest ground along the walls that face the nearest road (mapmoor slopeFloor.planFloor): nothing built changes.
// Out: SCAN_OUT (JSON lines), one per building and made-up house.
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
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
import getMapmoor, {setMapmoor} from "~/lib/mapmoor";
import {getFootbridgeRules, getRoadBridgeRules} from "~/app/world/bridgeRules";

(globalThis as any).__scan69 = true;
// mapmoor#120, part 2: what the houses change under the sidewalks. The same ground is made once more without the houses and compared
const api: any = getMapmoor();
let works: {options: any; after: any} = null;
setMapmoor({...api, createEarthworks: (options: any): any => {
	const after = api.createEarthworks(options);
	works = {options, after};
	return after;
}} as any);
const WalkOut = (process.env.SCAN_OUT ?? 'scan.jsonl').replace('.jsonl', '.walks.jsonl');
type P = [number, number];
const isIn = ([x, z]: P, ring: P[]): boolean => {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [a, b] = [ring[j], ring[i]];
		if (a[1] > z !== b[1] > z && x < a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) inside = !inside;
	}
	return inside;
};
const first: any = new Function(`${fs.readFileSync('tools/scan69/mapmoor-016574b.js', 'utf8')}\nreturn Mapmoor;`)();
/** Square meters of each piece of paving, and how much of it is lower than without the houses; what stands on a face that was cut; where
 * land stands out of a roof. `part1`: the same by the first version of the cut (016574b) */
function measure(tile: number[], instances: any[], toDegrees: (x: number, z: number) => any): string[] {
	const lines: string[] = [];
	const pavings = (globalThis as any).__walks120 ?? [];
	(globalThis as any).__walks120 = [];
	if (!works) return lines;
	const {options, after} = works;
	works = null;
	const before = api.createEarthworks({...options, houses: null});
	const size = 611.4962158203125;
	const list: any[] = options.houses?.pads ?? [];
	const pads = list.map(({outline}: any) => outline as P[]);
	const boxes = pads.map((ring: P[]) => [Math.min(...ring.map(q => q[0])), Math.max(...ring.map(q => q[0])), Math.min(...ring.map(q => q[1])), Math.max(...ring.map(q => q[1]))]);
	const isBuilt = (q: P): boolean => pads.some((ring: P[], i: number) => q[0] > boxes[i][0] && q[0] < boxes[i][1] && q[1] > boxes[i][2] && q[1] < boxes[i][3] && isIn(q, ring));
	const scale = pavings[0]?.scale ?? 1;
	for (const [version, cut] of [['part1', options.houses && first.createEarthworks(options)], ['now', after]] as [string, any][]) {
		if (!cut) continue;
		const ground = (made: any, x: number, z: number): number => options.getNatural(x, z) + made.getChange(x, z);
		const slope = (made: any, x: number, z: number): number => Math.hypot(
			ground(made, x + 0.6, z) - ground(made, x - 0.6, z), ground(made, x, z + 0.6) - ground(made, x, z - 0.6)) / 1.2;
		for (const {paving} of pavings) {
			for (const kind of ['walks', 'yards', 'tiled']) {
				for (const piece of paving[kind] as P[][]) {
					const ring = piece.map(([x, z]): P => [x * scale, z * scale]);
					const [xs, zs] = [ring.map(q => q[0]), ring.map(q => q[1])];
					let [all, low, deepest, at] = [0, 0, 0, null as P];
					for (let x = Math.max(0.1, Math.min(...xs)) + 0.2; x < Math.min(size, Math.max(...xs)); x += 0.5 * scale) {
						for (let z = Math.max(0.1, Math.min(...zs)) + 0.2; z < Math.min(size, Math.max(...zs)); z += 0.5 * scale) {
							if (!isIn([x, z], ring) || isBuilt([x, z])) continue;
							const down = (before.getChange(x, z) - cut.getChange(x, z)) / scale;
							all += 0.25;
							if (down > 0.1) low += 0.25;
							if (down > deepest) [deepest, at] = [down, [x, z]];
						}
					}
					if (all > 0) lines.push(JSON.stringify({version, tile, kind, all, low, deepest: +deepest.toFixed(2), ...(at && toDegrees(...at))}));
				}
			}
		}
		for (const {instanceType, x, z} of instances) {
			if (!(x > 0 && z > 0 && x < size && z < size) || instanceType === 'wire') continue;
			const [down, steep, was] = [(before.getChange(x, z) - cut.getChange(x, z)) / scale, slope(cut, x, z), slope(before, x, z)];
			if (down > 0.1 && steep > 0.6 && steep > was + 0.1) lines.push(JSON.stringify({version, tile, kind: 'onFace', type: instanceType, down: +down.toFixed(2), steep: +steep.toFixed(2), was: +was.toFixed(2), isIndoors: isBuilt([x, z]), ...toDegrees(x, z)}));
		}
		list.forEach(({front, walls}, i) => {
			const [minX, maxX, minZ, maxZ] = boxes[i];
			if (front.length === 0 || (minX + maxX) / 2 < 0 || (minZ + maxZ) / 2 < 0 || (minX + maxX) / 2 > size || (minZ + maxZ) / 2 > size) return;
			const floor = Math.max(...front.flatMap(([a, b]: P[]) => Array.from({length: 9}, (_, k) => ground(cut, a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8))));
			let [all, high, out, top, at] = [0, 0, 0, -Infinity, null as P];
			for (let x = minX + 0.25; x < maxX; x += 0.5 * scale) for (let z = minZ + 0.25; z < maxZ; z += 0.5 * scale) {
				if (!isIn([x, z], pads[i])) continue;
				const rise = (ground(cut, x, z) - floor) / scale;
				all += 0.25;
				if (rise > 1) high += 0.25;
				if (walls > 1 && rise > walls / scale) out += 0.25;
				if (rise > top) [top, at] = [rise, [x, z]];
			}
			if (high <= 0) return;
			// Why it is still there: what is near its highest place
			const toSegment = ([ax, az]: P, [bx, bz]: P): number => {
				const [dx, dz] = [bx - ax, bz - az], t = Math.max(0, Math.min(1, ((at[0] - ax) * dx + (at[1] - az) * dz) / (dx * dx + dz * dz || 1)));
				return Math.hypot(ax + dx * t - at[0], az + dz * t - at[1]) / scale;
			};
			const why = {
				toRoad: Math.min(...options.houses.kept.flatMap((l: any) => l.points.slice(1).map((b: P, k: number) => toSegment(l.points[k], b) - l.halfWidth / scale))),
				toWalk: Math.min(...options.houses.kept.flatMap((l: any) => l.points.slice(1).map((b: P, k: number) => toSegment(l.points[k], b) - (l.halfWidth + (l.beside ?? 0)) / scale))),
				toHigher: Math.min(...list.map((other: any, j: number) => {
					if (j === i || !other.front.length || ground(cut, ...other.front[0][0] as P) < ground(cut, ...front[0][0] as P) + 0.6) return 99;
					return Math.min(...pads[j].map((b, k) => toSegment(pads[j][(k + pads[j].length - 1) % pads[j].length], b)));
				})),
				down: (before.getChange(...at) - cut.getChange(...at)) / scale
			};
			// The same house with no other around it, and with no road and sidewalk kept: which of them holds the ground
			const topOf = (houses: any): number => {
				const made = api.createEarthworks({...options, houses});
				let highest = -Infinity;
				for (let x = minX + 0.25; x < maxX; x += 0.5 * scale) for (let z = minZ + 0.25; z < maxZ; z += 0.5 * scale) if (isIn([x, z], pads[i])) highest = Math.max(highest, ground(made, x, z));
				const base = Math.max(...front.flatMap(([a, b]: P[]) => Array.from({length: 9}, (_, k) => ground(made, a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8))));
				return (highest - base) / scale;
			};
			if (version === 'now') Object.assign(why, {alone: topOf({...options.houses, pads: [list[i]]}), noRoads: topOf({...options.houses, kept: []})});
			lines.push(JSON.stringify({version, tile, kind: 'house', why: Object.fromEntries(Object.entries(why).map(([k, v]) => [k, +v.toFixed(1)])), all, high, out, top: +top.toFixed(2), walls: walls && +(walls / scale).toFixed(1), ...toDegrees((minX + maxX) / 2, (minZ + maxZ) / 2)}));
		});
	}
	return lines;
}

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
	fs.writeFileSync(WalkOut, '');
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

			fs.appendFileSync(WalkOut, measure([x, y], collection.instances ?? [], toDegrees).map(line => line + '\n').join(''));
			process.stdout.write(`tile ${x},${y}: ${(collection.extruded ?? []).length} extruded, ${(collection.instances ?? []).length} instances, ${lines.length} scanned\n`);
			count += lines.length;
			fs.appendFileSync(Out, lines.map(line => line + '\n').join(''));
		}
	}

	process.stdout.write(`scanned ${count}\n`);
}, 3600000);
