import {createDebugStorage} from "./debug";
import {
	changeRecords, countBite, countKills, countStrike, countThrough, createRecords, describeAccuracy, getWeaponLabel, readRecords, RecordsKey,
	RecordWeapons
} from "./records";
import {Game, SaveKey, writeGame} from "./save";
import {setAside, Storage} from "./slots";

function memory(): Storage {
	const items = new Map<string, string>();

	return {
		getItem: key => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
		removeItem: key => void items.delete(key)
	};
}

const strike = (storage: Storage, ...what: [Parameters<typeof countStrike>[1], boolean, boolean]): void => (
	changeRecords(storage, records => countStrike(records, ...what))
);

describe('records (#545)', () => {
	it('counts each weapon by itself, bare hands too', () => {
		expect(RecordWeapons.map(getWeaponLabel)).toEqual(
			['柴刀', '菜刀', '球棒', '棍子', '手槍', '步槍', '舊手槍', '舊卡賓槍', '衝鋒槍', 'MG3', '空手']
		);

		const records = createRecords();
		countStrike(records, 'billhook', true, false);
		countStrike(records, 'billhook', true, true);
		countStrike(records, 'hand', true, true);
		countStrike(records, 'worn_pistol', true, true);

		expect(records.kills).toEqual({billhook: 1, hand: 1, worn_pistol: 1});
		expect(countKills(records)).toBe(3);
		expect(records.hits).toBe(4);
	});

	it('counts only guns as shots, hit or miss', () => {
		const records = createRecords();
		expect(describeAccuracy(records)).toBe('—');

		countStrike(records, 'knife', false, false);
		countStrike(records, 'knife', true, false);
		countStrike(records, 'pistol', true, false);
		countStrike(records, 'rifle', true, true);
		countStrike(records, 'worn_carbine', false, false);

		expect(records).toEqual({kills: {rifle: 1}, shots: 3, shotHits: 2, hits: 3, bites: 0, heads: 0, ran: 0, best: 0});
		expect(describeAccuracy(records)).toBe('67%');
	});

	it('one round through two of them is one shot and two hits (#571)', () => {
		const records = createRecords();
		countStrike(records, 'smg', true, true, true);
		countThrough(records, 'smg', true, false);

		expect(records).toEqual({kills: {smg: 2}, shots: 1, shotHits: 1, hits: 2, bites: 0, heads: 1, ran: 0, best: 0});
	});

	it('goes on when somebody new starts', () => {
		const storage = memory();
		storage.setItem(SaveKey, writeGame({
			survivor: {food: 1, meals: 1, water: 0, money: 0, lived: 1}, stash: {meals: 0, water: 0, medicine: 0},
			arms: {}, homeArms: {}, taken: {}, home: {x: 1, z: 2}, story: 1, savedAt: 1
		} as Game));
		strike(storage, 'billhook', true, true);
		changeRecords(storage, countBite);
		setAside(storage);
		strike(storage, 'billhook', true, true);

		expect(readRecords(storage.getItem(RecordsKey))).toEqual({kills: {billhook: 2}, shots: 0, shotHits: 0, hits: 2, bites: 1, heads: 0, ran: 0, best: 0});
	});

	it('keeps those of ?debug apart', () => {
		const storage = memory();
		strike(createDebugStorage(storage), 'pistol', true, true);

		expect(readRecords(storage.getItem(RecordsKey))).toEqual(createRecords());
		expect(countKills(readRecords(createDebugStorage(storage).getItem(RecordsKey)))).toBe(1);
	});

	it('takes nothing from what is missing or damaged', () => {
		for (const text of [null, '', '{', 'null', '[]', '{"kills":3,"shots":"9","hits":-1,"bites":null}']) {
			expect(readRecords(text)).toEqual(createRecords());
		}

		expect(readRecords('{"kills":{"bat":2.7,"axe":5,"knife":-1},"shots":2,"shotHits":9}')).toEqual(
			{kills: {bat: 2}, shots: 2, shotHits: 2, hits: 0, bites: 0, heads: 0, ran: 0, best: 0}
		);
	});
});
