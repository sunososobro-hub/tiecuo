import fitRow, {Row} from "~/lib/tile-processing/tile3d/taiwan/rowParts";
import splitRowHouses, {RowParts} from "~/lib/tile-processing/tile3d/taiwan/rowHouses";

/** A rectangle of `width` along the road and `depth` away from it, its front towards -y */
const row = (width: number, depth: number): Row => ({
	points: [[100, 100], [100 + width, 100], [100 + width, 100 + depth], [100, 100 + depth]],
	along: [1, 0],
	front: [0, -1]
});

test('houses of parts stand side by side along the front, inside the outline', () => {
	const {houses, rear} = fitRow(row(15, 12), 1);

	expect(houses.map(h => h[0])).toEqual([103, 107.5, 112]);
	expect(houses.every(h => h[1] === 100)).toBe(true);
	expect(rear).toBeNull();
});

test('what is deeper than a townhouse stays behind it', () => {
	const {rear} = fitRow(row(15, 18), 1);

	expect(Math.min(...rear.map(p => p[1]))).toBeCloseTo(112);
	expect(Math.max(...rear.map(p => p[1]))).toBeCloseTo(118);
});

test('a row too shallow or too narrow for the parts is left as it is', () => {
	expect(fitRow(row(15, 9), 1)).toBeNull();
	expect(fitRow(row(3, 12), 1)).toBeNull();
});

const block = (width: number, depth: number, x: number = 300): any => ({
	type: 'area', osmReference: {type: 1, id: 7},
	descriptor: {
		type: 'building', buildingFoundation: true, buildingWindows: true, buildingRoofHeight: 0,
		buildingRoofType: 'flat', buildingRoofMaterial: 'default', buildingFacadeMaterial: 'plaster',
		buildingFacadeColor: 0xffffff
	},
	rings: [{type: 1, nodes: [[x, 300], [x + width, 300], [x + width, 300 + depth], [x, 300 + depth], [x, 300]]
		.map(([a, b]) => ({type: 'node', x: a, y: b}))}]
});
const road: any = {
	type: 'polyline', nodes: [{x: 0, y: 290}, {x: 600, y: 290}], descriptor: {type: 'path', pathType: 'roadway'}
};
const cut = (area: any): {areas: any[]; parts: RowParts} => {
	const parts: RowParts = {lots: [], extruded: new Map()};

	return {areas: splitRowHouses([area], [road], 1, undefined, parts), parts};
};

test('a cut block gets houses of parts facing the road, and nothing else is drawn of it', () => {
	const {areas, parts} = cut(block(27, 12));

	expect(parts.lots).toHaveLength(6);
	expect(parts.lots.every(lot => lot.fz === -1 && lot.z === 300)).toBe(true);
	expect(new Set(parts.lots.map(lot => lot.id)).size).toBe(6);
	expect([...parts.extruded.keys()]).toEqual(areas);
	expect([...parts.extruded.values()].flat()).toHaveLength(0);
});

test('a shallow block is drawn as before', () => {
	const {areas, parts} = cut(block(30, 9));

	expect(parts.lots).toHaveLength(0);
	expect([...parts.extruded.values()].flat()).toEqual(areas);
});

test('a block over the edge gets its houses from one tile only, and neither draws it as well', () => {
	// The same block as two neighbouring tiles see it: its middle is in the first
	const [own, other] = [590, 590 - 611.4962158203125].map(x => cut(block(27, 12, x)));

	expect(own.parts.lots).toHaveLength(6);
	expect(other.parts.lots).toHaveLength(0);
	expect([...other.parts.extruded.values()].flat()).toHaveLength(0);
});
