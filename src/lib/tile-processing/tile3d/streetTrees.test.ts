import {readFileSync} from "fs";
import markStreetTrees, {getDescribedTrees, StreetTreeRules} from "~/lib/tile-processing/tile3d/streetTrees";
import {getTreeTextureScaling, StreetTreePicture} from "~/lib/tile-processing/tile3d/utils";

const rules: StreetTreeRules = JSON.parse(readFileSync('src/resources/config.json', 'utf8')).streetTrees;
/** Map units to a meter */
const scale = 1.1;
const tree = (x: number, z: number): any => ({type: 'instance', instanceType: 'tree', x: x * scale, y: 5, z: z * scale, scale: 12 * scale, textureId: 0});
const square = (type: string, x0: number, z0: number, x1: number, z1: number): any => ({
	descriptor: {type}, rings: [{nodes: [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, y]) => ({x: x * scale, y: y * scale}))}]
});
const node = (x: number, z: number, descriptor: any): any => ({x: x * scale, y: z * scale, descriptor: {type: 'tree', ...descriptor}});
const isStreetTree = ({textureId}: any): boolean => textureId === StreetTreePicture;
/** In meters */
const getHeight = (instance: any): number => instance.scale / getTreeTextureScaling(instance.textureId) / scale;

/** A road along x = 0, 3 m to each side */
async function mark(instances: any[], {areas = [], nodes = [], rise = 0}: {areas?: any[]; nodes?: any[]; rise?: number} = {}): Promise<void> {
	await markStreetTrees(instances, getDescribedTrees(instances, nodes), {
		map: {nodes, areas}, scale, rules,
		space: {gap: (x): number => Math.abs(x) > 9 ? Infinity : Math.abs(x) - 3},
		getHeights: async (at): Promise<Float64Array> => Float64Array.from({length: at.length / 2}, (_, i) => at[i * 2] / scale * rise)
	});
}

describe('trees along roads', () => {
	test('are of the street as far as the config says, the rest stays as it was', async () => {
		const [near, far, bench] = [tree(4, 10), tree(3 + rules.toRoad + 0.5, 10), {...tree(4, 20), instanceType: 'bench'}];

		await mark([near, far, bench]);
		expect([near, far, bench].map(isStreetTree)).toEqual([true, false, false]);
		expect(getHeight(near)).toBeGreaterThanOrEqual(rules.height[0]);
		expect(getHeight(near)).toBeLessThanOrEqual(rules.height[1]);
		expect(far).toEqual(tree(3 + rules.toRoad + 0.5, 10));
		expect(near.y).toBe(5);
	});

	test('the same every time', async () => {
		const [a, b] = [tree(4, 10), tree(4, 10)];

		await mark([a]);
		await mark([b]);
		expect(a).toEqual(b);
	});

	test('what the map says about a tree comes first, also when it was moved off the road', async () => {
		const all = [tree(4, 10), tree(4, 20), tree(4, 30)];
		const nodes = [
			node(4, 10, {height: 9, treeType: 'genericBroadleaved'}), node(4, 20, {treeType: 'genericNeedleleaved'}),
			node(4, 30, {treeType: 'genericBroadleaved'})
		];
		const described = getDescribedTrees(all, nodes);

		all[0].x += 1;
		expect(all.map(one => described.has(one))).toEqual([true, true, false]);

		const mapped = [tree(4, 10), tree(4, 20), tree(4, 30)];

		await mark(mapped, {nodes});
		expect(mapped.map(isStreetTree)).toEqual([false, false, true]);
	});

	test('not in woods and gardens, nor on a hillside', async () => {
		const all = [tree(4, 10), tree(4, 30), tree(4, 50)];

		await mark(all, {areas: [square('forest', 3.5, 0, 40, 20), square('garden', 3.5, 25, 40, 40)]});
		expect(all.map(isStreetTree)).toEqual([false, false, true]);

		const [hill, street] = [tree(4, 10), tree(4, 10)];

		await mark([hill], {rise: rules.steepest * 1.2});
		await mark([street], {rise: rules.steepest * 0.8});
		expect([hill, street].map(isStreetTree)).toEqual([false, true]);
	});

	test('the crown stays out of the wall, and above the heads', async () => {
		const [beside, close] = [tree(4, 10), tree(4, 110)];

		await mark([beside, close], {areas: [square('building', 6.2, 0, 20, 20), square('building', 4.5, 100, 20, 120)]});
		expect(getHeight(beside) * rules.crown).toBeCloseTo(2.2);
		expect(getHeight(close)).toBeCloseTo(rules.lowest);
	});
});
