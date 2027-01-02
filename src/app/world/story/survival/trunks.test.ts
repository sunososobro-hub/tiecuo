import {createHealth} from "~/lib/game/health";
import {createSurvivor} from "~/lib/game/hunger";
import {getSurvival} from "~/lib/game/story/survival";
import {KeptCar, readCars} from "~/lib/game/story/trunk";
import {getWords} from "~/lib/game/story/words";
import {createOwnCar} from "~/lib/game/traffic";
import type {Owned} from "../../../systems/RideSystem";
import Trunks from "./Trunks";

// Where one stands to open which boot; what goes in and out is in lib/game/story/trunk.test.ts

const {outbreak} = getSurvival();
const {trunk: words} = getWords();
const car = (x: number, color: number, speed: number = 0): Owned => (
	{vehicle: createOwnCar(color), pose: {x, z: 0, heading: 0, speed}, spec: {length: 4.4, width: 1.8}} as unknown as Owned
);

function build(owned: Owned[]): {trunks: Trunks; saves(): number} {
	let saves = 0;

	return {
		trunks: new Trunks({
			getOwned: () => owned, bringBack: () => null, isOnDeck: () => false, save: (): void => void saves++
		}, outbreak.trunk, words), saves: () => saves
	};
}

test('one stands behind the car for it, not beside or before it, and the car stands too', () => {
	const {trunks} = build([car(0, 1), {...car(50, 2, 3)}]);
	const at = (x: number, z: number): boolean => trunks.describe(x, z, 1, createSurvivor(), createHealth()) !== null;

	expect(at(0, -2.8)).toBe(true);
	expect([at(0, 2.8), at(1.6, 0), at(0, -4.5), at(50, -2.8)]).toEqual([false, false, false, false]);
});

test('each car has its own, and what is in them is the same after the page was closed', () => {
	const owned = [car(0, 1), car(20, 2)];
	const {trunks, saves} = build(owned);
	const survivor = {...createSurvivor(), meals: 4, water: 2};
	const health = createHealth();
	const press = (x: number, key: string): void => trunks.describe(x, -2.8, 1, survivor, health).buttons.find(one => one.key === key).run();

	press(0, 'T');
	expect([trunks.get(owned[0]), trunks.isEmpty(owned[1]), survivor.meals, survivor.water, saves()]).toEqual([{meals: 4, water: 2, medicine: 0}, true, 0, 0, 1]);
	// nothing left to put in, and nothing in the other one
	expect(trunks.describe(0, -2.8, 1, survivor, health).buttons[0].run).toBeNull();
	expect(trunks.describe(20, -2.8, 1, survivor, health).buttons[1].run).toBeNull();

	press(0, 'B');
	expect([survivor.meals, survivor.water, trunks.isEmpty(owned[0])]).toEqual([4, 2, true]);
	press(20, 'T');
	expect(trunks.total).toEqual({meals: 4, water: 2, medicine: 0});

	const kept = readCars(JSON.parse(JSON.stringify(owned.map(({vehicle, pose: {x, z, heading}}, i): KeptCar => (
		{vehicle, x, z, heading, tank: 0.5, trunk: trunks.get(owned[i])}
	)))));
	const again = [car(0, 1), car(20, 2)];
	const {trunks: after} = build(again);
	kept.forEach(({trunk}, i) => after.set(again[i], trunk));
	expect(after.total).toEqual(trunks.total);
	expect([after.isEmpty(again[0]), after.isEmpty(again[1])]).toEqual([true, false]);
});

test('a full one says so, and takes no more', () => {
	const owned = [car(0, 1)];
	const {trunks} = build(owned);
	trunks.set(owned[0], {meals: outbreak.trunk.size, water: 0, medicine: 0});
	const survivor = {...createSurvivor(), meals: 2};
	const [put, take] = trunks.describe(0, -2.8, 1, survivor, createHealth()).buttons;

	expect([put.run, put.note]).toEqual([null, words.full]);
	expect(take.run).not.toBeNull();
});
