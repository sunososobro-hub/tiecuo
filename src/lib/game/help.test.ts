// How much of the island the player gets to bite, with the others held back (#878)
import {createHuman, createInfection, createTurned, InfectionWorld, updateInfection} from './infection';
import {countLive, createIsland, findCell, Island, People, Spread, stepIsland} from './island';
import {beforeOf, rateOf, readHelp, spareOf, usualHelp} from './help';
import {applyTuning} from './tuning';

afterEach(() => applyTuning());

const apart = (a: number, b: number): number =>
	Math.hypot(Island.cells[a][0] - Island.cells[b][0], Island.cells[a][1] - Island.cells[b][1]) * Island.cell;
const Harbour = findCell(22.66045, 121.47445);

/**
 * The player of island.test.ts on a scooter, who bites one every `pace` seconds where there are any. `isLooking` false: he knows
 * nothing of where they are (#811) and goes to any cell of the next kilometre
 */
function play(percent: number, pace: number, busy: boolean = true, hours: number = 1, isLooking: boolean = true): {mine: number; time: number; left: number; mopup: number} {
	const help = {percent, leaveMe: 20};
	const island = createIsland();
	let seed = 11;
	const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
	let [at, going, stay, cried, mine, wait, stoodAt] = [Harbour, 0, 30, -Infinity, 0, 0, 0];

	while (countLive(island) > 0 && island.time < hours * 3600) {
		if (going > 0) {
			going--;
		} else if (stay > 0) {
			stay--;
			wait--;

			if (island.live[at] > 0 && wait <= 0 && (busy || mine < 30)) {
				island.live[at]--;
				island.dead[at]++;
				mine++;
				cried = island.time;
				wait += pace;
			}
		} else {
			const late = countLive(island) < People * 0.15;
			const worth = (i: number): number => i === at || !island.live[i] ? 0 : late ?
				(1 + island.live[i] / 10) / (30 + apart(at, i) / 12) / (1 + island.dead[i]) :
				island.live[i] / (island.dead[i] ? 8 : 1) * Math.min(3, 1 + apart(Harbour, i) / 1000) / (60 + apart(at, i) / 12);
			const around = isLooking ? [] : island.live.map((_, i) => i).filter(i => i !== at && apart(at, i) <= 1000);
			const to = isLooking ? island.live.reduce((best, _, i) => worth(i) > worth(best) ? i : best, 0) :
				around[Math.floor(random() * around.length)];
			going = Math.round(apart(at, to) / 12);
			at = to;
			stay = late ? Math.min(20, island.live[to] * pace) + 2 : 30;
			wait = 0;
		}

		const living = countLive(island);
		stepIsland(island, 1, undefined, island.time - cried <= Spread.cry, spareOf(help, People - living, mine, living));

		if (!stoodAt && countLive(island) <= help.leaveMe) {
			stoodAt = island.time;
		}
	}

	return {mine, time: island.time, left: countLive(island), mopup: stoodAt ? island.time - stoodAt : -1};
}

test('at the usual help the player bites about 200 himself, however fast he plays', () => {
	const all = [2, 4, 6].map(pace => play(usualHelp().percent, pace));

	if (process.env.SHOW) {
		console.log({all, idle: play(90, 4, false), full: play(100, 4), half: play(50, 4)});
	}

	for (const {mine, left} of all) {
		// within the hour: what may still be out there is among the last twenty
		expect(left).toBeLessThanOrEqual(20);
		expect(mine).toBeGreaterThanOrEqual(190);
		expect(mine).toBeLessThanOrEqual(240);
	}
});

test('every game comes to its end, and sooner for one who goes where the map says they are (#811)', () => {
	const looking = [2, 4, 6].map(pace => play(usualHelp().percent, pace, true, 4));
	const about = [2, 4, 6].map(pace => play(usualHelp().percent, pace, true, 4, false));

	if (process.env.SHOW) {
		console.log({looking, about});
	}

	looking.forEach(({left, time}, i) => {
		expect(left).toBe(0);
		expect(time).toBeLessThan(about[i].time * 0.7);
	});
});

test('the others do not clear the island for a player who stops, and at 100 they are as before', () => {
	expect(play(90, 4, false).left).toBeGreaterThan(1600);
	expect(play(100, 4).mine).toBeLessThan(60);
});

test('the last ones are left to the player', () => {
	const help = {percent: 100, leaveMe: 20};
	const island = createIsland();
	island.dead[Harbour] = 500;

	for (let i = 0; i < 3600; i++) {
		const living = countLive(island);
		stepIsland(island, 1, undefined, true, spareOf(help, People - living, 0, living));
	}

	expect(countLive(island)).toBe(20);
});

test('in person too: held back, none bites; without it they do as before', () => {
	const open: InfectionWorld = {scale: 1, allows: () => true, push: (from, x, z) => ({x, z}), canSee: () => true};
	const bitten = (spare: number): number => {
		const game = createInfection({x: 0, z: 0});
		game.humans.push(createHuman({x: 0, z: 0}, 0, () => 0.5));
		game.turned.push(createTurned({x: 0, z: 0.5}, 0, 0, 0, () => 0.5));
		game.total = 2;

		if (spare >= 0) {
			game.companions = {spare, rate: rateOf(100)};
		}

		return updateInfection(game, null, open, 0.05, () => 0.5).length;
	};

	expect(bitten(-1)).toBe(1);
	expect(bitten(1)).toBe(1);
	expect(bitten(0)).toBe(0);
});

test('what is kept of the settings, and of a game from before', () => {
	expect(readHelp(null)).toEqual({percent: 90, leaveMe: 20});
	expect(readHelp('{"percent": 40, "leaveMe": 999}')).toEqual({percent: 40, leaveMe: 20});
	expect(readHelp('nonsense')).toEqual(usualHelp());
	// 1,000 bitten under the old rules, 30 of them his: the others go on as he bites
	const before = beforeOf(usualHelp(), 1000, 30);
	expect(spareOf(usualHelp(), 1000 - before, 30, 1000)).toBe(0);
	expect(spareOf(usualHelp(), 1001 - before, 31, 999)).toBe(9);
	expect(spareOf({percent: 0, leaveMe: 0}, 1, 1, 100)).toBe(0);
});
