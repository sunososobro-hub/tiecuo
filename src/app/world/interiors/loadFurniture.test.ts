import * as fs from 'fs';
import * as path from 'path';
import loadFurniture from "~/app/world/interiors/loadFurniture";

// the bundled copies of the library stand in for R2
const Library = path.join(__dirname, '../../../resources/library');
const mockRead = (file: string): ArrayBuffer => new Uint8Array(fs.readFileSync(path.join(Library, path.basename(file)))).buffer;

jest.mock('~/app/world/ModelLibrary', () => ({
	__esModule: true,
	default: {
		loadRemote: async (file: string): Promise<ArrayBuffer> => file.endsWith('index.json') ?
			new TextEncoder().encode(JSON.stringify({categories: {all: {items: {
				wardrobe: {file: 'wardrobe.glb'}, staff_locker: {file: 'staff_locker.glb'}
			}}}})).buffer as ArrayBuffer :
			mockRead(file)
	}
}));
jest.mock('~/app/world/openPicture', () => ({__esModule: true, default: jest.fn(async () => ({close: jest.fn()}))}));
jest.mock('~/app/three/engineChoice', () => ({savesMemory: true}));

beforeAll(() => {
	Object.assign(global, {
		OffscreenCanvas: class {
			public getContext(): object {
				return {fillRect: jest.fn(), drawImage: jest.fn()};
			}
		},
		createImageBitmap: async (): Promise<object> => ({})
	});
});

it('gives the parts that show one picture the same one, so it is on the card once (#786)', async () => {
	for (const model of ['wardrobe', 'staff_locker']) {
		const first = await loadFurniture(model);
		const again = await loadFurniture(model);

		expect(first.length).toBeGreaterThan(2);
		expect(new Set([...first, ...again].map(part => part.picture)).size).toBe(1);
	}
});
