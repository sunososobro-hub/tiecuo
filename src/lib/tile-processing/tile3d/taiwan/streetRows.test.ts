import createStreetRows, {joinRoads} from "~/lib/tile-processing/tile3d/taiwan/streetRows";
import {HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

jest.mock('~/lib/math/OMBB', () => ({}));
jest.mock('straight-skeleton', () => ({}));

const [TileX, TileY] = [54882, 28049];
const nodes = (points: number[][]): any => points.map(([x, y]) => ({type: 'node', x, y}));
const road = (id: number, points: number[][], roadClass = 'secondary', width = 12): any => ({
	type: 'polyline', osmReference: {type: 1, id}, nodes: nodes(points),
	descriptor: {type: 'path', pathType: 'roadway', roadClass, width}
});
const building = (id: number, x: number, z: number, w: number, d: number, more = {}): any => ({
	type: 'area', osmReference: {type: 1, id},
	descriptor: {
		type: 'building', buildingFoundation: true, buildingWindows: true, buildingRoofHeight: 0, buildingRoofType: 'flat',
		buildingRoofMaterial: 'default', buildingFacadeMaterial: 'plaster', buildingFacadeColor: 0xffffff, ...more
	},
	rings: [{type: 0, nodes: nodes([[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]])}]
});
const street = [road(1, [[300, 500], [400, 500]]), road(2, [[400, 500], [560, 500]])];
const build = (areas: any[], roads = street, y = TileY): any => createStreetRows(areas, roads, TileX, y, 1);

describe('Rows of houses along a street', () => {
	it('should turn uneven blocks into one row on one line, and keep what is behind it', () => {
		const {lots, areas, lotAreas} = build([building(1, 380, 510, 40, 25), building(2, 423, 513, 60, 10), building(3, 380, 545, 20, 10)]);

		expect(lots.length).toBeGreaterThanOrEqual(21);
		expect(lotAreas.length).toBe(lots.length);

		for (const {x, z, fz} of lots) {
			expect(z).toBeCloseTo(508.2);
			expect(fz).toBeCloseTo(-1);
			expect(lots.filter((other: any) => Math.abs(other.x - x) < HouseWidth - 0.01)).toHaveLength(1);
		}

		const xs = lots.map((lot: any) => lot.x).sort((a: number, b: number) => a - b);
		expect(xs[xs.length - 1] - xs[0]).toBeCloseTo((lots.length - 1) * HouseWidth);
		expect(areas.filter((a: any) => a.descriptor.type === 'building').map((a: any) => a.osmReference.id)).toEqual([1, 3]);
		expect(Math.min(...areas[0].rings[0].nodes.map((n: any) => n.y))).toBeCloseTo(520.2);
	});

	it('should leave alone side roads, empty land, tall and tagged buildings', () => {
		const side = road(3, [[450, 500], [450, 600]], 'residential', 6);
		const {lots} = build([building(1, 380, 510, 140, 12)], [...street, side]);

		expect(lots.length).toBeGreaterThan(20);
		expect(lots.every(({x}: any) => Math.abs(x - 450) > 3 + HouseWidth / 2 && x > 376 && x < 524)).toBe(true);

		const school = building(1, 380, 510, 60, 12, {buildingKind: 'school'});
		const tower = building(2, 450, 510, 60, 12, {buildingLevels: 14});
		expect(build([school, tower])).toEqual({areas: [school, tower], polylines: street, lots: [], lotAreas: []});
	});

	it('should line the outer sides of a divided road, and leave its median alone', () => {
		const oneway = (id: number, points: number[][]): any => {
			const line = road(id, points, 'secondary', 6);
			Object.assign(line.descriptor, {lanesForward: 2, lanesBackward: 0});
			return line;
		};
		const roads = [oneway(1, [[300, 500], [560, 500]]), oneway(2, [[560, 480], [300, 480]])];
		const {lots, polylines} = build([building(1, 380, 512, 120, 12), building(2, 380, 456, 120, 12)], roads);

		expect(lots.filter((lot: any) => lot.z > 500).length).toBeGreaterThan(20);
		expect(lots.filter((lot: any) => lot.z < 480).length).toBeGreaterThan(20);
		expect(lots.every((lot: any) => lot.z > 500 || lot.z < 480)).toBe(true);
		// 20 m apart: room for three lanes each and a median
		expect(polylines.map((p: any) => Math.round(p.descriptor.width * 10))).toEqual([96, 96]);
	});

	it('should work far from Luzhou, but only along busy roads of some size', () => {
		const block = building(1, 380, 510, 60, 12);
		// Buildings on one side only are not a street; on both sides they are, anywhere
		expect(build([building(1, 380, 510, 60, 12), building(2, 380, 478, 60, 12)], street, TileY + 500).lots.length).toBeGreaterThan(20);
		expect(build([block], [road(1, [[300, 500], [560, 500]], 'residential')]).lots).toHaveLength(0);
	});

	it('should style elsewhere in the district only streets built up on both sides', () => {
		const north = TileY - 3;
		const block = building(1, 380, 510, 140, 12);
		const facing = building(2, 380, 478, 140, 12, {buildingLevels: 14});

		expect(build([block], street, north).lots).toHaveLength(0);
		expect(build([building(1, 330, 510, 10, 12), building(2, 330, 478, 10, 12)], street, north).lots).toHaveLength(0);
		expect(build([block, facing], street, north).lots.length).toBeGreaterThan(20);
	});

	it('should give a road without a width as many lanes as fit between the buildings', () => {
		const drawn = road(1, [[340, 500], [560, 500]], 'secondary', 6);
		drawn.descriptor.lanesForward = drawn.descriptor.lanesBackward = 1;
		const {polylines, lots} = build([building(1, 380, 509, 150, 12), building(2, 380, 478, 150, 12)], [drawn]);

		expect(polylines[0].descriptor).toMatchObject({width: 12.8, lanesForward: 2, lanesBackward: 2});
		expect(drawn.descriptor.width).toBe(6);
		expect(new Set(lots.map(({z}: any) => z.toFixed(1)))).toEqual(new Set(['508.6', '491.4']));
	});

	it('should join pieces of a road whichever way they run', () => {
		const piece = (id: number, points: [number, number][]): any => ({id, points, halfWidth: 5, roadClass: 'primary'});

		expect(joinRoads([piece(1, [[10, 0], [0, 0]]), piece(2, [[10, 0], [20, 0]]), piece(3, [[20, 0], [20, 10]])]))
			.toHaveLength(2);
	});
});
