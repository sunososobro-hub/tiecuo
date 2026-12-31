import TaiwanTownHandler from "~/lib/tile-processing/tile3d/taiwan/TaiwanTownHandler";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {MappedLot} from "~/lib/tile-processing/tile3d/taiwan/mappedHouses";

// Not a module jest can read; only roofs and rotated surfaces need it
jest.mock('~/lib/math/OMBB', () => ({}));

// What stands along the roads is tested in mapmoor (test/roads), here the houses of the game and that both come together

const nodes = (points: number[][]): any => points.map(([x, y]) => ({type: 'node', x, y}));
const road: any = {
	type: 'polyline', osmReference: {type: 1, id: 1}, nodes: nodes([[0, 300], [611, 300]]),
	descriptor: {type: 'path', pathType: 'roadway', roadClass: 'residential', width: 6}
};
/** Along the road, with three meters of pavement before them */
const row = Array.from({length: 20}, (_, i): MappedLot => ({id: 500 + i, x: 100 + i * HouseWidth, z: 306, fx: 0, fz: -1, strip: 3}));
const alone: MappedLot = {id: 7, x: 400, z: 200, fx: 1, fz: 0};

function build(lots: MappedLot[], getHeight: (x: number, z: number) => number = (): number => 0): Tile3DFeature[] {
	const handler = new TaiwanTownHandler({map: {nodes: [], polylines: [road], areas: []} as VectorFeatureCollection, x: 54822, y: 28050, scale: 1, lots});
	const request = handler.getRequestedHeightPositions();

	request?.callback(Float64Array.from({length: request.positions.length / 2}, (_, i) => getHeight(request.positions[i * 2], request.positions[i * 2 + 1])));

	return handler.getFeatures();
}

const pick = (features: Tile3DFeature[], name: string): Tile3DInstance[] =>
	(<Tile3DInstance[]>features).filter(({type, instanceType}) => type === 'instance' && instanceType.startsWith(name));

describe('Taiwan town', () => {
	it('should put a house on every lot, as high as the highest corner of the ground below it', () => {
		const houses = pick(build([...row, alone], x => x), 'house');

		expect(houses).toHaveLength(21);
		expect(houses[0].y).toBeCloseTo(row[0].x + HouseWidth / 2);
		// This one looks to the north: its front is highest
		expect(houses[20].y).toBeCloseTo(alone.x);
	});

	it('should give most houses of a row a shop, no two neighbors the same, and none to a house by itself', () => {
		const signs = pick(build([...row, alone]), 'shopSign');

		expect(signs.length).toBeGreaterThan(12);
		expect(signs.some(({x, z}) => x === alone.x && z === alone.z)).toBe(false);
		signs.slice(1).forEach(({instanceType}, i) => expect(instanceType).not.toBe(signs[i].instanceType));
	});

	it('should put concrete under every house and mark it as built-up land', () => {
		const features = build([alone]);
		const {positionBuffer} = <Tile3DTerrainMaskGeometry>features.find(({type}) => type === 'mask');

		expect(features.filter(({type}) => type === 'projected')).toHaveLength(1);
		expect(positionBuffer).toHaveLength(12);
		expect(Math.min(...positionBuffer)).toBeLessThan(alone.z - HouseWidth / 2 + 0.01);
	});

	it('should park scooters before the shops, on the ground there', () => {
		const scooters = pick(build([...row, alone], (_, z) => z), 'scooter');

		expect(scooters.length).toBeGreaterThan(5);

		for (const {x, y, z} of scooters) {
			expect(y).toBeCloseTo(z);
			expect(x).toBeGreaterThan(100 - HouseWidth);
			expect(z).toBeGreaterThan(303);
			expect(z).toBeLessThan(306);
		}
	});

	it('should make nothing where there is no town', () => {
		expect(build([])).toHaveLength(0);
	});
});
