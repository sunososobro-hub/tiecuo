import {neighbourFiles} from "./modelPeople";

jest.mock("../ModelLibrary", () => ({__esModule: true, default: {}}));

test('what is fetched ahead: every neighbour, and the pictures of those seen dead', () => {
	const all = neighbourFiles(99), none = neighbourFiles(0);

	expect(none.every(path => path.endsWith('.glb'))).toBe(true);
	expect(all).toEqual(expect.arrayContaining(none));
	expect(all.filter(path => path.endsWith('_dead.webp')).length).toBe(none.length);
});
