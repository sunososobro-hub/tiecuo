import Outbreak, {Around} from "./Outbreak";
import {createDead} from "../../../lib/game/dead";
import Crowd from "../people/Crowd";

const around = (over: Partial<Around> = {}): Around => ({
	x: 0, z: 0, scale: 1, seconds: 0.1, player: {moving: false, indoors: false}, night: false, light: null, day: 240,
	crowd: {walkers: []} as unknown as Crowd, isOut: () => true, allows: () => true, push: (x, z) => ({x, z}), ...over
});

describe('a shot in the street', () => {
	it('is walked to all the way by one that heard it and sees nothing', () => {
		const outbreak = new Outbreak(1, () => 0.5);
		// looking the other way
		outbreak.herd = [createDead(0, 40, 0, 0)];
		outbreak.noise(45, 0, 0);

		for (let i = 0; i < 600; i++) {
			outbreak.update(around({player: i < 5 ? around().player : null}));
		}

		expect(Math.hypot(outbreak.herd[0].x, outbreak.herd[0].z)).toBeLessThan(2);
	});

	it('brings some more, who come from farther off and go away with time; a bat does not', () => {
		const outbreak = new Outbreak(1);
		const fill = (): number => {
			outbreak.gather(around(), 4);
			return outbreak.herd.length;
		};

		expect(fill()).toBe(4);
		outbreak.noise(18, 0, 0);
		expect(fill()).toBe(4);
		outbreak.noise(80, 0, 0);
		expect(fill()).toBe(6);
		expect(outbreak.herd[5].goal).toMatchObject({x: 0, z: 0});

		outbreak.herd = [];
		outbreak.update(around({seconds: 100}));
		expect(fill()).toBe(4);
	});
});

test('those who are brought stand in front and come closer; after a clearing nobody else comes until the next day', () => {
	const outbreak = new Outbreak(1);
	const around = {x: 0, z: 0, scale: 1, allows: (): boolean => true};

	outbreak.gather(around as unknown as Around, 6);
	outbreak.herd = [];
	outbreak.isQuiet = true;
	outbreak.gather(around as unknown as Around, 6);
	expect(outbreak.herd).toHaveLength(0);

	// looking towards +z
	outbreak.bring(around, 5, Math.PI / 2);
	expect(outbreak.herd).toHaveLength(5);

	for (const {x, z, goal} of outbreak.herd) {
		expect(z).toBeGreaterThan(5);
		expect(Math.hypot(x, z)).toBeLessThan(15);
		expect(goal).toMatchObject({x: 0, z: 0});
	}

	outbreak.reset();
	outbreak.gather(around as unknown as Around, 6);
	expect(outbreak.herd).toHaveLength(6);
});

test('a group brought at once wears no look or tint twice, and none move as one (#406)', () => {
	let seed = 7;
	const outbreak = new Outbreak(6, () => (seed = (seed * 16807) % 2147483647) / 2147483647);

	outbreak.bring({x: 0, z: 0, scale: 1, allows: () => true}, 6, 0);

	expect(new Set(outbreak.herd.map(dead => dead.look)).size).toBe(6);
	expect(new Set(outbreak.herd.map(dead => dead.tint)).size).toBe(6);
	expect(new Set(outbreak.herd.map(dead => dead.phase)).size).toBeGreaterThan(1);
	expect(new Set(outbreak.herd.map(dead => dead.pace)).size).toBeGreaterThan(1);
	expect(new Set(outbreak.herd.map(dead => dead.tall)).size).toBeGreaterThan(1);
});
