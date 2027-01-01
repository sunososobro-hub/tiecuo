import {readFileSync} from "fs";
import * as path from "path";
import plants from "~/app/objects/models/plantList";
import parseGLB from "~/app/objects/models/parseGLB";
import {Land} from "~/app/three/landCover";
import createYardLayers, {YardPlant, YardRules} from "~/app/three/yards";

const rules: YardRules = JSON.parse(readFileSync('src/resources/config.json', 'utf8')).yards;
const groups = [rules.trees, rules.bushes, rules.slopes];
const shapes = Object.fromEntries(plants.yards.map(name => {
	const {buffer, byteOffset, byteLength} = readFileSync(path.join(__dirname, `../../resources/library/plants/${name}.glb`));
	const {position, uv1, parts} = parseGLB(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer);
	const corners = Array.from({length: position.length / 3}, (_, i) => Array.from(position.subarray(i * 3, i * 3 + 3)));

	return [name, {
		height: Math.max(...corners.map(([, y]) => y)), reach: Math.max(...corners.map(([x, , z]) => Math.hypot(x, z))),
		hasWind: uv1.length === position.length / 3 * 2, material: parts[0].name
	}];
}));
const sizes = Object.fromEntries(Object.entries(shapes).map(([name, {height}]) => [name, height]));

/** A road along z = 0, 3 m to each side, and a house 12 m deep that stands 20 m beside it; `rise` to the north */
function grow({rise = 0, base = 0, isWood = false, isBare = false, cover = 0, known = sizes} = {}): {big: YardPlant[]; young: YardPlant[]} {
	const road = (_x: number, z: number): number => Math.abs(z) - 3;
	const house = (x: number, z: number): number => Math.hypot(Math.max(0, Math.abs(x % 40 - 20) - 6), Math.max(0, Math.abs(z - 29) - 6));
	const layers = createYardLayers({
		land: {
			getLand: (x, z) => road(x, z) <= 0 ? Land.Road : house(x, z) <= 0 ? Land.Built : Land.Open,
			getRoadDistance: road, getBuiltDistance: (x, z) => Math.min(road(x, z), house(x, z)), getSteepness: () => rise
		},
		growth: {getCover: () => cover, getConcrete: () => 0}, faces: {getRock: () => 0},
		height: x => base + x * rise, isWood: () => isWood, isBare: () => isBare, sizes: known, rules
	});

	return {big: <YardPlant[]>layers.big(0, -60, 800, 60), young: <YardPlant[]>layers.young(0, -60, 800, 60)};
}

describe('plants of yards', () => {
	test('every kind of the config is a model of the list, no wider than it says', () => {
		const kinds = groups.flatMap(group => Object.entries(group.kinds));

		expect(new Set(kinds.map(([name]) => name))).toEqual(new Set(plants.yards));

		for (const [name, {crown, height}] of kinds) {
			const {height: high, reach, hasWind, material} = shapes[name];

			expect(reach / high).toBeLessThan(crown * 1.18);
			expect(height[0]).toBeLessThan(height[1]);
			expect([hasWind, material]).toEqual([true, 'Garden']);
		}
	});

	test('the same every time, and in whatever pieces it is asked for', () => {
		const {big, young} = grow();

		expect(grow()).toEqual({big, young});
		expect(big.length).toBeGreaterThan(20);
		expect(young.length).toBeGreaterThan(20);
		expect(new Set(big.map(({kind}) => kind)).size).toBe(Object.keys(rules.trees.kinds).length);
	});

	test('a tree stands beside a house, away from the road, and does not touch the wall', () => {
		for (const {x, z, scale, kind} of grow().big) {
			const gap = Math.hypot(Math.max(0, Math.abs(x % 40 - 20) - 6), Math.max(0, Math.abs(z - 29) - 6));

			expect(gap).toBeLessThanOrEqual(rules.trees.fromHouse);
			expect(Math.abs(z) - 3).toBeGreaterThanOrEqual(rules.trees.fromRoad);
			expect(scale * sizes[kind] * rules.trees.kinds[kind].crown).toBeLessThanOrEqual(gap + 1e-9);
		}
	});

	test('no bush reaches onto the road', () => {
		for (const {z, scale, kind} of grow().young) {
			expect(scale * sizes[kind] * rules.bushes.kinds[kind].crown).toBeLessThanOrEqual(Math.abs(z) - 3 + 1e-9);
		}
	});

	test('nothing in woods, on rails and in snow, and none of a kind that did not come', () => {
		expect(grow({isWood: true})).toEqual({big: [], young: []});
		expect(grow({isBare: true, cover: 1})).toEqual({big: [], young: []});

		const {'garden/pine': _, ...rest} = sizes;

		expect(grow({known: rest as typeof sizes}).big.map(({kind}) => kind)).not.toContain('garden/pine');
	});

	test('on a slope beside a road shell ginger and hibiscus, leaning with it, and not high up', () => {
		const {big, young} = grow({rise: 0.6, cover: 1, isWood: true});

		expect(big).toEqual([]);
		expect(new Set(young.map(({kind}) => kind))).toEqual(new Set(Object.keys(rules.slopes.kinds)));
		expect(young.every(({sx}) => Math.abs(sx - 0.6) < 1e-6)).toBe(true);
		expect(grow({rise: 0.6, cover: 1, isWood: true, base: rules.slopes.highest + 10}).young).toEqual([]);
	});

	test('more cherries in the mountains', () => {
		const share = (base: number): number => {
			const {big} = grow({base});

			return big.filter(({kind}) => kind === 'garden/cherry_tree').length / big.length;
		};

		expect(share(rules.mountain + 100)).toBeGreaterThan(share(0) * 1.4);
	});
});
