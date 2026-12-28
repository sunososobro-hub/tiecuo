jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true, default: jest.fn(), getOwnMapInfo: jest.fn()
}));

import MathUtils from "~/lib/math/MathUtils";
import fetchVectorTile, {getOwnMapInfo} from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import findLanding, {isInTaiwan, Landing, LandingErrors} from "./landing";

const Pbf = require('pbf');
const proto = require('../tile-processing/vector/providers/pbf/vector_tile.js').Tile;
const answer = fetchVectorTile as unknown as jest.Mock;
const Spot: [number, number] = [25.033, 121.5654];
const tile = MathUtils.degrees2tile(...Spot);
const [tileX, tileY] = [Math.floor(tile.x), Math.floor(tile.y)];

/** Water over a part of a tile, from its north-west corner, in 4096ths */
function write(box: [number, number, number, number] | null, layer: string = 'water'): ArrayBuffer {
	const zigzag = (v: number): number => (v << 1) ^ (v >> 31);
	const pbf = new Pbf();
	const features = [];

	if (box) {
		const [w, n, e, s] = box;

		features.push({id: 0, type: 3, tags: [0, 0], geometry: [
			9, zigzag(w), zigzag(n), 26, zigzag(e - w), 0, 0, zigzag(s - n), zigzag(w - e), 0, 15
		]});
	}

	proto.write({layers: [{version: 2, name: layer, features, keys: ['type'], values: [{string_value: 'water'}], extent: 4096}]}, pbf);

	return pbf.finish().buffer;
}

/** Tile units of a landing, from the corner of the middle tile */
function inTile({x, z}: Landing): [number, number] {
	const at = MathUtils.meters2tile(x, z);

	return [at.x - tileX, at.y - tileY];
}

describe('landing', () => {
	beforeEach(() => {
		answer.mockReset().mockImplementation(async () => write(null));
		(getOwnMapInfo as jest.Mock).mockReset().mockResolvedValue({});
	});

	it('knows Taiwan from the coast across the strait', () => {
		for (const [lat, lon] of [
			[25.033, 121.5654], [23.9739, 121.6014], [23.47, 120.957], [21.9, 120.85], [22.05, 121.55], [23.567, 119.566],
			[24.432, 118.317], [24.43, 118.24], [26.16, 119.95], [26.22, 119.99], [26.37, 120.49], [25.97, 119.94], [23.05, 120.05]
		]) {
			expect([lat, lon, isInTaiwan(lat, lon)]).toEqual([lat, lon, true]);
		}

		for (const [lat, lon] of [
			[24.48, 118.09], [26.07, 119.3], [25.5, 119.8], [24.87, 118.67], [24.56, 118.35], [35.68, 139.76], [24.45, 122.95], [22.3, 114.17], [0, 0]
		]) {
			expect([lat, lon, isInTaiwan(lat, lon)]).toEqual([lat, lon, false]);
		}
	});

	it('stays exactly there on dry land', async () => {
		const {x, z} = await findLanding(...Spot) as Landing;
		const place = MathUtils.degrees2meters(...Spot);

		expect(x).toBeCloseTo(place.x, 3);
		expect(z).toBeCloseTo(place.y, 3);
	});

	for (const layer of ['water', 'a']) {
		it(`goes to the nearest bank, water in layer ${layer}`, async () => {
			const [u, v] = [tile.x - tileX, tile.y - tileY];
			// water from 100 units west to 400 east, 400 north to 400 south: the west bank is nearest
			const box = [u * 4096 - 100, v * 4096 - 400, u * 4096 + 400, v * 4096 + 400].map(Math.round) as [number, number, number, number];
			answer.mockImplementation(async (x, y) => write(x === tileX && y === tileY ? box : null, layer));
			const landing = await findLanding(...Spot) as Landing;
			const [east, south] = inTile(landing);

			expect(east * 4096).toBeLessThan(box[0]);
			expect(east * 4096).toBeGreaterThan(box[0] - 200);
			expect(Math.abs(south - v) * 4096).toBeLessThan(200);

			const middle = MathUtils.degrees2meters(...Spot);
			expect(landing.isWater(middle.x, middle.y)).toBe(true);
			expect(landing.isWater(landing.x, landing.z)).toBe(false);
		});
	}

	it('says so at sea, abroad, where the map is empty and offline', async () => {
		answer.mockImplementation(async () => write([-80, -80, 4176, 4176]));
		expect(await findLanding(...Spot)).toBe(LandingErrors.sea);
		answer.mockResolvedValue(null);
		expect(await findLanding(...Spot)).toBe(LandingErrors.sea);
		expect(await findLanding(35.68, 139.76)).toBe(LandingErrors.abroad);
		(getOwnMapInfo as jest.Mock).mockResolvedValue(null);
		expect(await findLanding(...Spot)).toBe(LandingErrors.offline);
	});
});
