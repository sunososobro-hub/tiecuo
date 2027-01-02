import {createSurvivor, passTime} from './hunger';
import {Game, readGame, writeGame} from './save';
import {createSupplyLedger, getSupplies, takeSupplies} from './supplies';
import {createStory, DAY} from '../../street/story';
import {Tuning} from "./tuning";

const game = (): Game => ({
	survivor: {food: 0.4, meals: 1, water: 2, money: 140, lived: 300}, stash: {meals: 3, water: 1, medicine: 2}, arms: {knife: 1}, homeArms: {tool: 2}, health: {wound: 'bite', left: 10, medicine: 2}, ledger: {'1/2': {day: 3, bitten: 0.1, dead: 0.2, gone: 0}},
	taken: {'home/1/5': {knife: 1}}, home: {x: -12.5, z: 40}, story: 290, savedAt: 1000
});

test('a game comes back as it was', () => {
	expect(readGame(writeGame(game()))).toEqual(game());
});

test('what was taken stays taken', () => {
	const site = {shop: 'hardware' as const, id: 7};
	const before = createSupplyLedger();
	takeSupplies(before, site, 'knife', 2);
	const after = createSupplyLedger();
	after.taken = readGame(writeGame({...game(), taken: before.taken})).taken;

	expect(getSupplies(after, site)).toEqual(getSupplies(before, site));
	expect(getSupplies(after, site).knife).toBe(getSupplies(createSupplyLedger(), site).knife - 2);
});

test('the dead have nothing to come back to', () => {
	const survivor = createSurvivor();
	passTime(survivor, 1000, 100);

	expect(writeGame({...game(), survivor})).toBeNull();
});

test('nothing saved, damaged or of another version: a new game', () => {
	const change = (part: object): string => JSON.stringify({...JSON.parse(writeGame(game())), ...part});

	for (const text of [null, '', '{', 'null', '[]', change({version: 0}), change({home: null}), change({survivor: {food: 'x'}}), change({story: -1})]) {
		expect(readGame(text)).toBeNull();
	}
});

test('the story goes on from where it was, without the old news again', () => {
	const news: string[] = [];
	const story = createStory({news: (kind: string, text: string) => news.push(text), event: () => {}}, 100);
	story.update(1);

	expect(news).toEqual([]);
	expect(story.time).toBe(101);
	expect(story.read).toHaveLength(2);
	story.update(DAY);
	expect(news.length).toBeGreaterThan(0);
});

test('a game saved before water and money still comes back', () => {
	const old = {...game(), version: 1, survivor: {food: 0.4, meals: 1, lived: 300}, stash: {meals: 3}};
	const read = readGame(JSON.stringify(old));

	expect(read.survivor).toMatchObject({water: 0, money: Tuning.game.startMoney});
	expect(read.stash).toEqual({meals: 3, water: 0, medicine: 0});
});

test('where one was comes back, and what one drove', () => {
	const left: Game = {...game(), at: {x: 13500000, z: 2800000, yaw: -1.2, in: true}, car: {kind: 'car', color: 3, x: 1, z: 2, heading: 0.5}};

	expect(readGame(writeGame(left))).toEqual(left);
});

test('a place that is none is left out and the game still read', () => {
	const change = (part: object): Game => readGame(JSON.stringify({...JSON.parse(writeGame(game())), ...part}));

	for (const at of [null, {}, {x: 1, z: 'a', yaw: 0}, {x: 1e12, z: 0, yaw: 0}, {x: 1, z: 1}]) {
		expect(change({at})).toEqual(game());
	}

	const moto = {kind: 'moto' as const, color: 2, x: 1, z: 1, heading: 0};
	expect(change({car: moto})).toEqual({...game(), car: moto});
	expect(change({car: {kind: 'boat', color: 1, x: 1, z: 1, heading: 0}})).toEqual(game());
});
