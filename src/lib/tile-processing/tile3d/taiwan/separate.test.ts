import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import separateBuildings from "~/lib/tile-processing/tile3d/taiwan/separate";

const box = (id: number, x0: number, y0: number, x1: number, y1: number, type = 'building'): VectorArea => <VectorArea><unknown>{
	type: 'area',
	osmReference: {id},
	descriptor: {type},
	rings: [{
		type: VectorAreaRingType.Outer,
		nodes: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(([x, y]) => ({x, y}))
	}]
};
const span = (area: VectorArea): number[] => [0, 1].flatMap(k => {
	const values = area.rings[0].nodes.map(n => k ? n.y : n.x);
	return [Math.min(...values), Math.max(...values)];
});

describe('separateBuildings (#339)', () => {
	it('cuts from the smaller house what lies under the larger one', () => {
		const [big, small] = separateBuildings([box(1, 0, 0, 10, 10), box(2, 9.5, 2, 16, 8)], 1);

		expect(span(big)).toEqual([0, 10, 0, 10]);
		expect(span(small)).toEqual([10, 16, 2, 8]);
	});

	it('drops a house drawn twice', () => {
		expect(separateBuildings([box(2, 0, 0, 8, 8), box(1, 0, 0, 8, 8)], 1).map(a => a.osmReference.id)).toEqual([1]);
	});

	it('drops a part of a building whose house was dropped under it (#363)', () => {
		// The smaller house loses 80 of its 100 square meters to the larger one and is dropped;
		// its upper part stands on the strip that is left, with nothing under it
		const areas = [box(1, 0, 0, 10, 10), box(2, 2, 0, 12, 10),
			box(3, 10.2, 2, 11.8, 8, 'buildingPart'), box(4, 1, 1, 4, 4, 'buildingPart')];

		expect(separateBuildings(areas, 1).map(a => a.osmReference.id)).toEqual([1, 4]);
	});

	it('leaves neighbours and parts of buildings as they are', () => {
		const areas = [box(1, 0, 0, 8, 8), box(2, 8, 0, 14, 8), box(3, 1, 1, 4, 4, 'buildingPart')];

		separateBuildings(areas, 1).forEach((a, i) => expect(a).toBe(areas[i]));
	});
});
