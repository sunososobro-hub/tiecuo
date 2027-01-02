import {Interaction, pickInteraction} from './interact';

// The game's own way of choosing until #1389, kept here only to hold the shared part to it
const getAway = ({x, z}: Interaction, me: {x: number; z: number; yaw: number}): number => {
	const turn = Math.atan2(z - me.z, x - me.x) - me.yaw;

	return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
};

function pickAsBefore(offers: Iterable<Interaction>, me: {x: number; z: number; yaw: number}): Interaction | null {
	let best: Interaction = null;

	for (const offer of offers) {
		if (!best || getAway(offer, me) < getAway(best, me)) {
			best = offer;
		}
	}

	return best;
}

const at = (label: string, x: number, z: number, isAside?: boolean): Interaction => ({label, x, z, isAside, run: (): void => {}});
const Turns = [-3 * Math.PI, -2 * Math.PI, -Math.PI - 1e-9, -Math.PI, -Math.PI + 1e-9, -Math.PI / 2, 0, Math.PI / 2, Math.PI - 1e-9, Math.PI, Math.PI + 1e-9, 2 * Math.PI, 3 * Math.PI];

test('the same is picked as before, wherever one stands and looks', () => {
	let seed = 1389;
	const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
	const won = new Set<number>();

	for (let i = 0; i < 20000; i++) {
		// every other time far out, as the map's own units are, where the last digits go
		const far = i % 2 ? 1.3e7 : 0;
		const me = {x: far + random() * 10, z: far + random() * 10, yaw: i % 3 ? (random() - 0.5) * 30 : Turns[i % Turns.length]};
		const offers = Array.from({length: i % 5}, (_, n) => at(`${n}`, me.x + (random() - 0.5) * 8, me.z + (random() - 0.5) * 8, n === 1));
		const picked = pickInteraction(offers, me);

		expect(picked).toBe(pickAsBefore(offers, me));
		won.add(offers.indexOf(picked));
	}

	// none of them, and each of the four, came up
	expect([...won].sort()).toEqual([-1, 0, 1, 2, 3]);
});

test('of two as near, the first stays: on one spot, in one line, and to the left and right', () => {
	for (const pair of [[at('a', 3, 0), at('b', 3, 0)], [at('a', 2, 0), at('b', 4, 0)], [at('a', 3, 1), at('b', 3, -1)]]) {
		for (const offers of [pair, [...pair].reverse()]) {
			for (const yaw of [0, Math.PI]) {
				const me = {x: 0, z: 0, yaw};

				expect(pickInteraction(offers, me)).toBe(offers[0]);
				expect(pickAsBefore(offers, me)).toBe(offers[0]);
			}
		}
	}
});

test('on both sides of half a turn, with a look of plus or minus half a turn', () => {
	const left = at('a', -5, 0.2);
	const right = at('b', -5, -0.5);

	for (const yaw of Turns) {
		for (const offers of [[left, right], [right, left]]) {
			const me = {x: 0, z: 0, yaw};

			expect(pickInteraction(offers, me)).toBe(pickAsBefore(offers, me));
		}
	}

	expect(pickInteraction([right, left], {x: 0, z: 0, yaw: Math.PI})).toBe(left);
	expect(pickInteraction([right, left], {x: 0, z: 0, yaw: -Math.PI})).toBe(left);
});

test('standing on the thing itself (boarding a train) is the same too', () => {
	const train = at('上車', 7, 7);
	const door = at('開門', 9, 7);

	for (const yaw of Turns) {
		const me = {x: 7, z: 7, yaw};

		expect(pickInteraction([train, door], me)).toBe(pickAsBefore([train, door], me));
		expect(pickInteraction(new Map([['ride', train], ['door', door]]).values(), me)).toBe(pickAsBefore([train, door], me));
	}
});

test('nothing in reach is null, and what was offered comes back whole', () => {
	expect(pickInteraction(new Map<string, Interaction>().values(), {x: 0, z: 0, yaw: 1})).toBeNull();
	expect(pickInteraction([at('下車', 1, 0, true)], {x: 0, z: 0, yaw: 0}).isAside).toBe(true);
});
