import openLibraryPicture from "~/app/world/libraryPicture";
import ModelLibrary from "~/app/world/ModelLibrary";

jest.mock('~/app/world/ModelLibrary', () => ({__esModule: true, default: {loadRemote: jest.fn(async () => new ArrayBuffer(4))}}));

const close = jest.fn();
const decode = jest.fn(async (_: Blob, {resizeWidth = 2048, resizeHeight = 1024}: ImageBitmapOptions) => ({width: resizeWidth, height: resizeHeight, close}));

beforeEach(() => {
	jest.clearAllMocks();
	Object.assign(global, {createImageBitmap: decode});
});

it('opens a picture once for all who ask for it in one size, so it is on the card once (#1082)', async () => {
	const [woods, trees] = await Promise.all([openLibraryPicture('leaves.webp', 1024), openLibraryPicture('leaves.webp', 1024)]);

	expect(woods).toBe(trees);
	expect(ModelLibrary.loadRemote).toHaveBeenCalledTimes(1);
	expect(await openLibraryPicture('leaves.webp', 512)).not.toBe(woods);
});

it('keeps the shape of one that is made smaller, and lets go of the full size', async () => {
	expect(await openLibraryPicture('wide.webp', 512)).toMatchObject({width: 512, height: 256});
	expect(close).toHaveBeenCalledTimes(1);
});

it('leaves one alone that is small enough', async () => {
	expect(await openLibraryPicture('small.webp', Infinity)).toMatchObject({width: 2048, height: 1024});
	expect(decode).toHaveBeenCalledTimes(1);
	expect(close).not.toHaveBeenCalled();
});

it('asks again for one that did not come', async () => {
	(ModelLibrary.loadRemote as jest.Mock).mockRejectedValueOnce(new Error('offline'));

	await expect(openLibraryPicture('litter.jpg', 512)).rejects.toThrow('offline');
	await expect(openLibraryPicture('litter.jpg', 512)).resolves.toBeDefined();
});
