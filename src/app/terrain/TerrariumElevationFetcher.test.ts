import {decodeTerrarium} from './TerrariumElevationFetcher';

jest.mock('~/app/terrain/TerrainNotice', () => jest.fn(), {virtual: true});

test('decodes Terrarium pixels in metres, with the sea floor drawn at 0', () => {
	const pixels = new Uint8ClampedArray([
		128, 0, 0, 255,
		143, 108, 128, 255,
		127, 156, 0, 255
	]);

	expect(Array.from(decodeTerrarium(pixels))).toEqual([0, 3948.5, 0]);
});
