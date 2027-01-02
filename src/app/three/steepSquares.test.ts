import createSteepSquares from "./steepSquares";

// every measurement takes a millisecond
const setup = (budget: number): {squares: ReturnType<typeof createSteepSquares>; ask: (key: string, answer?: boolean) => boolean | null; count: () => number; wait: (ms: number) => void} => {
	let time = 0;
	let count = 0;
	const squares = createSteepSquares(100, budget, () => time);

	return {
		squares,
		ask: (key, answer = true) => squares.get(key, () => {
			time++;
			count++;
			return answer;
		}),
		count: () => count,
		wait: ms => time += ms
	};
};

test('without a budget all are measured, and again after a change', () => {
	const {squares, ask, count} = setup(0);

	expect(['a', 'b', 'c'].map(key => ask(key))).toEqual([true, true, true]);
	ask('a');
	expect(count()).toBe(3);
	squares.age();
	ask('a');
	expect(count()).toBe(4);
});

test('with a budget only so many are measured in a frame', () => {
	const {squares, ask, count} = setup(2);

	expect(['a', 'b', 'c'].map(key => ask(key))).toEqual([true, true, null]);
	squares.step();
	expect(ask('c')).toBe(true);
	expect(count()).toBe(3);
});

test('what is old keeps its answer until there is time for it', () => {
	const {squares, ask, wait} = setup(1);

	ask('a');
	squares.step();
	ask('b');
	squares.age();
	squares.step();
	expect(ask('a', false)).toBe(false);
	expect(ask('b', false)).toBe(true);
	squares.step();
	wait(1);
	expect(ask('b', false)).toBe(false);
});
