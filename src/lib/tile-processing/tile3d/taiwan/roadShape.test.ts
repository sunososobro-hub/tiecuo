import getRoadNetwork, {getArmPath, NetworkRoad, Point} from "~/lib/tile-processing/tile3d/taiwan/roadNetwork";
import getRoadShape, {RoadShape} from "~/lib/tile-processing/tile3d/taiwan/roadShape";
import {getArrow, getLaneExits, Paint} from "~/lib/tile-processing/tile3d/taiwan/junctionPaint";
import {getKerbMesh, getWantedLines, KerbHeight, KerbWidth} from "~/lib/tile-processing/tile3d/taiwan/kerbs";
import {close, getArea, getPieces, getStrip, subtract, unite} from "~/lib/tile-processing/tile3d/taiwan/polygons";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

// Points are [north, east]
const road = (points: Point[], roadClass: string = 'secondary', forward: number = 2, backward: number = 2): NetworkRoad =>
	({points, halfWidth: (forward + backward) * 1.5, roadClass, lanesForward: forward, lanesBackward: backward});
const shape = (roads: NetworkRoad[], options: {signals?: Point[]; walls?: Point[][]} = {}): RoadShape =>
	getRoadShape({roads, walls: [], signals: [], middles: [], size: 600, ...options});
const isBare = ({bare}: RoadShape, x: number, z: number): boolean =>
	bare.some(({outer, holes}) => isInsidePolygon(x, z, outer) && !holes.some(hole => isInsidePolygon(x, z, hole)));
const getLength = ({points: [a, b]}: Paint): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const getBars = ({paint}: RoadShape): Paint[] => paint.filter(({points, width}) => width === 0.4 && points.length === 2 && Math.abs(getLength({points, width}) - 3) < 1e-3);

const main = road([[100, 300], [300, 300], [500, 300]]);
const cross = [main, road([[300, 100], [300, 300], [300, 500]])];
const mouth = [main, road([[300, 300], [300, 500]], 'residential', 1, 1)];

describe('the paved surface', () => {
	it('has round corners where roads meet, and none beside a road', () => {
		const {getDepth} = shape(cross);

		// The corner of the two edges is at 306, 306
		expect(getDepth(306.8, 306.8)).toBeGreaterThan(0);
		expect(getDepth(309, 309)).toBeLessThan(0);
		expect(getDepth(400, 306.5)).toBeCloseTo(-0.5, 1);
		expect(getDepth(400, 300)).toBe(3);
	});

	it('keeps the ground between two roads side by side', () => {
		const {getDepth} = shape([main, road([[100, 316], [500, 316]], 'service', 1, 1)]);

		expect(getDepth(200, 309.5)).toBeLessThan(0);
	});

	it('goes round a wall in the corner', () => {
		const wall: Point[] = [[306.3, 306.3], [330, 306.3], [330, 330], [306.3, 330], [306.3, 306.3]];

		expect(shape(cross, {walls: [wall]}).getDepth(306.8, 306.8)).toBeLessThan(0);
	});

	it('gets narrower bit by bit', () => {
		const {getDepth} = shape([road([[100, 300], [300, 300]], 'primary', 4, 0), road([[300, 300], [500, 300]], 'primary', 2, 0)]);

		expect(getDepth(302, 304.5)).toBeGreaterThan(0);
		expect(getDepth(330, 304.5)).toBeLessThan(0);
	});
});

describe('lines at a junction', () => {
	it('stop where two big roads cross, and go on past the mouth of a side street', () => {
		expect(isBare(shape(cross), 303, 300)).toBe(true);
		expect(isBare(shape(cross), 304, 302)).toBe(true);
		expect(isBare(shape(cross), 360, 300)).toBe(false);
		expect(isBare(shape(mouth), 300, 300)).toBe(false);
		expect(isBare(shape(mouth), 300, 305.8)).toBe(true);
	});

	it('are bars on every side of a crossing of big roads, but only across the side street at its mouth', () => {
		const sides = (bars: Paint[]): number => new Set(bars.map(({points: [[x, z]]}) =>
			Math.abs(x - 300) > Math.abs(z - 300) ? Math.sign(x - 300) : Math.sign(z - 300) * 2)).size;

		expect(sides(getBars(shape(cross)))).toBe(4);
		expect(getBars(shape(mouth)).length).toBeGreaterThan(3);
		expect(getBars(shape(mouth)).every(({points}) => points.every(([, z]) => z > 306))).toBe(true);
		expect(getBars(shape(cross.map(({points}) => road(points, 'residential', 1, 1))))).toHaveLength(0);
	});

	it('lie on the road, and stop lines on the right of who drives towards the junction', () => {
		const {paint, getDepth} = shape(cross, {signals: [[300, 300]]});
		// The approach from the south drives north, so it stops in the eastern half (greater z)
		const south = paint.filter(({points, width}) => width === 0.4 && points.length === 2 && getLength({points, width}) > 3.5 && points[0][0] < 290);

		expect(paint.every(({points}) => points.every(([x, z]) => getDepth(x, z) > 0))).toBe(true);
		expect(south).toHaveLength(1);
		expect(south[0].points.every(([, z]) => z > 300 && z < 306)).toBe(true);
	});

	it('have a box for scooters and arrows only where there are signals and lanes to choose from', () => {
		const getArrows = ({paint}: RoadShape): Paint[] => paint.filter(({width}) => width === null);
		const getScooters = ({paint}: RoadShape): Paint[] => paint.filter(({points}) => points.length === 11);

		expect(getScooters(shape(cross))).toHaveLength(0);
		// Two wheels in each of two lanes on four sides
		expect(getScooters(shape(cross, {signals: [[300, 300]]}))).toHaveLength(16);
		expect(getArrows(shape(mouth))).toHaveLength(0);
		expect(getArrows(shape(cross)).length).toBeGreaterThan(0);
	});

	it('leave a one-way road without a stop line where nobody arrives', () => {
		const leaving = shape([main, road([[300, 300], [300, 500]], 'residential', 1, 0)]);

		expect(leaving.paint.filter(paint => paint.width === 0.4 && Math.abs(getLength(paint) - 3) > 0.01)).toHaveLength(0);
	});
});

test('lanes: the outer ones turn, the left one alone when there are three', () => {
	const all = {left: true, ahead: true, right: true};

	expect(getLaneExits(3, all)).toEqual([
		{left: true, ahead: false, right: false}, {left: false, ahead: true, right: false}, {left: false, ahead: true, right: true}
	]);
	expect(getLaneExits(2, all)[0]).toEqual({left: true, ahead: true, right: false});
	expect(getLaneExits(2, {left: false, ahead: true, right: false})).toEqual([
		{left: false, ahead: true, right: false}, {left: false, ahead: true, right: false}
	]);
	// Turning right, everything but the shaft lies on the right
	expect(getArrow({left: false, ahead: false, right: true}).slice(1).flat().every(([right]) => right >= 0)).toBe(true);
});

test('the network: roads that cross without a shared point do not meet', () => {
	const apart = getRoadNetwork([road([[100, 300], [500, 300]]), road([[300, 100], [300, 500]])], []);

	expect(apart.every(({arms}) => arms.length === 1)).toBe(true);

	const node = getRoadNetwork(cross, []).find(({arms}) => arms.length === 4);

	expect(node.isFull).toBe(true);
	expect(node.arms.map(({near}) => Math.round(near))).toEqual([6, 6, 6, 6]);
	expect(getRoadNetwork(mouth, []).find(({arms}) => arms.length === 3).isFull).toBe(false);
	expect(getRoadNetwork(mouth, [[290, 300]]).find(({arms}) => arms.length === 3).isFull).toBe(true);

	const path = getArmPath(node.arms.find(({dx}) => dx > 0.9), 10, 60);

	expect(path[0]).toEqual([310, 300]);
	expect(path[path.length - 1]).toEqual([360, 300]);
});

test('areas: holes stay holes, and closing fills narrow gaps', () => {
	const square = (from: number, to: number): Point[] => [[from, from], [to, from], [to, to], [from, to]];
	const pieces = getPieces(subtract(getArea([square(0, 10)]), getArea([square(4, 6).reverse()])));

	expect(pieces).toHaveLength(1);
	expect(pieces[0].holes).toHaveLength(1);

	const pair = unite(getStrip([[0, 0], [20, 0]], 4), getStrip([[0, 6], [20, 6]], 4));

	expect(getPieces(pair)).toHaveLength(2);
	expect(getPieces(close(pair, 1.5))).toHaveLength(1);
});

test('kerbs stand outside the road, dividers inside their line', () => {
	const ring: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
	const lines = getWantedLines([ring], () => true);
	const outside = getKerbMesh(lines).position;
	const xs = outside.filter((_, i) => i % 3 === 0);

	expect(lines).toHaveLength(1);
	expect(Math.min(...xs)).toBeCloseTo(-KerbWidth);
	expect(Math.max(...outside.filter((_, i) => i % 3 === 1))).toBe(KerbHeight);
	expect(Math.min(...getKerbMesh(lines, true).position.filter((_, i) => i % 3 === 0))).toBeCloseTo(0);
	expect(getWantedLines([ring], ([x]) => x < 5).flat().every(([x]) => x <= 5)).toBe(true);
});
