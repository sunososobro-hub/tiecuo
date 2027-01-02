import {readdirSync, readFileSync} from 'node:fs';
import '../../../partmoor/look/concrete.js';
import {getCloseGround, getCloseLand, getConcreteLook, getLook, getOpenRecipes} from './closeGround';
import {CloseRecipe, GroundMaterials} from './groundCatalog';
import config from "~/resources/config.json";

jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));
// no graphics card here: nothing of a shader is built in these tests
jest.mock('three/webgpu', () => ({}), {virtual: true});
jest.mock('three/tsl', () => ({uniform: (value: unknown): unknown => ({value})}), {virtual: true});
jest.mock('~/app/three/engineChoice', () => ({isPhone: (): boolean => false}));

const used = GroundMaterials.filter(({close}) => close);
const recipes = Object.keys(config.closeGround) as CloseRecipe[];
const looksOf = (recipe: CloseRecipe): string[] => Object.keys(config.closeGround[recipe].looks);

describe('the ground near the camera (#1420)', () => {
	it('has a look for every ground of the catalog that asks for one, and no look for nobody', () => {
		for (const recipe of recipes) {
			expect(used.filter(({close}) => close.recipe === recipe).flatMap(({close: {look}}) => typeof look === 'string' ? [look] : Object.values(look)).sort()).toEqual(looksOf(recipe).sort());
		}

		expect(used.map(({name}) => name)).toEqual(['柏油', '水泥', '路磚', '石塊路', '工地土', '沙地', '灌木叢地面', '農田（甲）', '農田（乙）', '農田（丙）', '鐵道道碴', '泥土路', '沙土路', '碎石', '底層地面（土和草）', '樹林地面']);
	});

	it('has a look for each texture where they differ, and for no other', () => {
		for (const {ids, close: {look}} of used) {
			expect(typeof look === 'string' ? ids : Object.keys(look).map(Number).sort()).toEqual(typeof look === 'string' ? ids : [...ids].sort());
		}
	});

	it('only says numbers that partmoor knows', () => {
		const known: Record<CloseRecipe, object> = {
			soil: Partmoor.SOIL, asphalt: Partmoor.ASPHALT, paving: {...Partmoor.PAVING, stones: 0}, gravel: Partmoor.GRAVEL, ballast: Partmoor.GRAVEL,
			field: {...Partmoor.SOIL, ...Partmoor.FIELD, picture: 0, rows: 0, top: 0, green: 0, bumps: 0, soak: 0}, track: {...Partmoor.SOIL, ...Partmoor.TRACK, bumps: 0, soak: 0},
			sand: {...Partmoor.SAND, bumps: 0, soak: 0, shore: []}, woodland: {...Partmoor.WOODLAND, plain: [], soak: 0}, concrete: Partmoor.CONCRETE.close
		};

		for (const recipe of recipes) {
			for (const look of looksOf(recipe)) {
				expect(Object.keys(known[recipe])).toEqual(expect.arrayContaining(Object.keys(getLook(recipe, look, true))));
			}
		}
	});

	it('gives a phone two kinds of earth in one place at most: three are more than a tenth slower', () => {
		for (const look of looksOf('soil')) {
			const {packed, clods, cracked} = getLook('soil', look, true);

			expect([packed, clods, cracked].filter(share => [share].flat().some(Boolean)).length).toBeLessThanOrEqual(2);
		}
	});

	it('has as many stones to a picture as it is wide, or the joints would lie beside those of the picture', () => {
		// meters one repeat is laid in: mapmoor's PavementSize at our latitude, and the units of cobblestones
		const pictures: Record<string, number> = {pavement: 1.6 / Math.cos(24 * Math.PI / 180), cobblestone: 6};

		for (const look of looksOf('paving')) {
			const {stones, size} = getLook('paving', look, false) as {stones: number; size: number[]};

			expect(size[0]).toBe(size[1]);
			expect(Math.abs(stones * size[0] / pictures[look] - 1)).toBeLessThan(0.02);
		}
	});

	it('leaves no earth between stones on a phone: that is more than a tenth slower', () => {
		expect([getLook('gravel', 'gravel', true).share ?? 1, getLook('ballast', 'railway', true).share ?? 1]).toEqual([1, 1]);
	});

	it('leaves the ridges of a field, the crests of sand and the heaps of a wood dry in the heaviest rain', () => {
		// partmoor's water.js: the lowest places fill first, all of it is under water from there on
		const isAllWet = (wetness: number): boolean => wetness >= 0.65;

		for (const recipe of ['field', 'track', 'sand', 'woodland'] as const) {
			for (const look of looksOf(recipe)) {
				const {soak} = getLook(recipe, look, true) as {soak: number};

				expect(soak).toBeGreaterThan(0);
				expect(isAllWet(soak)).toBe(false);
			}
		}
	});

	it('gives concrete its grains only: joints, broken edges and cracks would lie across those that are drawn already (#1464)', () => {
		(global as any).location = {search: ''};

		for (const look of [getLook('concrete', 'yard', true), getConcreteLook('ditch'), getConcreteLook('quay')]) {
			const {gap, chip, step, corner, crack, seamCracks} = look as Record<string, unknown>;

			expect([gap, chip, step, corner, crack, seamCracks]).toEqual([0, 0, 0, 0, 0, 0]);
		}

		(global as any).location = {search: '?closeground=0'};
		expect(getConcreteLook('ditch')).toBeNull();
		delete (global as any).location;
	});

	it('can be switched one by one, by the config and in the address', () => {
		expect(getOpenRecipes('')).toEqual(recipes.filter(name => config.closeGround[name].on));
		expect(getOpenRecipes('?closeground=0')).toEqual([]);
		expect(getOpenRecipes('?closeground=soil&day=1')).toEqual(['soil']);
	});

	it('leaves the shaders alone when it is off', () => {
		const ground = {} as any;

		(global as any).location = {search: '?closeground=0'};
		expect(getCloseGround({}, ground, {} as any)).toBeNull();
		// the same place, and nothing worked out before
		expect(getCloseLand(ground, {} as any, {} as any, {})).toEqual({close: null, input: {ground}});
		expect(getCloseLand(ground, {} as any, {} as any, {}).input.ground).toBe(ground);
		delete (global as any).location;
	});

	it('shares one picture of stones with the concrete of harbours', () => {
		const makers = readdirSync(__dirname).filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts'))
			.filter(file => readFileSync(`${__dirname}/${file}`, 'utf8').includes('createConcreteGrit('));

		expect(makers).toEqual(['closeGrit.ts']);
	});
});
