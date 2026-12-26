import {Arms, findStored, MaxCarried, takeStored} from "./arms";
import {createFighter, swing} from "./fight";
import {findGun, findPost, getLoose, isNearPost, MaxRounds, Posts, Rounds, takeGun} from "./guns";
import {createSurvivor} from "./hunger";
import {readGame, writeGame} from "./save";
import {createStash} from "./stash";
import {createSupplyLedger, getSupplies} from "./supplies";
import {Place} from "./survival";

const [lat, lon] = [24.9, 121.1];
const place = (shop: Place['shop'], metres: number, id: number = 1): Place => (
	{kind: shop === 'police' ? 'police' : 'military', shop, id, osmType: 1, lat: lat + metres / 111320, lon}
);

describe('police stations and army posts', () => {
	it('are only reached from close by, the nearest one first', () => {
		expect(findPost([place('police', 40), place('hardware', 1)], lat, lon)).toBeNull();
		expect(findPost([place('military', 50), place('police', 10)], lat, lon).post).toBe('police');
		expect(isNearPost([place('military', 100)], lat, lon)).toBe(true);
		expect(isNearPost([place('police', 10)], lat, lon)).toBe(false);
	});

	it('give one gun with its rounds, out of the book, and never fill up again', () => {
		const ledger = createSupplyLedger();
		const found = findPost([place('police', 5)], lat, lon);
		const before = getSupplies(ledger, found.site);
		const arms: Arms = {};
		const rounds: Rounds = {};

		expect(takeGun(arms, true, rounds, createSurvivor(), ledger, found)).toBe(true);
		expect(arms.pistol).toBe(1);
		expect(rounds.pistol).toBe(Posts.police.rounds);

		const after = getSupplies(ledger, found.site);
		expect(before.gun - after.gun).toBe(1);
		expect(before.ammo - after.ammo).toBe(Posts.police.rounds);
		expect(getLoose(ledger, found.site)).toEqual({guns: 0, rounds: 0});

		rounds.pistol = 0;
		expect(takeGun(arms, true, rounds, createSurvivor(), ledger, found)).toBe(false);
	});

	it('say so when no hand is free, and give no more rounds than a pocket holds', () => {
		const ledger = createSupplyLedger();
		const found = findPost([place('military', 5)], lat, lon);

		expect(findGun({knife: MaxCarried}, false, {}, createSurvivor(), ledger, found).isFull).toBe(true);
		expect(findGun({rifle: 1}, true, {rifle: MaxRounds.rifle - 3}, createSurvivor(), ledger, found))
			.toEqual({gun: 'rifle', takesGun: false, rounds: 3, isFull: false});
		expect(findGun({}, true, {}, {...createSurvivor(), food: 0}, ledger, found)).toBeNull();
	});
});

describe('a shot', () => {
	const me = {x: 0, z: 0, yaw: 0};
	const ahead = {x: 10, z: 0};

	it('uses up a round, reaches far and is loud; without rounds it only clicks', () => {
		const rounds: Rounds = {pistol: 1};
		const blow = swing(createFighter(), 'pistol', me, [ahead], 1, rounds);

		expect(blow.hit).toBe(ahead);
		expect(blow.sounds[0]).toBe('shot');
		expect(blow.noise).toBeGreaterThan(40);
		expect(rounds.pistol).toBe(0);

		const empty = swing(createFighter(), 'pistol', me, [ahead], 1, rounds);
		expect(empty).toMatchObject({isEmpty: true, hit: null, noise: 0, sounds: ['empty']});
		expect(rounds.pistol).toBe(0);
	});

	it('goes past those behind a wall to nobody, or to the next one in sight', () => {
		const near = {x: 5, z: 0};

		expect(swing(createFighter(), 'rifle', me, [near], 1, {rifle: 1}, () => false).hit).toBeNull();
		expect(swing(createFighter(), 'rifle', me, [near, ahead], 1, {rifle: 1}, one => one !== near).hit).toBe(ahead);
	});

	it('needs the gun to come back first, and no round is lost by that', () => {
		const fighter = createFighter();
		const rounds: Rounds = {rifle: 5};

		swing(fighter, 'rifle', me, [], 1, rounds);
		expect(swing(fighter, 'rifle', me, [], 1, rounds)).toBeNull();
		expect(rounds.rifle).toBe(4);
	});
});

it('what was put away at home comes out again, the guns first', () => {
	const arms: Arms = {knife: 1};
	const stored: Arms = {tool: 1, pistol: 1};

	expect(takeStored(arms, stored, createSurvivor())).toBe('pistol');
	expect(arms.pistol).toBe(1);
	expect(stored.pistol).toBe(0);
	expect(findStored(arms, stored, createSurvivor())).toBeNull();
});

it('guns and rounds are there again after closing the page', () => {
	const game = {
		survivor: createSurvivor(), stash: createStash(), arms: {pistol: 1}, homeArms: {rifle: 1}, rounds: {pistol: 7, rifle: 999},
		taken: {}, home: {x: 1, z: 2}, story: 300, savedAt: 1
	};
	const read = readGame(writeGame(game));

	expect(read.arms).toEqual({pistol: 1});
	expect(read.homeArms).toEqual({rifle: 1});
	expect(read.rounds).toEqual({pistol: 7, rifle: MaxRounds.rifle});
});
