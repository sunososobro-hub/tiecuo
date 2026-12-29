import {
	countDead, countLive, createIsland, findCell, getCentre, Island, IslandState, keepBest, Neighbours, People, readHunt,
	restoreIsland, Spread, stepIsland
} from "./island";

/** How far apart, metres */
const apart = (a: number, b: number): number =>
	Math.hypot(Island.cells[a][0] - Island.cells[b][0], Island.cells[a][1] - Island.cells[b][1]) * Island.cell;

const Harbour = findCell(22.66045, 121.47445);

/**
 * A player on a scooter (12 m/s): to where many are alive, half a minute of biting there (with the friends one a second),
 * then on; at the end after the last ones. `busy` false: rests after the first village
 */
function playOut(busy: boolean): number {
	const island = createIsland();
	let at = Harbour;
	let going = 0;
	let stay = 30;
	let cried = -Infinity;

	while (countLive(island) > 0 && island.time < 3600) {
		if (going > 0) {
			going--;
		} else if (stay > 0) {
			stay--;

			if (island.live[at] > 0) {
				island.live[at]--;
				island.dead[at]++;
				cried = island.time;
			}
		} else if (busy) {
			const late = countLive(island) < People * 0.15;
			const worth = (i: number): number => i === at || !island.live[i] ? 0 : late ?
				(1 + island.live[i] / 10) / (30 + apart(at, i) / 12) / (1 + island.dead[i]) :
				island.live[i] / (island.dead[i] ? 8 : 1) * Math.min(3, 1 + apart(Harbour, i) / 1000) / (60 + apart(at, i) / 12);
			const to = island.live.reduce((best, _, i) => worth(i) > worth(best) ? i : best, 0);
			going = Math.round(apart(at, to) / 12);
			at = to;
			stay = late ? Math.min(20, island.live[to]) + 2 : 30;
		}

		stepIsland(island, 1, undefined, busy && island.time - cried <= Spread.cry);
	}

	return island.time;
}

test('the island holds the registered people, most of them in the villages', () => {
	expect(People).toBe(2000);
	const big = createIsland().live.sort((a, b) => b - a);
	expect(big.slice(0, 30).reduce((a, b) => a + b)).toBeGreaterThan(People * 0.5);
	expect(big.filter(n => n > 0).length).toBeGreaterThan(150);
	expect(Harbour).toBeGreaterThanOrEqual(0);
	expect(findCell(getCentre(7).lat, getCentre(7).lon)).toBe(7);
});

test('one can walk from any cell to any other', () => {
	const seen = new Set([0]);

	for (const i of seen) {
		Neighbours[i].forEach(next => seen.add(next));
	}

	expect(seen.size).toBe(Island.cells.length);
});

test('nobody is lost or made up, and it snowballs', () => {
	const island = createIsland();
	island.live[Harbour] -= 1;
	island.dead[Harbour] += 1;
	const bitten: number[] = [];

	for (let i = 0; i < 600; i++) {
		stepIsland(island, 1);
		bitten.push(countDead(island));
		expect(countLive(island) + countDead(island)).toBe(People);
	}

	expect(bitten[399] - bitten[199]).toBeGreaterThan(bitten[199] - bitten[0]);
	// far off too
	expect(island.dead.filter((n, i) => n > 0 && apart(i, Harbour) > 1000).length).toBeGreaterThan(10);
});

test('without a first bite nothing happens', () => {
	const island = createIsland();

	for (let i = 0; i < 100; i++) {
		stepIsland(island, 1);
	}

	expect(countDead(island)).toBe(0);
});

test('a game of the whole island takes 10 to 15 minutes', () => {
	const busy = playOut(true);
	const idle = playOut(false);

	if (process.env.SHOW) {
		console.log({busy, idle});
	}

	expect(busy).toBeGreaterThan(600);
	expect(busy).toBeLessThan(900);
	expect(idle).toBeGreaterThanOrEqual(busy);
	expect(idle).toBeLessThan(1200);
});

test('a game is taken up where it was left, and a broken one is not', () => {
	const island: IslandState = createIsland();
	island.live[Harbour] -= 3;
	island.dead[Harbour] += 3;
	island.time = 75;
	const text = JSON.stringify({version: 1, live: island.live, dead: island.dead, time: island.time, lat: 22.66045, lon: 121.47445});
	const back = restoreIsland(readHunt(text));

	expect([back.live, back.dead, back.time]).toEqual([island.live, island.dead, 75]);
	expect(readHunt(null)).toBeNull();
	expect(readHunt('{')).toBeNull();
	expect(readHunt(text.replace('"version":1', '"version":9'))).toBeNull();
});

test('a game kept from the larger island is made smaller', () => {
	const live = createIsland().live.map(n => n * 2);
	const dead = live.map(() => 0);
	dead[Harbour] = live[Harbour];
	live[Harbour] = 0;
	const back = restoreIsland({version: 1, live, dead, time: 5, lat: 0, lon: 0});

	expect(countLive(back) + countDead(back)).toBe(People);
	expect(countDead(back)).toBeGreaterThan(0);
});

test('only a faster time is the new record', () => {
	expect(keepBest(null, 700)).toEqual({best: 700, isNew: true});
	expect(keepBest('650', 700)).toEqual({best: 650, isNew: false});
	expect(keepBest('800', 700)).toEqual({best: 700, isNew: true});
});

test('the player\'s own count is kept with the game (#868)', () => {
	const island = createIsland();
	const kept = {version: 1, live: island.live, dead: island.dead, time: 1, lat: 22.66045, lon: 121.47445};

	expect(readHunt(JSON.stringify({...kept, mine: 37})).mine).toBe(37);
	// kept from before it was counted
	expect(readHunt(JSON.stringify(kept)).mine).toBeUndefined();
	expect(readHunt(JSON.stringify({...kept, mine: -1}))).toBeNull();
});
