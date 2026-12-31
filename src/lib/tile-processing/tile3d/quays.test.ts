import layQuays, {getQuayEdges} from "~/lib/tile-processing/tile3d/quays";
import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import VectorTileAreaQualifierFactory from "~/lib/tile-processing/vector/qualifiers/factories/vector-tile/VectorTileAreaQualifierFactory";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

type Box = [number, number, number, number];

const node = (x: number, y: number): VectorArea['rings'][0]['nodes'][0] =>
	({type: 'node', osmReference: null, descriptor: null, x, y, rotation: 0});
const box = (descriptor: VectorAreaDescriptor, [x0, z0, x1, z1]: Box): VectorArea => ({
	type: 'area', osmReference: null, descriptor,
	rings: [{type: VectorAreaRingType.Outer, nodes: [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, z]) => node(x, z))}]
});
const street = (roadClass: string, x: number): VectorPolyline => ({
	type: 'polyline', osmReference: null, descriptor: {type: 'path', pathType: 'roadway', roadClass, width: 6},
	nodes: [node(x, -100), node(x, 700)]
} as VectorPolyline);
const isQuay = (areas: VectorArea[], x: number, z: number): boolean => areas.some(({descriptor, rings}) =>
	descriptor.type === 'quay' && rings.reduce((inside, {nodes}) => inside !== isInsidePolygon(x, z, nodes.map(n => [n.x, n.y])), false));

const place: Box = [200, 200, 300, 300];
const water = box({type: 'water'}, place);
const basin = box({type: 'harbour', harbourKind: 'basin'}, place);

describe('Quays', () => {
	it('should leave a tile without the layer of harbours as it is', () => {
		const areas = [water, box({type: 'grass'}, [0, 0, 50, 50])];

		expect(layQuays({areas, polylines: []}, 1)).toBe(areas);
	});

	it('should lay concrete around the basin, not on its water, and drop what the map had', () => {
		const areas = layQuays({areas: [water, basin], polylines: []}, 1);

		expect(areas.some(({descriptor}) => descriptor.type === 'harbour')).toBe(false);
		expect([[308, 250], [192, 250], [250, 308]].map(([x, z]) => isQuay(areas, x, z))).toEqual([true, true, true]);
		expect([[250, 250], [315, 250]].map(([x, z]) => isQuay(areas, x, z))).toEqual([false, false]);
	});

	it('should end at a street but go on across a service road', () => {
		const at = (roadClass: string): boolean =>
			isQuay(layQuays({areas: [water, basin], polylines: [street(roadClass, 304)]}, 1), 308.5, 250);

		expect([at('tertiary'), at('service')]).toEqual([false, true]);
	});

	it('should end at a walk, and keep the concrete between it and the water', () => {
		const walk = {
			type: 'polyline', osmReference: null, descriptor: {type: 'path', pathType: 'footway'},
			nodes: [node(305, -100), node(305, 700)]
		} as VectorPolyline;
		const areas = layQuays({areas: [water, basin], polylines: [walk]}, 1);

		expect([302, 308].map(x => isQuay(areas, x, 250))).toEqual([true, false]);
	});

	it('should keep woods and the sea, and pave a breakwater all over', () => {
		const areas = layQuays({areas: [
			water, basin, box({type: 'forest'}, [300, 200, 400, 300]),
			box({type: 'harbour', harbourKind: 'land'}, [400, 400, 500, 450]), box({type: 'water'}, [470, 380, 600, 600])
		], polylines: []}, 1);

		expect([[305, 250], [430, 425], [490, 425]].map(([x, z]) => isQuay(areas, x, z))).toEqual([false, true, false]);
	});

	it('should stay on the tile, and measure in meters', () => {
		const areas = layQuays({areas: [box({type: 'harbour', harbourKind: 'basin'}, [-50, 200, -5, 300])], polylines: []}, 2);
		const xs = areas.flatMap(({rings}) => rings.flatMap(({nodes}) => nodes.map(({x}) => x)));

		expect(Math.min(...xs)).toBeCloseTo(0);
		// 10 m of two units each, from 5 units outside
		expect(Math.max(...xs)).toBeCloseTo(15, 0);
		expect(getQuayEdges(areas, 2).flat().length).toBeGreaterThan(10);
	});

	const typeAt = (descriptor: Partial<VectorAreaDescriptor>, x: number = 450): string[] => layQuays({areas: [
		box({type: 'harbour', harbourKind: 'land', ...descriptor}, [400, 400, 500, 450])
	], polylines: []}, 1).filter(({rings}) => isInsidePolygon(x, 425, rings[0].nodes.map(n => [n.x, n.y])))
		.map(area => area.descriptor.type);

	it('should tell a breakwater from a port and a quay', () => {
		expect(['breakwater', 'port', 'quay'].map(harbourType => typeAt(<VectorAreaDescriptor>{harbourType})))
			.toEqual([['rock'], ['quay'], ['quay']]);
	});

	it('should follow the surface tag first', () => {
		expect(typeAt({harbourType: 'breakwater', surface: 'concrete'})).toEqual(['quay']);
		expect(typeAt({harbourType: 'port', surface: 'sand'})).toEqual(['sand']);
		expect(typeAt({harbourType: 'quay', surface: 'ground'})).toEqual([]);
		// a tag we do not know leaves it to what it is
		expect(typeAt({harbourType: 'breakwater', surface: 'wood'})).toEqual(['rock']);
	});

	it('should not lay the concrete of a basin over a breakwater, which keeps its edge', () => {
		const breakwater = box({type: 'harbour', harbourKind: 'land', harbourType: 'breakwater'}, [300, 200, 340, 300]);
		const areas = layQuays({areas: [water, basin, breakwater], polylines: []}, 1);

		expect(isQuay(areas, 305, 250)).toBe(false);
		expect(isQuay(areas, 195, 250)).toBe(true);
		expect(getQuayEdges(areas.filter(({descriptor}) => descriptor.type === 'rock'), 1).flat().length).toBeGreaterThan(10);
	});

	it('should know which land our tiles mean', () => {
		expect(new VectorTileAreaQualifierFactory().fromTags({type: 'harbourLand', harbourType: 'breakwater', surface: 'concrete'})[0])
			.toMatchObject({data: {harbourKind: 'land', harbourType: 'breakwater', surface: 'concrete'}});
	});

	it('should know the areas of our tiles', () => {
		const read = (type: string): unknown => new VectorTileAreaQualifierFactory().fromTags({type})[0];

		expect(read('harbourBasin')).toMatchObject({data: {type: 'harbour', harbourKind: 'basin'}});
		expect(read('harbourLand')).toMatchObject({data: {type: 'harbour', harbourKind: 'land'}});
	});
});
