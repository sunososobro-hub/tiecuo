import {LookRound, TilePace} from "./storyEntry";

/** Goes on frame by frame of 20 ms until it is done. How long that took, and the quarters turned */
function enter(isIdle: (now: number, turns: number) => boolean): {ms: number; turns: number} {
	const look = new LookRound();
	let turns = 0;
	let now = 1000;

	for (; !look.isDone; now += 20) {
		turns += Number(look.step(now, isIdle(now, turns)));
	}

	expect(look.step(now, true)).toBe(false);

	return {ms: now - 1000, turns};
}

test('each side is looked at until nothing is left to build there, and in the end one looks the way one did', () => {
	const quick = enter(() => true);
	expect(quick.turns).toBe(4);
	expect(quick.ms).toBeGreaterThan(4 * 200);
	expect(quick.ms).toBeLessThan(3000);

	// two seconds of building on every side
	let since = 1000;
	let side = 0;
	const slow = enter((now, turns) => {
		if (turns !== side) {
			[side, since] = [turns, now];
		}

		return now - since > 2000;
	});
	expect(slow.ms).toBeGreaterThan(8000);
	expect(slow.turns).toBe(4);
});

test('something that never comes does not keep anybody out', () => {
	const {ms, turns} = enter(() => false);
	expect(turns).toBe(4);
	expect(ms).toBeLessThan(22000);
});

test('far tiles are asked for one after the other, near ones at once', () => {
	const pace = new TilePace();
	let far = 0;

	for (let now = 0; now < 3000; now += 16) {
		far += Number(pace.mayAsk(now, 4000));
	}

	expect(far).toBeGreaterThan(7);
	expect(far).toBeLessThan(12);
	expect([1, 2, 3].map(now => pace.mayAsk(3000 + now, 300))).toEqual([true, true, true]);
});

test('a tile waits until the one before is built, but not for ever', () => {
	const pace = new TilePace();
	expect(pace.mayTake(0, true)).toBe(false);
	expect(pace.mayTake(100, false)).toBe(true);
	expect(pace.mayTake(200, true)).toBe(false);
	expect(pace.mayTake(1050, true)).toBe(false);
	expect(pace.mayTake(1150, true)).toBe(true);
	// and the next one waits anew
	expect(pace.mayTake(1160, true)).toBe(false);
});
