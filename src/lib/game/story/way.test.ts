import {findWay, isStraight, listFree, spreadOut} from "./way";

/** A room of 6 by 4 with a wall across it that leaves a gap of 1 at the far side */
const isFree = (x: number, z: number): boolean => x >= 0 && x <= 6 && z >= 0 && z <= 4 && !(Math.abs(x - 3) < 0.3 && z < 3);

test('round what is in the way, never through it', () => {
	const [from, to] = [{x: 1, z: 1}, {x: 5, z: 1}];
	const way = findWay(from, to, isFree, 0.25);

	expect(isStraight(from, to, isFree, 0.25)).toBe(false);
	expect(way[way.length - 1]).toEqual(to);
	expect(way.length).toBeLessThan(8);
	[from, ...way].forEach((spot, i, all) => i && expect(isStraight(all[i - 1], spot, isFree, 0.25)).toBe(true));
});

test('straight on where nothing is, and to the end all the same where there is no way', () => {
	expect(findWay({x: 1, z: 1}, {x: 2, z: 3.5}, isFree, 0.25)).toEqual([{x: 2, z: 3.5}]);
	expect(findWay({x: 1, z: 1}, {x: 5, z: 1}, x => x < 2, 0.25)).toEqual([{x: 5, z: 1}]);
});

test('those who stand about keep apart', () => {
	const spots = spreadOut(listFree({x: 3, z: 2}, 3, isFree, 0.25), 4, [{x: 1, z: 1}]);

	expect(spots).toHaveLength(4);
	spots.forEach((a, i) => spots.slice(i + 1).forEach(b => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.2)));
	spots.forEach(({x, z}) => expect(isFree(x, z)).toBe(true));
	expect(spreadOut([], 3, [{x: 0, z: 0}])).toEqual([]);
});
