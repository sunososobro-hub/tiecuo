import * as fs from 'fs';
import * as path from 'path';
import parseGLB from "~/app/objects/models/parseGLB";
import buildDoorModel from "~/app/objects/models/doorModel";
import ShopSignModels from "~/app/objects/models/ShopSignModels";
import {linearToSRGB} from "~/app/objects/models/ModelPalette";
import * as modelList from '~/resources/models.json';

// The doors and shop signs are built in code and also copied from the library: both must look the same
// Only needed to load files, which is not done here
jest.mock('~/app/world/ModelLibrary', () => ({}));
jest.mock('~/resources/signGlyphs.json', () => ({default: jest.requireActual('~/resources/signGlyphs.json')}));
jest.mock('earcut', () => ({default: jest.requireActual('earcut')}));
describe('library copies of built models', () => {
	const models = modelList.models as Record<string, {local: string}>;
	const built = [
		['doorPart', buildDoorModel('part')], ['doorMap', buildDoorModel('map')],
		...ShopSignModels.getModels().map((model, i) => [`shopSign${String(i + 1).padStart(2, '0')}`, model] as const)
	] as const;

	it.each(built)('%s is the same as the built one', (name, model) => {
		const file = fs.readFileSync(path.join(__dirname, '../../../resources', models[name as string].local));
		const copy = parseGLB(new Uint8Array(file).buffer);
		const expected = model as ReturnType<typeof buildDoorModel>;

		expect(copy.position).toEqual(expected.position);
		expect(copy.indices).toEqual(expected.indices);
		expect(copy.color.every((v, i) => Math.abs(linearToSRGB(v) - expected.color[i]) < 1e-5)).toBe(true);
	});
});
