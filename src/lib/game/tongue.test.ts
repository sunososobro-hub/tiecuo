import {createHuman, createInfection, Infection} from "./infection";
import {createTongue, findPrey, Hole, letGo, shoot, Tongue, Tongued, TongueWorld, updateTongue} from "./tongue";

const me: Tongued = {x: 0, z: 0, feet: 0, yaw: 0};

/** Flat ground, one map unit a metre. A wall across at x = 4 up to 3 m, with a window at z = 0 when asked for */
const createWorld = (isWalled: boolean = false, holes: Hole[] = []): TongueWorld => ({
	scale: 1,
	ground: () => 0,
	isClear: (from, to): boolean => {
		if (!isWalled || (from.x - 4) * (to.x - 4) >= 0) {
			return true;
		}

		return from.feet + (to.feet - from.feet) * (4 - from.x) / (to.x - from.x) > 3;
	},
	isFloorBetween: () => false,
	holes,
	street: {scale: 1, allows: () => true, push: (from, x, z) => ({x, z}), canSee: () => true}
});

const window: Hole = {a: {x: 3, z: 0, feet: 0}, hole: {x: 4, z: 0, feet: 0.9}, b: {x: 5, z: 0, feet: 0}};

const createGame = (x: number, z: number = 0): Infection => {
	const game = createInfection({x: 0, z: 0});
	game.humans.push(createHuman({x, z}, 0, () => 0.5));
	game.total = 1;

	return game;
};

const play = (tongue: Tongue, game: Infection, world: TongueWorld, seconds: number, from: Tongued = me): string[] => {
	const events: string[] = [];

	for (let t = 0; t < seconds; t += 0.05) {
		const event = updateTongue(tongue, game, from, world, 0.05, () => 0.5);
		event && events.push(event.kind);
	}

	return events;
};

describe('the tongue', () => {
	test('reaches so far and no farther, and only ahead', () => {
		expect(findPrey(createGame(8.5), me, createWorld())).not.toBeNull();
		expect(findPrey(createGame(10), me, createWorld())).toBeNull();
		expect(findPrey(createGame(-5), me, createWorld())).toBeNull();
		expect(findPrey(createGame(2, 5), me, createWorld())).toBeNull();
	});

	test('takes none in a hiding place, nor through a floor', () => {
		const game = createGame(5);
		expect(findPrey(game, me, {...createWorld(), isFloorBetween: () => true})).toBeNull();
		game.humans[0].held = 'hidden';
		expect(findPrey(game, me, createWorld())).toBeNull();
	});

	test('drags one in, who is then bitten and turns', () => {
		const game = createGame(7);
		const tongue = createTongue();
		expect(shoot(tongue, game, me, createWorld())).toBe(game.humans[0]);
		expect(play(tongue, game, createWorld(), 2)).toEqual(['stick', 'pull', 'bitten']);
		expect(game.humans).toHaveLength(0);
		expect(game.turned).toHaveLength(1);
		expect(game.turned[0].x).toBeCloseTo(0.9, 1);
		expect(tongue.phase).toBe('idle');
	});

	test('rests before the next shot', () => {
		const game = createGame(7);
		game.humans.push(createHuman({x: 6, z: 1}, 1, () => 0.5));
		const tongue = createTongue();
		shoot(tongue, game, me, createWorld());
		play(tongue, game, createWorld(), 2);
		expect(shoot(tongue, game, me, createWorld())).toBeNull();
		play(tongue, game, createWorld(), 2.1);
		expect(shoot(tongue, game, me, createWorld())).not.toBeNull();
	});

	test('a wall stops it, a broken window lets it through', () => {
		expect(findPrey(createGame(6), me, createWorld(true))).toBeNull();
		const game = createGame(6);
		const world = createWorld(true, [window]);
		const tongue = createTongue();
		expect(shoot(tongue, game, me, world)).not.toBeNull();
		expect(tongue.via).toHaveLength(1);
		expect(play(tongue, game, world, 2)).toContain('bitten');
	});

	test('from a roof it takes one in the street, who then comes down', () => {
		const roof: Tongued = {x: 0, z: 0, feet: 6, yaw: 0};
		const game = createGame(4);
		const tongue = createTongue();
		expect(shoot(tongue, game, roof, createWorld())).not.toBeNull();
		play(tongue, game, createWorld(), 2, roof);
		expect(game.turned[0].y).toBe(6);
		expect(game.turned[0].trail.points[1]).toEqual({x: 4, z: 0, feet: 0});
	});

	test('let go of, they run', () => {
		const game = createGame(7);
		const tongue = createTongue();
		shoot(tongue, game, me, createWorld());
		letGo(tongue);
		expect(game.humans[0].held).toBeUndefined();
		expect(game.humans[0].mood).toBe('flee');
	});
});
