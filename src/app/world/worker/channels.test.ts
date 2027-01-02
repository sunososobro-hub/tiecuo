// A whole real tile with canals, ditches and streams in town, Fengyuan (mapmoor#171): what is seen, what is walked into and what stops a car
// are one and the same. © OpenStreetMap contributors (ODbL), made by docs/n1/fixtures.mjs of mapmoor
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const fs = jest.requireActual("fs");
		const file = `${__dirname}/drainTile/${x}_${y}.pbf`;

		if (!fs.existsSync(file)) {
			return null;
		}

		const data = fs.readFileSync(file);

		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import WalkCollision, {type CollisionTile} from "~/app/controls/WalkCollision";
import {getGameParams} from "./gameHooks";
import getMapmoor from "~/lib/mapmoor";
import MathUtils from "~/lib/math/MathUtils";
import type Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {DitchProfiles} from "~/lib/tile-processing/tile3d/trenches";

const [x, y] = [54744, 28214];
const TileSize = 611.4962158203125;
const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
let tile: Tile3DFeatureCollection;
let collision: WalkCollision;

beforeAll(async () => {
	tile = await new Tile3DFromVectorProvider({
		overpassEndpoint: '', heightPromise: async (at): Promise<Float64Array> => new Float64Array(at.length / 2).fill(7), ...getGameParams(false)
	}).getCollection({x, y, zoom: 16});

	// Far from the corner of the map, as the scale is that of the place
	const {x: px, y: pz} = MathUtils.tile2meters(x, y + 1, 16);

	collision = new WalkCollision(() => [<CollisionTile>{
		position: {x: px, z: pz}, extrudedMesh: {positions: new Float32Array(0)}, instanceBuffers: new Map(), isBuildingVisible: () => true,
		water: tile.water, seaWalls: tile.seaWalls
	}], TileSize);
}, 60000);

/** The middles of the triangles the land is open over, by how deep it is there */
const getMiddles = (depth: number): [number, number][] => Array.from(tile.trenchDepths).flatMap((own, i): [number, number][] => {
	const [ax, az, bx, bz, cx, cz] = tile.trenches.subarray(i * 6, i * 6 + 6);
	const at: [number, number] = [(ax + bx + cx) / 3, (az + bz + cz) / 3];

	return Math.abs(own - depth) < 1e-3 && at.every(v => v > 2 && v < TileSize - 2) ? [at] : [];
});

it('digs small ditches and deep channels side by side', () => {
	expect(tile.trenchDepths.length).toBe(tile.trenches.length / 6);
	expect(getMiddles(DitchProfiles.ditch.depth).length).toBeGreaterThan(10);
	expect(getMiddles(DitchProfiles.channel.depth).length).toBeGreaterThan(10);
});

it('has deep water wherever a channel is open, up to its walls: one sees water there and no car gets through', () => {
	const {x: px, y: pz} = MathUtils.tile2meters(x, y + 1, 16);
	const seen = getMiddles(DitchProfiles.channel.depth).filter(([ax, az]) => getMapmoor().readWaterMap(tile.water, ax, az));

	expect(seen.length).toBeGreaterThan(10);
	expect(seen.filter(([ax, az]) => !collision.isDeep(ax + px, az + pz))).toEqual([]);
});

it('puts a wall nobody goes through between a road and a channel', () => {
	const {x: px, y: pz} = MathUtils.tile2meters(x, y + 1, 16);
	const walls = Array.from({length: tile.seaWalls.length / 6}, (_, i) => tile.seaWalls.subarray(i * 6, i * 6 + 6))
		.filter(([ax, az, bx, bz]) => Math.hypot(bx - ax, bz - az) > 6);

	expect(walls.length).toBeGreaterThan(0);

	for (const [ax, az, bx, bz] of walls) {
		const length = Math.hypot(bx - ax, bz - az), [nx, nz] = [-(bz - az) / length, (bx - ax) / length];
		const middle = [(ax + bx) / 2 + px, (az + bz) / 2 + pz];

		for (const side of [1, -1]) {
			let at = {x: middle[0] + nx * 2 * side, z: middle[1] + nz * 2 * side};

			if (collision.isDeep(at.x, at.z)) {
				continue;
			}

			for (let step = 0; step < 40; step++) {
				at = collision.pushOnFoot(at, at.x - nx * 0.15 * side, at.z - nz * 0.15 * side, 7 * scale, 0.35);
			}

			expect(((at.x - middle[0]) * nx + (at.z - middle[1]) * nz) * side).toBeGreaterThan(0);
		}
	}
});
