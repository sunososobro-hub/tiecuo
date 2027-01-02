import {readFileSync} from "fs";
import markStreetTrees, {getDescribedTrees, markTownShrubs, StreetTreeRules} from "~/lib/tile-processing/tile3d/streetTrees";
import {ConiferPicture, getTreeTextureScaling, RoundStreetTreePicture, StreetTreePicture} from "~/lib/tile-processing/tile3d/utils";

const rules: StreetTreeRules = JSON.parse(readFileSync('src/resources/config.json', 'utf8')).streetTrees;
/** Map units to a meter */
const scale = 1.1;
const tree = (x: number, z: number): any => ({type: 'instance', instanceType: 'tree', x: x * scale, y: 5, z: z * scale, scale: 12 * scale, textureId: 0});
const square = (type: string, x0: number, z0: number, x1: number, z1: number): any => ({
	descriptor: {type}, rings: [{nodes: [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, y]) => ({x: x * scale, y: y * scale}))}]
});
const node = (x: number, z: number, descriptor: any): any => ({x: x * scale, y: z * scale, descriptor: {type: 'tree', ...descriptor}});
const isStreetTree = ({textureId}: any): boolean => textureId === StreetTreePicture || textureId === RoundStreetTreePicture;
const getSize = ({textureId}: any): Pick<StreetTreeRules, 'height' | 'crown' | 'lowest'> => textureId === RoundStreetTreePicture ? rules.round : rules;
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
		expect(getHeight(near)).toBeGreaterThanOrEqual(getSize(near).height[0]);
		expect(getHeight(near)).toBeLessThanOrEqual(getSize(near).height[1]);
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
		expect(getHeight(beside) * getSize(beside).crown).toBeCloseTo(2.2);
		expect(getHeight(close)).toBeCloseTo(getSize(close).lowest);
	});

	test('a row of them is of two kinds, and no two alike', async () => {
		const row = Array.from({length: 200}, (_, i) => tree(4, i * 8.3));

		await mark(row);

		const share = row.filter(({textureId}) => textureId === RoundStreetTreePicture).length / row.length;

		expect(row.every(isStreetTree)).toBe(true);
		expect(Math.abs(share - rules.round.share)).toBeLessThan(0.12);
		expect(new Set(row.map(getHeight)).size).toBeGreaterThan(50);
		expect(new Set(row.map(({rotation}) => rotation)).size).toBeGreaterThan(50);
	});

	test('a conifer of the map beside a road or a house is one of a garden, as high as the map says', async () => {
		const all = [4, 40, 40, 4].map((x, i) => ({...tree(x, 20 + i * 100), textureId: 1}));
		const nodes = [
			node(4, 20, {treeType: 'genericNeedleleaved'}), node(40, 120, {treeType: 'fir'}), node(40, 220, {treeType: 'fir'}),
			node(4, 320, {treeType: 'fir', height: 12})
		];

		await mark(all, {nodes, areas: [square('building', 46, 210, 60, 230)]});
		// the second stands alone, out on the land
		expect(all.map(({textureId}) => textureId)).toEqual([ConiferPicture, 1, ConiferPicture, ConiferPicture]);
		expect(getHeight(all[0])).toBeLessThanOrEqual(rules.conifer.height[1]);
		expect(getHeight(all[3])).toBeCloseTo(12);
	});

	test('from far away each is the picture it was: what is between the numbers is dropped or rounded', () => {
		for (const [picture, whole] of [[StreetTreePicture, 2], [RoundStreetTreePicture, 2], [ConiferPicture, 1]]) {
			expect([Math.trunc(picture), Math.round(picture), Math.fround(picture)]).toEqual([whole, whole, picture]);
		}
	});

	test('the bushes of a small shrubbery in a town are clipped ones, the weeds and those of the hills are not', () => {
		const bush = (x: number, z: number, scale2: number = 1): any => ({...tree(x, z), instanceType: 'shrubbery', scale: scale2 * scale});
		const all = [bush(20, 10), bush(20, 11, 0.2), bush(220, 30), bush(20, 310), bush(100, 100)];

		markTownShrubs(all, {
			map: {nodes: [], areas: [
				square('shrubbery', 10, 0, 30, 20), square('building', 32, 0, 40, 20),
				// too large, though there is a house, and too far from everything
				square('shrubbery', 200, 0, 260, 60), square('building', 262, 0, 270, 20),
				square('shrubbery', 10, 300, 30, 320)
			]},
			space: {gap: (): number => Infinity}, scale, getHeights: null, rules
		});
		expect(all.map(({instanceType}) => instanceType)).toEqual(['townShrub', 'shrubbery', 'shrubbery', 'shrubbery', 'shrubbery']);
	});
});
