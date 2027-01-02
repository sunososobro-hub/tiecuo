import * as fs from "fs";
import * as path from "path";
import getMapmoor from "~/lib/mapmoor";
jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));

import {createForestMix, getForestMix, getNeedles, UnknownNeedles} from "~/app/three/forestKinds";

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources/config.json'), 'utf8'));
const Size = 611.4962158203125;
const types = (): Record<string, number> => getMapmoor().getForestTypes() as unknown as Record<string, number>;
const filled = (type: number): Uint8Array => new Uint8Array(getMapmoor().getForestTypeGrid().size ** 2).fill(type);
const sum = (kinds: Record<string, number>): number => Object.values(kinds).reduce((a, b) => a + b, 0);

describe('Which plants stand for the trees of a wood (mapmoor#141)', () => {
	it('should know models for every tree mapmoor may name, all of them among the plants of the wood', () => {
		const forest = fs.readFileSync(path.join(__dirname, '../../../partmoor/forest.js'), 'utf8');

		for (const type of Object.values(types())) {
			for (let height = 0; height < 3900; height += 50) {
				for (const stand of Object.keys(getMapmoor().getForestStands(type, height))) {
					expect(config.woods.stands).toHaveProperty(stand);
				}

				const {kinds, scale} = getForestMix(type, height);

				expect(sum(kinds)).toBeCloseTo(1);
				expect(scale).toBeGreaterThan(0.2);
				expect(scale).toBeLessThanOrEqual(1);
			}
		}

		for (const {kinds} of Object.values<{kinds: object}>(config.woods.stands)) {
			for (const kind of Object.keys(kinds)) {
				expect(forest).toContain(kind);
			}
		}
	});
	it('should plant bamboo in a bamboo grove high and low, and keep to the height where nobody says what it is', () => {
		for (const height of [50, 1500]) {
			expect(getForestMix(types().bamboo, height).kinds.bamboo_clump).toBeGreaterThan(0.9);
		}

		expect(getForestMix(0, 500)).toBeNull();
	});
	it('should read the tile a place lies on, and the one beside it while that is not there', () => {
		const tile = {position: {x: 0, z: 0}, forestTypes: filled(types().bamboo)};
		const mix = createForestMix((x, z) => x >= 0 && x < Size && z >= 0 && z < Size ? tile : undefined, Size);

		expect(mix(300, 300, 100).kinds.bamboo_clump).toBeGreaterThan(0.9);
		expect(mix(300, 300, 101)).toBe(mix(10, 600, 99));
		expect(mix(-15, 300, 100)).toBe(mix(300, 300, 100));
		expect(mix(-50, 300, 100)).toBeNull();
		expect(createForestMix(() => ({position: {x: 0, z: 0}, forestTypes: null}), Size)(1, 1, 900)).toBeNull();
	});
	it('should say how many trees of a tile have needles, for the color of the crowns far away', () => {
		const {conifer, mixed, bamboo} = types();
		const half = filled(conifer);

		half.fill(0, 0, half.length / 2);
		expect(getNeedles(half)).toBe(254);
		expect(getNeedles(filled(mixed))).toBe(127);
		expect(getNeedles(filled(bamboo))).toBe(0);
		expect([getNeedles(null), getNeedles(filled(0))]).toEqual([UnknownNeedles, UnknownNeedles]);
	});
});
