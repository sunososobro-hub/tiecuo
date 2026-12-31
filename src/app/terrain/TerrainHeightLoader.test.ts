import TerrainHeightLoader from "~/app/terrain/TerrainHeightLoader";

jest.mock('~/app/terrain/OwnElevationFetcher', () => ({}));

test.each([true, false])('the full size is kept only when asked for: %s', async keepsFullSize => {
	const fetchHeights = jest.fn(async () => new Float32Array(512 * 512).fill(7));
	const loader = new TerrainHeightLoader({fetchHeights, keepsFullSize});
	const loading = loader.getOrLoadTile(3, 4, 12, {});

	loader.update();
	await loading;

	expect(fetchHeights.mock.calls).toEqual([[3, 4, 12]]);
	expect(!!loader.getBitmap(3, 4, 12, 0)).toBe(keepsFullSize);
	expect(loader.getBitmap(3, 4, 12, 1).fetchNearest(255, 255)).toBe(7);
});
