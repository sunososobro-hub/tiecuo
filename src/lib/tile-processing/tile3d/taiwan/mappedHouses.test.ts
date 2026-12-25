import replaceMappedHouses from "~/lib/tile-processing/tile3d/taiwan/mappedHouses";

const Size = 611.4962158203125;
const [tx, ty] = [54821, 28082];
// Any spot in the tile's own coordinates (x north, z east)
const [cx, cz] = [300, 300];

const nodes = (points: number[][]): any => points.map(([x, y]) => ({type: 'node', x, y}));
/** Runs east, south of the house */
const road: any = {type: 'polyline', nodes: nodes([[cx - 10, cz - 50], [cx - 10, cz + 50]]), descriptor: {type: 'path', pathType: 'roadway'}};
const house = (depth: number, width: number, extra: any = {}, x: number = cx): any => ({
	type: 'area', osmReference: {type: 1, id: 7},
	descriptor: {
		type: 'building', buildingFoundation: true, buildingWindows: true, buildingRoofHeight: 0,
		buildingRoofType: 'flat', buildingRoofMaterial: 'default', buildingFacadeMaterial: 'plaster',
		buildingFacadeColor: 0xffffff, ...extra
	},
	rings: [{type: 1, nodes: nodes([[x, cz], [x + depth, cz], [x + depth, cz + width], [x, cz + width], [x, cz]])}]
});
const replace = (area: any): ReturnType<typeof replaceMappedHouses> => replaceMappedHouses([area], [road], tx, ty, 1);

test('a small house becomes a house of parts, facing its road', () => {
	const {areas, lots} = replace(house(12, 4.5));

	expect(areas).toHaveLength(0);
	expect(lots).toHaveLength(1);
	expect(lots[0].x).toBeCloseTo(cx);
	expect(lots[0].z).toBeCloseTo(cz + 2.25);
	expect(lots[0].fx).toBeCloseTo(-1);
});

test('a wider house becomes two side by side', () => {
	expect(replace(house(11, 10)).lots).toHaveLength(2);
});

test('big buildings, tagged ones stay as they are', () => {
	for (const area of [house(30, 40), house(12, 4.5, {buildingKind: 'school'})]) {
		expect(replace(area)).toEqual({areas: [area], lots: []});
	}
});
