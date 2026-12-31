import layShoreGravel from "~/lib/tile-processing/tile3d/shoreGravel";
import {ShoreOnTile} from "~/lib/tile-processing/tile3d/coastSource";
import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

// Meters are units here: scale 1. The water is south of x = 100, the road runs along x = 160
type Point = [number, number];

const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const nodes = (points: Point[]): any[] => points.map(([x, z]) => ({type: 'node', x, y: z}));
const shore: ShoreOnTile = {water: [[{points: box(-50, -50, 100, 700), isHole: false}]], basins: [], ports: []};
const road = (x: number, pathType: string = 'roadway'): VectorPolyline =>
	<any>{type: 'polyline', descriptor: {type: 'path', pathType, width: 6}, nodes: nodes([[x, -50], [x, 700]])};
const area = (type: string, points: Point[]): VectorArea => <any>{
	type: 'area', descriptor: {type}, rings: [{type: VectorAreaRingType.Outer, nodes: nodes([...points, points[0]])}]
};
const sea = {getSea: (): number => 1, getHeight: (): number => 1};

/** Is a place inside what was laid */
const has = (laid: VectorArea[], x: number, z: number): boolean => laid.some(({rings}) => rings.reduce((inside, ring) => {
	const hit = ring.nodes.slice(1).filter((b, i) => {
		const a = ring.nodes[i];

		return (a.y > z) !== (b.y > z) && x < a.x + (b.x - a.x) * (z - a.y) / (b.y - a.y);
	}).length % 2 === 1;

	return hit ? !inside : inside;
}, false));

describe('shingle between a road and the sea (#780)', () => {
	it('lies near the water, and farther inland the ground stays', () => {
		const laid = layShoreGravel({areas: [], polylines: [road(140)]}, [shore], sea, 1);

		expect(laid.every(({descriptor}) => descriptor.type === 'rock' && descriptor.surface === 'shingle')).toBe(true);
		expect(has(laid, 110, 300)).toBe(true);
		expect(has(laid, 130, 300)).toBe(false);
		expect(has(laid, 90, 300)).toBe(false);
	});

	it('leaves what the map draws, and ports whose ground stays as it is', () => {
		const port: ShoreOnTile = {...shore, ports: [[{points: box(100, 400, 140, 500), isHole: false}]]};
		const laid = layShoreGravel({areas: [area('grass', box(100, 100, 140, 200))], polylines: [road(140)]}, [port], sea, 1);

		expect(has(laid, 110, 150)).toBe(false);
		expect(has(laid, 110, 450)).toBe(false);
		expect(has(laid, 110, 300)).toBe(true);
	});

	it('does not cross a road', () => {
		const laid = layShoreGravel({areas: [], polylines: [road(108)]}, [shore], sea, 1);

		expect(has(laid, 102, 300)).toBe(true);
		expect(has(laid, 115, 300)).toBe(false);
	});

	it('needs a road near, the sea, and low land', () => {
		expect(layShoreGravel({areas: [], polylines: []}, [shore], sea, 1)).toEqual([]);
		expect(layShoreGravel({areas: [], polylines: [road(130, 'footway')]}, [shore], sea, 1)).toEqual([]);
		expect(layShoreGravel({areas: [], polylines: [road(250)]}, [shore], sea, 1)).toEqual([]);
		expect(layShoreGravel({areas: [], polylines: [road(140)]}, [shore], {...sea, getSea: (): number => 0}, 1)).toEqual([]);
		expect(layShoreGravel({areas: [], polylines: [road(140)]}, [shore], {...sea, getHeight: (): number => 20}, 1)).toEqual([]);
	});

	it('takes the water of the tiles around', () => {
		const empty: ShoreOnTile = {water: [], basins: [], ports: []};
		const laid = layShoreGravel({areas: [], polylines: [road(140)]}, [empty, shore], sea, 1);

		expect(has(laid, 110, 300)).toBe(true);
	});
});
