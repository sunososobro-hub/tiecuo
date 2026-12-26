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

	it('leaves the one it fells lying there, facing the shot', () => {
		const outbreak = new Outbreak(1);
		const target = createDead(0, 10, 0, 0);
		outbreak.herd = [target];

		expect(outbreak.strike(target, 'pistol', 0, 0, 1)).toBe(true);
		expect(outbreak.herd).toHaveLength(0);
		expect(outbreak.fallen).toHaveLength(1);
		expect(Math.cos(outbreak.fallen[0].heading)).toBeCloseTo(-1);
	});
});
