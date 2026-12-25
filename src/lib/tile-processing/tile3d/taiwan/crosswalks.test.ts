import getCrosswalks, {CrosswalkRoad, doMarkingsOverlap, Marking} from "~/lib/tile-processing/tile3d/taiwan/crosswalks";

const road = (points: [number, number][], roadClass: string = 'residential', oneway?: number): CrosswalkRoad =>
	({points, halfWidth: 3, roadClass, oneway});
const cross = [road([[50, 100], [100, 100], [150, 100]]), road([[100, 50], [100, 100], [100, 150]], 'secondary')];
const run = (roads: CrosswalkRoad[]): Marking[] => getCrosswalks(roads, () => true, 600);
const isStop = ({line: [a, b]}: Marking): boolean => Math.hypot(b[0] - a[0], b[1] - a[1]) < 2.9;

test('each approach of a junction gets one stop line, on the roads and clear of the others', () => {
	const markings = run(cross);

	expect(markings.filter(isStop).length).toBe(4);
	expect(run([cross[0], road([[100, 100], [100, 150]])]).filter(isStop).length).toBe(3);

	for (const {line} of markings) {
		for (const [x, z] of line) {
			const [dx, dz] = [Math.abs(x - 100), Math.abs(z - 100)];
			expect(Math.min(dx, dz)).toBeLessThan(3);
			expect(Math.max(dx, dz)).toBeGreaterThan(3);
		}
	}

	for (let i = 0; i < markings.length; i++) {
		for (let j = i + 1; j < markings.length; j++) {
			expect(doMarkingsOverlap(markings[i], markings[j])).toBe(false);
		}
	}
});

test('the stop line is on the right of who drives towards the junction', () => {
	// The approach from the south (x grows to the north) drives north, so it stops in the eastern half (greater z)
	const south = run(cross).filter(isStop).find(({line}) => line[0][0] < 96);

	expect(south.line.every(([, z]) => z > 100)).toBe(true);
});

test('no markings for paths, plain bends or roads ending; a one-way road leaving has no stop line', () => {
	expect(run([cross[0], road([[100, 100], [100, 150]], null)])).toEqual([]);
	expect(run([road([[50, 100], [100, 100], [100, 150]])])).toEqual([]);
	expect(run([cross[0], road([[100, 100], [100, 150]], 'residential', 1)]).filter(isStop).length).toBe(2);
});
