import {createHiding, Hider, Home, Runner, Spot} from "./hiding";
import {createHunterEars, earLabel, Ears, earShine, heard, listen, updateEars} from "./hunterEars";
import {createHuman} from "./infection";

const house = (x: number): Home => ({walls: [{ax: x, az: 0, bx: x + 4, bz: 0}], x: 0, z: 0, floor: 0, top: 3});

const hider = (home: Home, x: number): Hider => {
	const spot: Spot = {kind: 'bed', x, z: 0, floor: 0, heading: 0, home};

	return {human: createHuman(spot, 0, () => 0.5), spot, phase: 'hidden', time: 0, breath: 1, shake: 1, shaking: 0};
};

const me = {x: 0, z: 0};

it('a house with somebody is heard once, however many are in it; an empty one is not', () => {
	const full = house(5), empty = house(15);
	const hiding = createHiding();
	hiding.hiders.push(hider(full, 6), hider(full, 8));

	expect(heard(hiding, me, 1)).toEqual([full]);
	expect(heard(hiding, me, 1)).not.toContain(empty);
});

it('who is too far is not heard, in map units too', () => {
	const hiding = createHiding();
	hiding.hiders.push(hider(house(0), Ears.near + 1));

	expect(heard(hiding, me, 1)).toEqual([]);
	expect(heard(hiding, me, 2)).toHaveLength(1);
});

it('who has run in at the door counts, who is still out in the street does not', () => {
	const hiding = createHiding();
	const {human, spot} = hider(house(3), 4);
	const runner: Runner = {human, spot, time: 0, stuck: 0, isIn: false};
	hiding.runners.push(runner);

	expect(heard(hiding, me, 1)).toEqual([]);
	runner.isIn = true;
	expect(heard(hiding, me, 1)).toHaveLength(1);
});

it('marks fade out, then one waits before listening again', () => {
	const ears = createHunterEars();
	const hiding = createHiding();
	hiding.hiders.push(hider(house(5), 6));
	const find = (): Home[] => heard(hiding, me, 1);

	expect(earLabel(ears)).toBe('獵人耳');
	expect(listen(ears, find)).toBe(true);
	expect(ears.houses).toHaveLength(1);
	expect(earShine(ears)).toBe(1);
	expect(listen(ears, find)).toBe(false);

	updateEars(ears, Ears.active - Ears.fade / 2);
	expect(earShine(ears)).toBeCloseTo(0.5);

	updateEars(ears, Ears.fade);
	expect(ears.houses).toEqual([]);
	expect(earLabel(ears)).toBe(`冷卻 ${Math.ceil(Ears.cooldown - Ears.fade / 2)}`);

	// caught meanwhile: not marked any more
	hiding.hiders.length = 0;
	updateEars(ears, Ears.cooldown);
	expect(listen(ears, find)).toBe(true);
	expect(ears.houses).toEqual([]);
});
