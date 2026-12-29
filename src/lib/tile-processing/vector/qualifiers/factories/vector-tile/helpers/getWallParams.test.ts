import getWallParams from "./getWallParams";

test('a seawall is a low parapet, unless the map gives its height', () => {
	expect(getWallParams({wallType: 'seawall'}).height).toBe(1);
	expect(getWallParams({wallType: 'seawall', height: 2.5}).height).toBe(2.5);
	expect(getWallParams({}).height).toBe(3);
});
