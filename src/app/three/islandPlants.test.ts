import * as fs from "fs";
import * as path from "path";
import parseGLB from "~/app/objects/models/parseGLB";
import {growPlants, isPlant, leaveOutGreens, PlantSquares, Trail} from "./islandPlants";
import {toIsland} from "~/lib/scenery/island";
import {Area, AreaNames, readWood} from "~/lib/scenery/town";
import config from "~/resources/config.json";

jest.mock('~/resources/config.json', () => ({__esModule: true, default: jest.requireActual('~/resources/config.json')}));
jest.mock('three/webgpu', () => ({}), {virtual: true});
jest.mock('three/tsl', () => ({}), {virtual: true});
jest.mock('~/app/systems/ControlsSystem', () => ({}));
jest.mock('~/app/three/bank', () => ({}));
jest.mock('~/app/three/forestParts', () => ({}));
jest.mock('~/app/three/plantAssets', () => ({}));
jest.mock('~/app/three/sceneryModels', () => ({}));
jest.mock('~/app/three/sightClear', () => ({}));

const Folder = path.join(__dirname, '../../resources/reserved/town');
const {kinds} = config.scenery.plants as unknown as {kinds: Record<string, {as: Record<string, number>; tall?: {as: Record<string, number>}}>};
const models = [...new Set(Object.values(kinds).flatMap(({as, tall}) => [...Object.keys(as), ...Object.keys(tall?.as ?? {})]))];
const sizes = Object.fromEntries(models.map(name => [name, 10]));

test('every model is one of the plants that lie with the site', () => {
	const files = JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources/libraryFiles.json'), 'utf8'));

	for (const name of models) {
		for (const level of ['', '_mid', '_far']) {
			expect(files).toHaveProperty([`styles/modern/realistic/nature/${name}${level}.glb`]);
		}
	}
});

test('every tree of the island stands where its file says', () => {
	let count = 0;

	for (const area of AreaNames.map((name): Area => JSON.parse(fs.readFileSync(path.join(Folder, `${name}.json`), 'utf8')))) {
		const file = area.wood && fs.readFileSync(path.join(Folder, area.wood.file));
		const wood = file ? readWood(area, file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer) : {};
		const places: Record<string, number[][]> = {...area.props, ...wood};
		const {big, low} = growPlants(places, sizes);

		// what is thinned out is known by its name; of all others none is missing
		const all = Object.keys(places).filter(slot => slot in kinds && slot !== 'townBamboo').reduce((sum, slot) => sum + places[slot].length, 0);
		const grown = [...big, ...low];

		expect(grown.filter(({kind}) => kind !== 'forest/bamboo_clump')).toHaveLength(all);
		count += grown.length;

		for (const {x, z} of grown) {
			const at = toIsland(x, z);

			expect(Object.entries(places).some(([slot, own]) => slot in kinds && own.some(([px, , pz]) => Math.hypot(px - at.x, pz - at.z) < 0.01))).toBe(true);
		}
	}

	expect(count).toBeGreaterThan(1800);
});

test('bamboo is a clump for several stems, and big trees are no garden trees', () => {
	const places = {townBamboo: [[0, 1, 0, 0, 2], [1, 1, 0, 0, 2], [9, 1, 0, 0, 2]], townPineFar: [[0, 0, 50, 0, 1], [20, 0, 50, 0, 5]]};
	const {big} = growPlants(places, sizes);

	expect(big.filter(({kind}) => kind === 'forest/bamboo_clump')).toHaveLength(2);
	expect(growPlants({townBamboo: [[0, 1, 0, 0, 2], [3.5, 1, 0, 0, 2]]}, sizes, undefined, true).big).toHaveLength(1);
	expect(big.filter(({kind}) => kind === 'garden/pine')).toHaveLength(1);
	expect(big.filter(({kind}) => kind.startsWith('forest/cryptomeria'))).toHaveLength(1);
});

test('each plant is in one square only', () => {
	const plants = Array.from({length: 200}, (_, i) => ({x: i * 1.7 - 100, z: i * -2.3 + 90})) as any[];
	const squares = new PlantSquares(plants);
	const found: any[] = [];

	for (let x = -480; x < 480; x += 48) {
		for (let z = -480; z < 480; z += 48) {
			found.push(...squares.get(x, z, x + 48, z + 48));
		}
	}

	expect(found).toHaveLength(200);
	expect(new Set(found).size).toBe(200);
});

test('the old model is left out where a plant stands for all of it', () => {
	expect(isPlant('townCherry')).toBe(true);
	// its trunk, its hanging roots and the red cloth stay
	expect(isPlant('townBanyan')).toBe(false);
	expect(isPlant('townPot')).toBe(false);
});

describe('the trails (tools/scenery/greens.py)', () => {
	const trails: Record<string, Trail> = JSON.parse(fs.readFileSync(path.join(Folder, '../plants/trails.json'), 'utf8'));
	const read = (file: string): ReturnType<typeof parseGLB> => {
		const data = fs.readFileSync(path.join(Folder, file));

		return parseGLB(data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer);
	};

	test('the files are those the plants were looked for in, and the count of what goes is right', () => {
		for (const [name, trail] of Object.entries(trails)) {
			for (const level of (['far', 'near'] as const).filter(one => trail[one])) {
				const glb = read(`${name}_${level}.glb`);
				const cleared = leaveOutGreens(glb, trail[level]);

				expect(cleared).not.toBeNull();

				const count = (model: typeof glb): number => model.parts.reduce((sum, part) => sum + part.count, 0) / 3;

				expect(count(glb) - count(cleared)).toBe(trail[level].gone.reduce((sum, value, i) => sum + (i % 2 ? value : 0), 0));
			}
		}
	});

	test('a file made anew is drawn whole', () => {
		expect(leaveOutGreens(read('south_far.glb'), {part: 1, of: 1, gone: [0, 1]})).toBeNull();
	});

	test('every plant of theirs has a model', () => {
		for (const {props} of Object.values(trails)) {
			const {big, low} = growPlants(props, sizes);

			expect(big.length + low.length).toBe(Object.values(props).flat().length);
		}
	});
});
