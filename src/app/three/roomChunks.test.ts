import planChunks, {Chunk} from "./roomChunks";

const corners = (): number => 10;
const show = (chunks: Chunk<string>[], rooms: string): Chunk<string>[] => {
	const {kept, made} = planChunks(chunks, [...rooms], corners, 30);

	return [...kept, ...made];
};
const names = (chunks: Chunk<string>[]): string[] => chunks.map(({rooms}) => rooms.join(''));

describe('planChunks', () => {
	it('fills one chunk after the other', () => {
		expect(names(show([], 'abcdefg'))).toEqual(['abc', 'def', 'g']);
	});

	it('leaves the full ones alone when a door opens', () => {
		const before = show([], 'abcd');
		const {kept, gone, made} = planChunks(before, [...'abcde'], corners, 30);

		expect(kept).toEqual([before[0]]);
		expect(gone).toEqual([before[1]]);
		expect(names(made)).toEqual(['de']);
	});

	it('makes nothing when all is there', () => {
		const before = show([], 'abcd');

		expect(planChunks(before, [...'dcba'], corners, 30)).toEqual({kept: before, gone: [], made: []});
	});

	it('shows every room that is left once after one has gone', () => {
		const before = show([], 'abcdefg');

		for (const rooms of ['acdefg', 'abcdef', 'bf', '', 'gabczx']) {
			expect(names(show(before, rooms)).join('').split('').sort()).toEqual([...rooms].sort());
		}
	});
});
