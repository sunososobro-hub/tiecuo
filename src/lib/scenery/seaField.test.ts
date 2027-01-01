import {SeaCells} from "./sea";
import {FieldSide, FieldStep, readSeaField, SeaField, SeaTile, workSeaField} from "./seaField";

const TileSize = 640;
const Cell = TileSize / SeaCells;

/** `isSea`: of the whole map */
function createTile(x: number, z: number, isSea: (x: number, z: number) => boolean, kind: 'sea' | 'river' = 'sea'): SeaTile {
	const position = {x: x * TileSize, z: z * TileSize};
	const isWet = (px: number, pz: number): boolean => isSea(position.x + px, position.z + pz);

	// all of the tile has the bit, land too: what is water says `isWet`
	return {position, sea: new Uint8Array(SeaCells * SeaCells / 8).fill(kind === 'sea' ? 255 : 0), isWet};
}

function work(tiles: SeaTile[], isOpenSea: () => boolean = (): boolean => false, center = {x: 0, z: 0}): SeaField {
	const steps = workSeaField(center, tiles, TileSize, isOpenSea);

	for (;;) {
		const {value, done} = steps.next();

		if (done) {
			return value as SeaField;
		}
	}
}

const all = (isSea: (x: number, z: number) => boolean, kind?: 'sea' | 'river'): SeaTile[] =>
	[-3, -2, -1, 0, 1, 2].flatMap(x => [-3, -2, -1, 0, 1, 2].map(z => createTile(x, z, isSea, kind)));

describe('the way from the sea to the land, for the waves (#1293)', () => {
	it('is 0 on land and grows from the shore, wherever in a cell that runs', () => {
		for (const shore of [0, 2.5, 5, 7.5]) {
			const field = work(all(x => x < shore));

			expect(field.hasSea).toBe(true);

			for (const way of [12, 20, 37, 55, 90]) {
				expect(Math.abs(readSeaField(field, shore - way, 33) - way)).toBeLessThan(Cell / 2 + FieldStep / 2);
			}

			expect(readSeaField(field, shore + 10, 33)).toBe(0);
		}
	});

	it('has the nearest land all around, also a narrow pier', () => {
		const field = work(all((x, z) => !(Math.abs(z) < 6 && x > 0)));

		expect(readSeaField(field, 200, 50)).toBeLessThan(50);
		expect(readSeaField(field, 200, 50)).toBeGreaterThan(38);
		expect(readSeaField(field, 200, -50)).toBeGreaterThan(38);
		expect(readSeaField(field, 200, 0)).toBeLessThan(1);
	});

	it('leaves rivers and ponds flat, and the land of which nothing is known', () => {
		expect(work(all(() => true, 'river')).hasSea).toBe(false);
		expect(work([]).hasSea).toBe(false);

		// one tile of sea among unknown ones
		const field = work([createTile(0, 0, () => true)]);

		expect(readSeaField(field, 320, 320)).toBeGreaterThan(100);
		expect(readSeaField(field, 15, 320)).toBeLessThan(16);
		expect(readSeaField(field, -30, 320)).toBe(0);
	});

	it('goes on over open sea without tiles', () => {
		const field = work([createTile(0, 0, () => true)], () => true);

		expect(readSeaField(field, -30, 320)).toBeGreaterThan(100);
	});

	it('stays where it is when the camera moves on, and ends at its edge', () => {
		const tiles = all(x => x < 3);
		const [a, b] = [work(tiles), work(tiles, undefined, {x: -123, z: 77})];

		expect(readSeaField(b, -40, 20)).toBeCloseTo(readSeaField(a, -40, 20), 5);
		expect(readSeaField(a, -FieldSide / 2 * Cell - 1, 0)).toBe(0);
	});
});
