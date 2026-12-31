import TaiwanTownHandler from "~/lib/tile-processing/tile3d/taiwan/TaiwanTownHandler";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// Not a module jest can read; only roofs and rotated surfaces need it
jest.mock('~/lib/math/OMBB', () => ({}));

const Size = 611;
const nodes = (points: number[][]): any => points.map(([x, y]) => ({type: 'node', x, y}));
const road = (id: number, points: number[][], roadClass = 'residential'): any => ({
	type: 'polyline', osmReference: {type: 1, id}, nodes: nodes(points),
	descriptor: {type: 'path', pathType: 'roadway', roadClass, width: 6}
});
const grid = Array.from({length: 8}, (_, i) => 40 + i * 75).flatMap((v, i) => [
	road(i * 2 + 1, [[v, 0], [v, Size]]), road(i * 2 + 2, [[0, v], [Size, v]])
]);
const field = [[200, 200], [330, 200], [330, 330], [200, 330], [200, 200]];

const building = (x: number, z: number, size = 6): any => ({
	type: 'area', osmReference: null, descriptor: {type: 'building'},
	rings: [{type: 0, nodes: nodes([[x, z], [x + size, z], [x + size, z + size], [x, z + size], [x, z]])}]
});
/** One small building in the middle of every block: the whole town counts as built-up */
const town = Array.from({length: 64}, (_, i) => building(74 + (i % 8) * 75, 74 + Math.floor(i / 8) * 75));

const flat = (): number => 0;

function build(polylines: any[], areas: any[] = [], getHeight: (x: number) => number = flat): Tile3DInstance[] {
	return <Tile3DInstance[]>buildAll(polylines, areas, getHeight).filter(feature => feature.type === 'instance');
}

function buildAll(polylines: any[], areas: any[] = [], getHeight: (x: number) => number = flat, makeUpHouses = true, [tileX, tileY] = [54822, 28050]): Tile3DFeature[] {
	const handler = new TaiwanTownHandler({nodes: [], polylines, areas} as VectorFeatureCollection, tileX, tileY, makeUpHouses);
	handler.setMercatorScale(1);
	const request = handler.getRequestedHeightPositions();
	request?.callback(Float64Array.from({length: request.positions.length / 2}, (_, i) => getHeight(request.positions[i * 2])));

	return handler.getFeatures();
}

/** Points spread over the lot, a little inside of its edges */
function getLot({x, z, rotation}: Tile3DInstance): number[][] {
	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];

	return [-0.45, 0, 0.45].flatMap(u => [0.03, 0.25, 0.5, 0.75, 0.97].map(v => [
		x + fz * u * HouseWidth - fx * v * HouseDepth, z - fx * u * HouseWidth - fz * v * HouseDepth
	]));
}

function isInLot([px, pz]: number[], {x, z, rotation}: Tile3DInstance): boolean {
	// Asked for every point of every house against every other: nearly all are far off
	if (Math.abs(px - x) > HouseWidth + HouseDepth || Math.abs(pz - z) > HouseWidth + HouseDepth) {
		return false;
	}

	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
	const [lx, lz] = [(px - x) * fz - (pz - z) * fx, (px - x) * fx + (pz - z) * fz];

	return Math.abs(lx) < HouseWidth / 2 - 0.1 && lz < -0.1 && lz > 0.1 - HouseDepth;
}

describe('Taiwan town', () => {
	it('should fill a town with houses that do not overlap each other, roads or the edge of the tile', () => {
		const houses = build(grid, town);
		expect(houses.length).toBeGreaterThan(500);

		for (const house of houses) {
			for (const point of getLot(house)) {
				expect(Math.min(...point)).toBeGreaterThanOrEqual(0);
				expect(Math.max(...point)).toBeLessThanOrEqual(Size + 0.5);
				expect(point.some(v => Math.abs((v - 40 + 37.5) % 75 - 37.5) < 3)).toBe(false);
				expect(houses.some(other => other !== house && isInLot(point, other))).toBe(false);
			}
		}
	});

	it('should add nothing but instances and paint unless made-up houses are asked for', () => {
		const features = buildAll(grid, town, flat, false);

		// drain covers and manholes are projected onto the road, the paving beside it tints the ground
		expect(features.filter(feature => !['instance', 'projected', 'mask'].includes(feature.type)).map(feature => feature.type))
			.toEqual([]);
		expect((<Tile3DInstance[]>features.filter(feature => feature.type === 'instance'))
			.every(instance => ['utilityPole', 'flowerPot', 'wire', 'tree', 'shrubbery', 'trafficCone', 'litter_bricks', 'litter_glass', 'litter_paper', 'trash_bags'].includes(instance.instanceType) ||
				instance.instanceType.startsWith('scooter'))).toBe(true);
	});

	it('should put utility poles beside town roads, off every road and clear of walls', () => {
		// A wall right beside one road: its arcade must stay clear
		const shop = building(115 + 3.5, 130, 6);
		const poles = (<Tile3DInstance[]>buildAll(grid, [...town, shop], x => x, false))
			.filter(f => f.instanceType === 'utilityPole');
		const lines = Array.from({length: 8}, (_, i) => 40 + i * 75);

		expect(poles.length).toBeGreaterThan(50);

		for (const {x, y, z} of poles) {
			expect(y).toBe(x);
			expect(Math.min(x, z)).toBeGreaterThanOrEqual(0);
			expect(Math.max(x, z)).toBeLessThan(Size);
			expect(Math.min(...lines.map(v => Math.abs(x - v)), ...lines.map(v => Math.abs(z - v)))).toBeGreaterThan(3.2);
			expect(Math.hypot(Math.max(118.5 - x, 0, x - 124.5), Math.max(130 - z, 0, z - 136))).toBeGreaterThanOrEqual(1.2);
		}

		expect(buildAll(grid, [], flat, false)).toHaveLength(0);
	});

	it('should string wires between neighboring poles', () => {
		const all = <Tile3DInstance[]>buildAll(grid, town, flat, false, [54821, 28082]).filter(f => f.type === 'instance');
		const poles = all.filter(f => f.instanceType === 'utilityPole');
		const wires = all.filter(f => f.instanceType === 'wire');

		expect(wires.length).toBeGreaterThan(8);
		expect(wires.length % 4).toBe(0);

		for (const {x, y, z, scaleX} of wires) {
			// Up at the crossarm, and no longer than a span and a half
			expect(y).toBeCloseTo(9.01, 1);
			expect(scaleX * 50).toBeLessThan(47);
			expect(poles.some(pole => Math.hypot(pole.x - x, pole.z - z) < 24)).toBe(true);
		}

		expect(build(grid, town).some(f => f.instanceType === 'wire')).toBe(false);
	});

	it('should leave no wire behind when its pole is left out for being at the road', () => {
		// Paving wider than the road as drawn, over part of the town: the poles there are left out
		const shape: any = {getDepth: (x: number): number => x < 300 ? 1 : -10};
		const handler = new TaiwanTownHandler(
			{nodes: [], polylines: grid, areas: town} as VectorFeatureCollection, 54821, 28082, false, [], shape
		);
		handler.setMercatorScale(1);
		const request = handler.getRequestedHeightPositions();
		// Ground well above sea level
		request.callback(new Float64Array(request.positions.length / 2).fill(10));
		const wires = (<Tile3DInstance[]>handler.getFeatures()).filter(f => f.instanceType === 'wire');

		expect(wires.length).toBeGreaterThan(0);

		for (const {y} of wires) {
			expect(y).toBeCloseTo(19.01, 1);
		}
	});

	it('should park scooters by houses, off roads, out of walls and in mixed colors', () => {
		const shops = Array.from({length: 64}, (_, i) => building(40 + (i % 8) * 75 + 4.5, 40 + Math.floor(i / 8) * 75 + 6, 60));
		const all = <Tile3DInstance[]>buildAll(grid, shops, x => x, false, [54821, 28082]).filter(f => f.type === 'instance');
		const scooters = all.filter(f => f.instanceType.startsWith('scooter'));
		const lines = Array.from({length: 8}, (_, i) => 40 + i * 75);

		expect(scooters.length).toBeGreaterThan(10);

		for (const scooter of scooters) {
			const {x, y, z, rotation, instanceType} = scooter;
			expect(y).toBe(x);

			// Square to the road
			expect(Math.abs(Math.sin(rotation * 2))).toBeLessThan(0.11);

			for (const t of [-0.86, 0, 0.86]) {
				const [px, pz] = [x + Math.sin(rotation) * t, z + Math.cos(rotation) * t];
				expect(Math.min(...lines.map(v => Math.abs(px - v)), ...lines.map(v => Math.abs(pz - v)))).toBeGreaterThan(3.2);

				for (const {rings} of shops) {
					const [a, , c] = rings[0].nodes;
					expect(Math.hypot(Math.max(a.x - px, 0, px - c.x), Math.max(a.y - pz, 0, pz - c.y))).toBeGreaterThan(0.4);
				}
			}

			expect(scooters.some(other => other !== scooter && other.instanceType === instanceType &&
				Math.hypot(other.x - x, other.z - z) < 5.9)).toBe(false);
		}
	});

	it('should be the same every time', () => {
		expect(build(grid, town)).toEqual(build(grid, town));
	});

	it('should keep out of everything that is drawn on the map', () => {
		const area: any = {type: 'area', osmReference: null, descriptor: {type: 'farmland'}, rings: [{type: 0, nodes: nodes(field)}]};

		for (const house of build(grid, [...town, area])) {
			expect(getLot(house).some(([x, z]) => x > 200 && x < 330 && z > 200 && z < 330)).toBe(false);
		}
	});

	it('should not make up houses or built-up land where the map shows no building nearby', () => {
		expect(buildAll(grid)).toHaveLength(0);

		const houses = build(grid, [building(300, 300)]);
		expect(houses.length).toBeGreaterThan(0);

		for (const {x, z} of houses) {
			expect(Math.hypot(Math.max(300 - x, 0, x - 306), Math.max(300 - z, 0, z - 306))).toBeLessThanOrEqual(40);
		}
	});

	it('should leave the countryside, motorways and steep slopes empty', () => {
		expect(build([road(1, [[0, 300], [Size, 300]])], town)).toHaveLength(0);
		expect(build(grid.map((r, i) => road(i, r.nodes.map((n: any) => [n.x, n.y]), 'motorway')), town)).toHaveLength(0);
		expect(build(grid, town, x => x)).toHaveLength(0);
	});

	it('should put concrete under every house and mark built-up land inside the tile, only in towns', () => {
		const features = buildAll(grid, town);
		const count = (type: string): number => features.filter(feature => feature.type === type).length;
		const mask = <Tile3DTerrainMaskGeometry>features.find(feature => feature.type === 'mask');

		// a slab per house, and the drain covers on the roads
		expect(count('projected')).toBeGreaterThan(count('instance'));
		expect(Math.min(...mask.positionBuffer)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...mask.positionBuffer)).toBeLessThanOrEqual(Size + 0.5);
		expect(buildAll([road(1, [[0, 300], [Size, 300]])], [])).toHaveLength(0);
	});
});
