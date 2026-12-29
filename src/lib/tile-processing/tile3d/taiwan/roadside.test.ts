import getRoadside, {RoadsideRoad} from "~/lib/tile-processing/tile3d/taiwan/roadside";

type Point = [number, number];
const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
const main: RoadsideRoad = {points: [[10, 100], [500, 100]], halfWidth: 4, roadClass: 'secondary', id: 1};
// Sidewalks of 3 m on both sides
const walks = [box(0, 104, 600, 107), box(0, 93, 600, 96)];

test('lamps stand in a row beside the road and lean over it, everything else keeps clear of them', () => {
	const things = getRoadside([main], walks, [], [], 600);
	const lamps = things.filter(t => t.type === 'streetLamp');

	expect(lamps.length).toBeGreaterThan(12);
	lamps.forEach(({z, rotation}) => {
		expect(Math.abs(z - 100)).toBeCloseTo(4.55);
		// The arm points back at the middle of the road
		expect(Math.sign(Math.cos(rotation))).toBe(Math.sign(100 - z));
	});
	expect(things.some(t => t.type === 'transformerBox')).toBe(true);

	things.forEach((a, i) => things.slice(i + 1).forEach(b => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.85)));
});

test('nothing without paving, on another road, in a house or in a pole', () => {
	const side: RoadsideRoad = {points: [[200, 0], [200, 200]], halfWidth: 4, roadClass: 'residential', id: 2};

	expect(getRoadside([main], [], [], [], 600)).toEqual([]);
	getRoadside([main, side], walks, [box(300, 104, 400, 120)], [], 600).forEach(({x, z}) => {
		expect(Math.abs(x - 200) > 4).toBe(true);
		expect(x > 300 && x < 400 && z > 104).toBe(false);
	});

	const [first] = getRoadside([main], walks, [], [], 600);
	const pole = {x: first.x + 1, z: first.z};
	expect(getRoadside([main], walks, [], [pole], 600)).not.toContainEqual(first);
});

test('litter lies on the paving, turned any way, the same every time', () => {
	const litter = getRoadside([main], walks, [], [], 600).filter(t => t.type.startsWith('litter'));

	expect(litter.length).toBeGreaterThan(10);
	expect(litter.every(t => t.scale < 1)).toBe(true);
	expect(new Set(litter.map(t => t.rotation.toFixed(2))).size).toBeGreaterThan(5);
	expect(getRoadside([main], walks, [], [], 600).filter(t => t.type.startsWith('litter'))).toEqual(litter);
});

test('lanes get no lamps or cabinets', () => {
	const lane = {...main, roadClass: 'residential'};

	expect(new Set(getRoadside([lane], walks, [], [], 600).map(t => t.type))).toEqual(new Set(['trafficCone', 'litter_bricks', 'litter_glass', 'litter_paper', 'trash_bags']));
});
