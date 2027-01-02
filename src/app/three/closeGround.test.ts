import {readdirSync, readFileSync} from 'node:fs';
import '../../../partmoor/look/concrete.js';
import {getCloseGround, getCloseLand, getLook, getOpenRecipes} from './closeGround';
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

		expect(used.map(({name}) => name)).toEqual(['柏油', '工地土', '泥土路', '底層地面（土和草）']);
	});

	it('has a look for each texture where they differ, and for no other', () => {
		for (const {ids, close: {look}} of used) {
			expect(typeof look === 'string' ? ids : Object.keys(look).map(Number).sort()).toEqual(typeof look === 'string' ? ids : [...ids].sort());
		}
	});

	it('only says numbers that partmoor knows', () => {
		const known: Record<CloseRecipe, object> = {soil: Partmoor.SOIL, asphalt: Partmoor.ASPHALT};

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
