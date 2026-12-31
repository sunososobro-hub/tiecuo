import {createHealth} from "../health";
import {createSurvivor, describeSurvivor} from "../hunger";
import {readGame, writeGame} from "../save";
import {createSupplyLedger, getInitialSupplies, getSupplies, shopSite, siteKey, SupplyLedger, takeSupplies} from "../supplies";
import type {Place} from "../survival";
import {advanceStory, createStory, getEmptiest, getEvents, Story} from "./progress";
import {buyGoods, countBought, createBought, createSold, describeCounter, getLeftShare, getLevel, lookAtShops, readBought} from "./shopping";
import {getSurvival} from "./survival";
import {getWords} from "./words";

const scenario = getSurvival();
const {outbreak} = scenario;
const [lat, lon] = [24.688, 120.879];
const shop = (id: number, type: Place['shop'] = 'supermarket', north = 0): Place => ({kind: 'food', lat: lat + north / 111320, lon, id, osmType: 0, shop: type});

/** A town with a book, on some day */
function town(day: number): {story: Story; ledger: SupplyLedger; go(to: number): void} {
	const story = createStory(scenario);
	const ledger = createSupplyLedger();
	ledger.sold = createSold(outbreak, () => story.areas.suburb.shelves);
	const go = (to: number): void => advanceStory(scenario, story, to);
	go(day);

	return {story, ledger, go};
}

const has = (story: Story, event: string): boolean => getEvents(scenario, story, 'suburb').some(({id}) => id === event);
const fresh = (): {survivor: ReturnType<typeof createSurvivor>; health: ReturnType<typeof createHealth>} => (
	{survivor: {...createSurvivor(), meals: 0, water: 0, money: 0}, health: {...createHealth(), medicine: 0}}
);

test('from day 0 to day 5 a shop only ever has less, always between the emptiest shop and the shelves of its area', () => {
	const {story, ledger, go} = town(0);
	const places = Array.from({length: 40}, (_, i) => shop(1000 + i * 37));
	const before = places.map(place => getInitialSupplies(shopSite(place)));
	const first = JSON.parse(JSON.stringify(before));

	for (let day = 0; day <= 5; day += 0.05) {
		go(day);
		const {shelves} = story.areas.suburb;

		places.forEach((place, i) => {
			const now = getSupplies(ledger, shopSite(place));

			for (const kind of ['meal', 'snack', 'drink'] as const) {
				const share = now[kind] / first[i][kind];
				expect(now[kind]).toBeLessThanOrEqual(before[i][kind]);
				expect(share).toBeLessThanOrEqual(shelves + 1e-9);
				expect(share).toBeGreaterThanOrEqual(getEmptiest(scenario, story.areas.suburb) - 0.002);
			}

			// water first, then food
			expect(now.drink / first[i].drink).toBeLessThanOrEqual(now.meal / first[i].meal + 0.002);
			before[i] = now;
		});
	}

	expect(before.every(({meal, snack, drink}) => meal + snack + drink === 0)).toBe(true);
	// knives are not what they came for
	expect(before.every(({knife}, i) => knife === first[i].knife)).toBe(true);
});

test('full on day 1, less on day 2, empty on day 3: water, food, then medicine', () => {
	const look = (day: number, what: 'water' | 'food' | 'medicine'): string[] => {
		const {shelves} = town(day).story.areas.suburb;

		return Array.from({length: 50}, (_, i) => getLevel(getLeftShare(outbreak, shelves, `shop ${i}`, what)));
	};
	const all = (level: string): string[] => Array(50).fill(level);

	expect(look(1.3, 'water')).toEqual(all('full'));
	expect(look(2.6, 'water')).toEqual(all('less'));
	expect(new Set(look(2.9, 'water'))).toEqual(new Set(['few', 'less']));
	expect(look(3.35, 'water')).toEqual(all('none'));
	expect(look(3.35, 'medicine')).not.toContain('full');
	expect(look(3.35, 'medicine')).not.toEqual(all('none'));
	expect(look(3.66, 'food')).toEqual(all('none'));
	expect(look(3.66, 'medicine')).toEqual(all('none'));
});

test('what the player takes counts, and does not grow back when the others buy on', () => {
	const {ledger, go} = town(2.4);
	const site = shopSite(shop(7, 'convenience'));
	const before = getSupplies(ledger, site).drink;
	expect(takeSupplies(ledger, site, 'drink', 5)).toBe(5);
	expect(getSupplies(ledger, site).drink).toBe(before - 5);
	go(2.45);
	expect(getSupplies(ledger, site).drink).toBeLessThanOrEqual(before - 5);
	// also when it is worked out anew from a kept book
	const again = createSupplyLedger();
	again.taken = JSON.parse(JSON.stringify(ledger.taken));
	again.sold = ledger.sold;
	expect(getSupplies(again, site)).toEqual(getSupplies(ledger, site));
	// the last of it is no more than there is
	go(3.1);
	takeSupplies(ledger, site, 'drink', 1e6);
	expect(getSupplies(ledger, site).drink).toBe(0);
	go(3.2);
	expect(getSupplies(ledger, site).drink).toBe(0);
});

test('a day earlier one fills the bag at one shop; while it is rationed the door shuts after a few', () => {
	const places = [shop(4242335735)];
	const buyAll = (day: number): number => {
		const {ledger, story} = town(day);
		const {survivor, health} = fresh();
		const bought = createBought();
		let got = 0;

		for (let i = 0; i < 20; i++) {
			const counter = lookAtShops(places, ledger, lat, lon, bought, day, has(story, 'rationing') ? outbreak.ration : null);
			got += Number(['water', 'food'].some(goods => buyGoods(ledger, counter, survivor, health, goods as 'water', bought, day)));
		}

		expect(survivor.money).toBe(0);

		return got;
	};

	expect([1.3, 2.5, 3.5].map(buyAll)).toEqual([6, outbreak.ration.water + outbreak.ration.food, 0]);
});

test('the ration holds for each shop and each kind, is over the next day, and is kept with the game', () => {
	const {ledger} = town(2.5);
	const places = [shop(1), shop(2, 'convenience', 20)];
	const {survivor, health} = fresh();
	let bought = createBought();
	const {ration} = outbreak;
	const buy = (day: number): boolean => {
		// the bag is never what stops it here
		survivor.water = 0;

		return buyGoods(ledger, lookAtShops(places, ledger, lat, lon, bought, day, ration), survivor, health, 'water', bought, day);
	};
	const key = (place: Place): string => siteKey(shopSite(place));

	for (let i = 0; i < ration.water; i++) {
		expect(buy(2.5)).toBe(true);
	}

	expect(countBought(bought, 2.5, key(places[0]), 'water')).toBe(ration.water);
	expect(countBought(bought, 2.5, key(places[1]), 'water')).toBe(0);

	// the next shop within reach has its own
	for (let i = 0; i < ration.water; i++) {
		expect(buy(2.6)).toBe(true);
	}

	expect(buy(2.6)).toBe(false);
	expect(lookAtShops(places, ledger, lat, lon, bought, 2.6, ration).shelves.find(({goods}) => goods === 'food').isLimited).toBe(false);

	// kept and read again
	const {story} = town(2.6);
	const text = writeGame({
		survivor, stash: {meals: 0, water: 0, medicine: 0}, arms: {}, homeArms: {}, taken: ledger.taken, home: {x: 0, z: 0}, story: 1, savedAt: 1,
		survival: {progress: story, read: [], bought, tank: 0.25}
	});
	const kept = readGame(text);
	expect(kept.survival.bought).toEqual(bought);
	expect(kept.survival.tank).toBe(0.25);
	expect(kept.taken).toEqual(ledger.taken);
	bought = kept.survival.bought;
	expect(buy(2.6)).toBe(false);

	// a new day, a new ration
	expect(buy(3.01)).toBe(true);
	expect(countBought(bought, 3.01, key(places[0]), 'water')).toBe(1);

	// games of W2 have none of it, and a damaged one counts as nothing bought
	expect(readGame(JSON.stringify({...JSON.parse(text), survival: {progress: story, read: []}})).survival.bought).toEqual(createBought());
	expect(readBought({day: 2, shops: {a: {water: -1, food: 1, gold: 3}}})).toEqual({day: 2, shops: {a: {food: 1}}});
	expect(readBought('x')).toEqual(createBought());
});

test('the screen tells how full each shelf is, no money, and what one has had one\'s share of', () => {
	const words = getWords().shop;
	const {survivor, health} = fresh();
	const see = (day: number, bought = createBought()): ReturnType<typeof describeCounter> => {
		const {ledger, story} = town(day);
		const ration = has(story, 'rationing') ? outbreak.ration : null;

		return describeCounter(lookAtShops([shop(5)], ledger, lat, lon, bought, day, ration), survivor, health, words);
	};

	expect(see(1.3)).toMatchObject({title: '超市', bag: '背包 0/6', note: ''});
	expect(see(1.3).shelves.map(({note, canTake}) => [note, canTake])).toEqual([['滿的', true], ['滿的', true]]);
	expect(see(2.5).note).toContain(`水 ${outbreak.ration.water}`);
	expect(JSON.stringify([see(1.3), see(2.5), see(3.5)])).not.toMatch(/\$|錢|元/);

	const site = siteKey(shopSite(shop(5)));
	const [food, water] = see(2.5, {day: 2, shops: {[site]: {water: outbreak.ration.water}}}).shelves;
	expect([food.canTake, water.canTake, water.note]).toEqual([true, false, words.hadYours]);
	expect(see(3.5)).toMatchObject({note: words.allGone, shelves: [{canTake: false}, {canTake: false}]});

	// a pharmacy has nothing to eat, and out of reach there is nothing at all
	const {ledger} = town(1);
	expect(lookAtShops([shop(6, 'pharmacy')], ledger, lat, lon, createBought(), 1, null).shelves.map(({goods}) => goods)).toEqual(['medicine']);
	expect(lookAtShops([shop(6, 'supermarket', 60)], ledger, lat, lon, createBought(), 1, null)).toBeNull();
});

test('without the story nobody else buys, and the status counts the days as before', () => {
	const ledger = createSupplyLedger();
	const site = shopSite(shop(7));
	expect(getSupplies(ledger, site)).toEqual(getInitialSupplies(site));
	const survivor = {...createSurvivor(), lived: 250};
	expect(describeSurvivor(survivor, 240)).toBe('第 2 天　飽足 100%');
	expect(describeSurvivor(survivor, 240, 0)).toBe('第 0 天　飽足 100%');
});
