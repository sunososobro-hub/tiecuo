import openLibraryPicture from "~/app/world/libraryPicture";
import openPicture from "~/app/world/openPicture";
import ModelLibrary from "~/app/world/ModelLibrary";

jest.mock('~/app/world/openPicture', () => ({__esModule: true, default: jest.fn(async () => ({}))}));
jest.mock('~/app/world/ModelLibrary', () => ({__esModule: true, default: {loadRemote: jest.fn(async () => new ArrayBuffer(4))}}));

it('opens a picture once for all who ask for it in one size, so it is on the card once (#1082)', async () => {
	const [woods, trees] = await Promise.all([openLibraryPicture('leaves.webp', 1024), openLibraryPicture('leaves.webp', 1024)]);

	expect(woods).toBe(trees);
	expect(openPicture).toHaveBeenCalledTimes(1);
	expect(await openLibraryPicture('leaves.webp', 512)).not.toBe(woods);
});

it('asks again for one that did not come', async () => {
	(ModelLibrary.loadRemote as jest.Mock).mockRejectedValueOnce(new Error('offline'));

	await expect(openLibraryPicture('litter.jpg', 512)).rejects.toThrow('offline');
	await expect(openLibraryPicture('litter.jpg', 512)).resolves.toBeDefined();
});
