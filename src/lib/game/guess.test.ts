import {
	applyGuess, copyText, DefaultGuessRules, distanceKm, GuessBoardGame, GuessGame, GuessRules, hitRate, LatLon,
	newGuessGame, next, passTime, pickCandidate, pickOnLanes, putPin, ready, revealed, send, toGuessScore, totalRate
} from './guess';
import {BoardGame} from './infectionScore';
import type {Lane} from './traffic';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const config = require('../../resources/config.json');

const seeded = (seed: number) => (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const place: LatLon = {lat: 24.9137, lon: 121.1457};

afterEach(() => applyGuess());

test('the numbers of config.json are those of the rules; bad ones keep the usual', () => {
	expect(config.guess).toEqual(DefaultGuessRules);

	applyGuess({rounds: 3, canWalk: true, halfKm: -1, lookSeconds: 'x'});
	expect(GuessRules).toEqual({...DefaultGuessRules, rounds: 3, canWalk: true});
});

test('distance to hit rate', () => {
	expect(distanceKm(place, {lat: place.lat + 1, lon: place.lon})).toBeCloseTo(111.2, 0);
	expect(hitRate(0)).toBe(100);
	expect(hitRate(0.5)).toBe(100);
	expect(hitRate(10.5)).toBeCloseTo(50);
	expect(hitRate(100)).toBeLessThan(2);
	expect(hitRate(5)).toBeGreaterThan(hitRate(6));
	expect(totalRate([100, 50])).toBe(75);
});

test('candidates are in or around Taiwan and apart from those used', () => {
	const random = seeded(7);
	const used: LatLon[] = [];

	for (let i = 0; i < 30; i++) {
		const spot = pickCandidate(used, random);

		expect(spot.lat).toBeGreaterThan(21.8);
		expect(spot.lat).toBeLessThan(26.4);
		expect(spot.lon).toBeGreaterThan(118);
		expect(spot.lon).toBeLessThan(122.1);
		used.forEach(other => expect(distanceKm(other, spot)).toBeGreaterThanOrEqual(GuessRules.apartKm));
		used.push(spot);
	}
});

test('a place on a road, along it, never on a deck', () => {
	const lane = (z: number, isBridge?: boolean): Lane =>
		({road: {points: [[0, z], [100, z]], half: 4, oneway: false, rank: 0, isBridge}}) as unknown as Lane;
	const random = seeded(3);

	expect(pickOnLanes([lane(0, true)], random)).toBeNull();

	for (let i = 0; i < 20; i++) {
		const spot = pickOnLanes([lane(0), lane(50, true)], random);

		expect(Math.abs(spot.z)).toBeCloseTo(2);
		expect(spot.x).toBeGreaterThanOrEqual(-0.001);
		expect(spot.x).toBeLessThanOrEqual(100.001);
		expect(Math.abs(Math.sin(spot.heading))).toBeCloseTo(1);
	}
});

test('a guess only after the time is up, and no answer before it is sent', () => {
	let game: GuessGame = newGuessGame();

	expect(passTime(game, 99).stage).toBe('loading');
	game = ready(game, place);
	expect(putPin(game, place)).toBe(game);
	expect(send(game)).toBe(game);
	game = passTime(game, 9);
	expect([game.stage, revealed(game)]).toEqual(['looking', null]);
	game = passTime(game, 2);
	expect([game.stage, revealed(game)]).toEqual(['guessing', null]);
	expect(send(game)).toBe(game);
	game = send(putPin(game, place));
	expect(game.stage).toBe('shown');
	expect(revealed(game)).toEqual(place);

	for (let i = 1; i < 5; i++) {
		game = send(putPin(passTime(ready(next(game), place), 10), place));
	}

	expect(next(game).stage).toBe('done');
	expect(copyText('島', next(game).rounds)).toContain('命中率 100.0%');
	expect(copyText('島', next(game).rounds)).not.toContain(String(place.lat));
});

test('its own list, apart from the zombie one', () => {
	expect(GuessBoardGame).not.toBe(BoardGame);
	expect(toGuessScore(87.46)).toBe(875);
	expect(toGuessScore(120)).toBe(1000);
});
