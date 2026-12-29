import {createTrespass, Manner, passTrespass, Reaction, whoIsHome} from "./trespass";

/** Everything they do, with the second it happens */
function stay(manner: Manner, seconds: number): [Reaction, number][] {
	const trespass = createTrespass(manner);
	const done: [Reaction, number][] = [];

	for (let i = 1; i <= seconds * 20; i++) {
		const reaction = passTrespass(trespass, 0.05);

		if (reaction) {
			done.push([reaction, i / 20]);
		}
	}

	return done;
}

test('one is asked, warned and put out', () => {
	for (const manner of ['easy', 'careful'] as const) {
		expect(stay(manner, 60).slice(0, 3).map(([reaction]) => reaction)).toEqual(['ask', 'warn', 'out']);
	}
});

test('the careful ones put one out sooner', () => {
	expect(stay('careful', 60)[2][1]).toBeLessThan(stay('easy', 60)[2][1]);
});

test('whoever slips back in is put out again without another word', () => {
	const [[, first], [again, second]] = stay('easy', 60).slice(2);

	expect(again).toBe('out');
	expect(second - first).toBeLessThan(1.5);
});

test('whoever leaves in time is not put out', () => {
	expect(stay('easy', 8).map(([reaction]) => reaction)).toEqual(['ask', 'warn']);
});

test('nobody is in when all are away', () => {
	const residents = [{id: 'a'}, {id: 'b'}];

	expect(whoIsHome(residents, id => id === 'a')).toBe(residents[1]);
	expect(whoIsHome(residents, () => true)).toBeNull();
	expect(whoIsHome([], () => false)).toBeNull();
});
