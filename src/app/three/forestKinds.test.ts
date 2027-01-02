import * as fs from "fs";
import * as path from "path";
import getMapmoor from "~/lib/mapmoor";
jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));

import {createForestMix, getForestMix, getLateKinds, getNeedles, UnknownNeedles} from "~/app/three/forestKinds";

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
				expect(scale).toBeLessThanOrEqual(1.5);
			}
		}

		for (const {kinds} of Object.values<{kinds: object}>(config.woods.stands)) {
			for (const kind of Object.keys(kinds)) {
				expect(forest).toContain(kind);
			}
		}
	});
	it('should fetch the trees of the high mountains and the coast only where they grow, and plant others until they are here (#1426)', () => {
		const late = {isHere: false, want: jest.fn()};
		const names = (type: number, height: number): string[] => Object.keys(getForestMix(type, height, late).kinds);
		const isLate = (kind: string): boolean => getLateKinds().includes(kind);

		for (const height of [50, 800, 2200]) {
			names(types().broadleaved, height);
			names(types().bamboo, height);
			names(types().mixedBamboo, height);
		}

		names(types().plantedConifer, 1000);
		expect(late.want).not.toHaveBeenCalled();

		for (const [type, height] of [[types().conifer, 1000], [types().conifer, 2200], [types().conifer, 2800], [types().conifer, 3500], [types().windbreak, 5], [types().mangrove, 0]]) {
			late.want.mockClear();
			late.isHere = false;
			expect(names(type, height).filter(isLate)).toEqual([]);
			expect(late.want).toHaveBeenCalled();
			late.isHere = true;
			expect(names(type, height).every(isLate)).toBe(true);
		}
	});
	it('should have a file, a code name and a distance to the next tree for each of them', () => {
		const files = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../tools/library-list.json'), 'utf8')).files;

		expect(getLateKinds().length).toBe(13);

		for (const kind of getLateKinds()) {
			for (const level of ['', '_mid', '_far']) {
				expect(files).toHaveProperty([`styles/modern/realistic/nature/forest_trees/${kind}${level}.glb`]);
			}

			expect(config.models[kind]).toContain(`/forest_trees/${kind}.glb`);
			expect(config.woods.spacings[kind]).toBeGreaterThan(2);
		}

		expect(Object.keys(config.woods.spacings).sort()).toEqual(getLateKinds().sort());
	});
	it('should plant three young cypresses for an old one, a dead fir in ten, and mangroves no smaller than they are', () => {
		const {kinds: cypress} = getForestMix(types().plantedConifer, 2250);
		const {kinds: fir} = getForestMix(types().conifer, 3600);

		expect(cypress.taiwan_cypress_a / cypress.taiwan_cypress_b).toBeCloseTo(3);
		expect(fir.taiwan_fir_dead).toBeCloseTo(0.1);
		expect(getForestMix(types().mangrove, 0).scale).toBeGreaterThanOrEqual(1);
	});
	it('should ask again once the trees are here', () => {
		const late = {isHere: false, want: (): void => undefined};
		const mix = createForestMix(() => ({position: {x: 0, z: 0}, forestTypes: filled(types().mangrove)}), Size, late);

		expect(mix(300, 300, 0).kinds).toHaveProperty('tree_round_a');
		late.isHere = true;
		expect(mix(300, 300, 0).kinds).toHaveProperty('mangrove_a');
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
