import splitRowHouses from "~/lib/tile-processing/tile3d/taiwan/rowHouses";
import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

const node = (x: number, y: number): any => ({type: 'node', osmReference: null, descriptor: null, x, y, rotation: 0});
const road = {
	type: 'polyline', osmReference: null, descriptor: {type: 'path', pathType: 'roadway'},
	nodes: [node(-100, -5), node(100, -5)]
} as unknown as VectorPolyline;
const block = (width: number, depth: number, extra: Partial<VectorAreaDescriptor> = {}): VectorArea => ({
	type: 'area',
	osmReference: {type: 1, id: 4000000123},
	descriptor: {
		type: 'building', buildingLevels: 1, buildingHeight: 4, buildingMinHeight: 0, buildingRoofHeight: 0,
		buildingRoofType: 'flat', buildingRoofMaterial: 'default', buildingFacadeMaterial: 'plaster',
		buildingFacadeColor: 0xffffff, buildingWindows: true, buildingFoundation: true, ...extra
	},
	rings: [{
		type: VectorAreaRingType.Outer,
		nodes: [node(0, 0), node(width, 0), node(width, depth), node(0, depth), node(0, 0)]
	}]
});

describe('Row houses', () => {
	it('should cut a big block into houses inside its outline, the same every time', () => {
		const houses = splitRowHouses([block(45, 12)], [road], 1);

		expect(houses).toHaveLength(10);
		expect(new Set(houses.map(h => h.osmReference.id)).size).toBe(10);

		for (const house of houses) {
			expect(house.osmReference.id).toBeLessThan(2 ** 32);

			for (const n of house.rings[0].nodes) {
				expect(n.x).toBeGreaterThan(-1e-6);
				expect(n.x).toBeLessThan(45 + 1e-6);
				expect(n.y).toBeGreaterThan(-1e-6);
				expect(n.y).toBeLessThan(12 + 1e-6);
			}
		}

		expect(splitRowHouses([block(45, 12)], [road], 1)).toEqual(houses);
	});

	it('should leave alone small, deep, huge, tagged and roadless buildings', () => {
		const whole = [
			block(15, 12), block(30, 30), block(120, 15),
			block(45, 12, {buildingKind: 'school'}), block(45, 12, {buildingFoundation: false}), block(45, 12, {label: 'x'})
		];

		for (const area of whole) {
			expect(splitRowHouses([area], [road], 1)).toEqual([area]);
		}

		expect(splitRowHouses([block(45, 12)], [], 1)).toHaveLength(1);
	});

	it('should cut a deep block into two rows when both of them face a road', () => {
		const behind = {...road, nodes: [node(-100, 33), node(100, 33)]} as VectorPolyline;
		const houses = splitRowHouses([block(36, 28)], [road, behind], 1);

		expect(houses).toHaveLength(16);
		expect(new Set(houses.map(h => h.osmReference.id)).size).toBe(16);
		expect(houses.filter(h => h.rings[0].nodes.every(n => n.y <= 14 + 1e-6))).toHaveLength(8);
		expect(splitRowHouses([block(36, 28)], [road], 1)).toHaveLength(1);
	});

	describe('L-shaped blocks', () => {
		const shape = (points: [number, number][]): VectorArea => ({
			...block(1, 1), rings: [{type: VectorAreaRingType.Outer, nodes: [...points, points[0]].map(p => node(...p))}]
		});
		const area = (a: VectorArea): number => Math.abs(a.rings[0].nodes.reduce((sum, n, i, all) => {
			const next = all[(i + 1) % all.length];
			return sum + n.x * next.y - next.x * n.y;
		}, 0)) / 2;
		const corner: [number, number][] = [[0, 0], [45, 0], [45, 12], [12, 12], [12, 40], [0, 40]];
		const side = {...road, nodes: [node(-5, -100), node(-5, 100)]} as VectorPolyline;

		it('should cut both wings along their own roads and leave nothing out', () => {
			for (const points of [corner, [...corner].reverse()]) {
				const whole = shape(points);
				const houses = splitRowHouses([whole], [road, side], 1);
				const sizes = houses.map(h => [0, 1].map(k => {
					const values = h.rings[0].nodes.map(n => k ? n.y : n.x);
					return Math.max(...values) - Math.min(...values);
				}));

				expect(houses.length).toBeGreaterThan(12);
				expect(new Set(houses.map(h => h.osmReference.id)).size).toBe(houses.length);
				expect(houses.reduce((sum, h) => sum + area(h), 0)).toBeCloseTo(area(whole));
				// Narrow along the road, 12 m deep away from it, in both directions
				expect(sizes.every(([w, h]) => Math.min(w, h) < 6 && Math.abs(Math.max(w, h) - 12) < 1e-6)).toBe(true);
				expect(sizes.some(([w, h]) => w > h) && sizes.some(([w, h]) => w < h)).toBe(true);
			}
		});

		it('should stay whole when a wing has no road of its own', () => {
			expect(splitRowHouses([shape(corner)], [road], 1)).toHaveLength(1);
			// The short wing behind the row could only reach the road through it
			const behind = shape([[0, 0], [45, 0], [45, 12], [15, 12], [15, 27], [0, 27]]);
			expect(splitRowHouses([behind], [road], 1)).toHaveLength(1);
		});

		it('should leave courtyard houses whole', () => {
			const yard = shape([[0, 0], [45, 0], [45, 30], [36, 30], [36, 9], [9, 9], [9, 30], [0, 30]]);
			const right = {...road, nodes: [node(50, -100), node(50, 100)]} as VectorPolyline;
			expect(splitRowHouses([yard], [road, side, right], 1)).toHaveLength(1);
		});
	});

	it('should leave a block whole next to a school or a sports field, unless a public road runs between', () => {
		const at = (area: VectorArea, y: number): VectorArea => ({
			...area, rings: [{...area.rings[0], nodes: area.rings[0].nodes.map(n => node(n.x, n.y + y))}]
		});
		const lane = (roadClass: string): VectorPolyline => ({
			...road, descriptor: {type: 'path', pathType: 'roadway', roadClass}, nodes: [node(-100, 20), node(100, 20)]
		});
		const row = block(45, 12);
		const school = at(block(60, 12, {buildingKind: 'school'}), 30);
		const field = at({...block(60, 40), descriptor: {type: 'pitch', pitchType: 'generic'}}, 30);
		const court = at({...block(28, 15), descriptor: {type: 'pitch', pitchType: 'basketball'}}, 30);

		for (const neighbour of [school, field]) {
			expect(splitRowHouses([row, neighbour], [road], 1)).toEqual([row, neighbour]);
			expect(splitRowHouses([row, neighbour], [road, lane('service')], 1)).toHaveLength(2);
			expect(splitRowHouses([row, neighbour], [road, lane('residential')], 1)).toHaveLength(11);
			expect(splitRowHouses([row, at(neighbour, 100)], [road], 1)).toHaveLength(11);
		}

		expect(splitRowHouses([row, court], [road], 1)).toHaveLength(11);
	});

	it('should give every house cut from one outline the same facade seed (#339)', () => {
		const houses = splitRowHouses([block(45, 12)], [road], 1);

		expect(houses.length).toBeGreaterThan(1);
		expect(new Set(houses.map(h => h.descriptor.buildingFacadeSeed))).toEqual(new Set([4000000123]));
	});
});
