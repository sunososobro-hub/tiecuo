import ShopLine, {Front, LineWish, planLine, Spot} from "./shopLine";

const front: Front = {x: 0, z: 0, rotation: 0, half: 6, door: 2, edge: 4.4, scale: 1};
const anywhere = (): boolean => true;
const wish = (change: Partial<LineWish> = {}): LineWish => ({people: 8, isSelling: true, isQuarrel: false, ...change});
const plan = planLine(front, anywhere, 8);
const never = (): boolean => false;
const far: Spot = {x: 0, z: 300};
const play = (line: ShopLine, seconds: number, now: LineWish, eye = far, isSeen = never, look: () => void = (): void => {}): void => {
	for (let t = 0; t < seconds; t += 0.1) {
		line.update(0.1, now, eye, isSeen);
		look();
	}
};
const count = (line: ShopLine, role: string): number => line.people.filter(one => one.role === role).length;

test('they stand before the wall one behind the other, on the side with more room', () => {
	expect(plan.spots).toHaveLength(8);
	plan.spots.forEach(({z}) => expect(z).toBeGreaterThan(front.door));
	plan.spots.slice(1).forEach(({x, z}, i) => expect(Math.hypot(x - plan.spots[i].x, z - plan.spots[i].z)).toBeCloseTo(0.85));

	const narrow = planLine(front, x => x < 2.5, 8);
	expect(narrow.spots.length).toBe(8);
	narrow.spots.forEach(({x}) => expect(x).toBeLessThan(0));
	// nobody in a wall that juts out: they go round it
	const wall = (x: number, z: number): boolean => !(x > 3 && z < 4);
	planLine(front, (x, z) => x > 0 && wall(x, z), 6).spots.forEach(({x, z}) => expect(wall(x, z)).toBe(true));
	expect(planLine(front, never, 8)).toBeNull();
});

test('never more people than asked for, whatever goes on', () => {
	const line = new ShopLine('shop', plan);
	const most = [8, 5, 3];

	for (const people of most) {
		const now = wish({people, isQuarrel: true});
		line.fill(now);
		play(line, 60, now);
		play(line, 60, now, far, never, () => expect(line.people.length).toBeLessThanOrEqual(people));
	}

	expect(count(line, 'waits')).toBeGreaterThan(0);
});

test('people come out with both hands full and go away, and the line does not run dry while one looks on', () => {
	const line = new ShopLine('shop', plan);
	line.fill(wish());
	const full = count(line, 'waits');
	const seen = new Set<string>();
	let least = Infinity;

	play(line, 120, wish(), {x: 0, z: 8}, () => true, () => {
		line.people.filter(({hasBags}) => hasBags).forEach(({id}) => seen.add(id));
		least = Math.min(least, count(line, 'waits'));
	});

	expect(seen.size).toBeGreaterThan(1);
	expect(least).toBeGreaterThanOrEqual(full / 2 - 1);
	// looked away: it is as long as before
	play(line, 60, wish());
	expect(count(line, 'waits')).toBeGreaterThanOrEqual(full - 1);
});

test('one pushes in beside the second, who turns to them; with nothing left everybody goes', () => {
	const line = new ShopLine('shop', plan);
	line.fill(wish());
	play(line, 20, wish({isQuarrel: true}));
	const cutter = line.people.find(({role}) => role === 'cuts');
	const second = line.people.filter(({role}) => role === 'waits')[1];
	expect(Math.hypot(cutter.x - second.x, cutter.z - second.z)).toBeLessThan(1.2);
	expect(Math.cos(second.heading - Math.atan2(cutter.x - second.x, cutter.z - second.z))).toBeGreaterThan(0.8);

	play(line, 90, wish({people: 0, isSelling: false}));
	expect(line.people).toEqual([]);
});
