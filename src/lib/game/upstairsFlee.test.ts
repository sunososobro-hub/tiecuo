import {InfectionWorld, populate, createInfection} from "./infection";
import {createHiding, search, slipAway, Spot, updateHiding, Home, vaultHeight} from "./hiding";
import {createRandom} from "../../street/interior";

const world: InfectionWorld = {
	scale: 1, allows: () => true, push: (_, x, z) => ({x, z}), canSee: () => true
};
const stairs = {foot: {x: 44, z: 0}, head: {x: 48, z: 0}, floor: 3};
const me = {x: 40, z: 1};

const flee = (home: Partial<Home>): {heights: number[]; human: {x: number; z: number; held?: string; stands?: number}} => {
	const game = createInfection({x: 0, z: 0});
	const random = createRandom(1);

	while (populate(game, world, 4, random) > 0) {
		// until everybody is there
	}

	const spot: Spot = {kind: 'bed', x: 40, z: 0, floor: 0, heading: 0, home: {walls: [], x: 0, z: 0, floor: 0, top: 6, ...home}};
	const hiding = createHiding();
	const {human} = slipAway(hiding, game, [spot], {x: 0, z: 0}, {...world, canSee: () => false}, 1);
	const heights: number[] = [];
	search(hiding, spot);

	for (let i = 0; i < 200; i++) {
		updateHiding(hiding, game, me, world, 0.1);

		if (hiding.bolting[0]) {
			heights.push(vaultHeight(hiding.bolting[0]));
		}
	}

	return {heights, human};
};

describe('fleeing upstairs (#812)', () => {
	test('runs up where the house has no window', () => {
		const {heights, human} = flee({stairs});

		expect(human.held).toBeUndefined();
		expect([human.x, human.z]).toEqual([48, 0]);
		// on the way step by step, not at once
		expect(heights.some(height => height > 1 && height < 2)).toBe(true);
	});

	test('takes the window where that leads farther away', () => {
		const exits = [{inside: {x: 30, z: 0}, outside: {x: 28, z: 0}, sill: 1}];
		const {human} = flee({stairs, exits});

		expect([human.x, human.z]).toEqual([28, 0]);
	});

	test('does not run to stairs the player stands at', () => {
		const {heights} = flee({stairs: {...stairs, foot: {x: 40, z: 2}}});

		expect(heights).toEqual([]);
	});
});
