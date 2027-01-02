import {FeetWatch, OwnSteps, Rolling, WheelWatch} from "./treads";

const Here = {x: 0, z: 0};

const createMan = (x: number, feet: [boolean, boolean]): PartmoorMan => ({
	x, y: 5, z: 0, scale: 2, speed: 0,
	feet: feet.map((down, i) => ({down, x: x / 2, z: i * 0.2, turn: 0, sole: 0}))
}) as unknown as PartmoorMan;

describe('feet', () => {
	test('a foot that comes down is told once, where it stands, as a sole and a heel', () => {
		const watch = new FeetWatch();
		const man = createMan(4, [true, false]);

		expect(watch.look([man], Here, 10)).toEqual([]);
		man.feet[1].down = true;

		const treads = watch.look([man], Here, 10);
		const [sole, heel] = treads;

		expect(treads).toHaveLength(2);
		expect([sole.x, sole.y]).toEqual([4, 5]);
		// along the way it points, heel behind, in map units
		expect(sole.z).toBeGreaterThan(heel.z);
		expect(heel.z).toBeCloseTo((0.2 + 0.12 - 0.1) * 2);
		expect(sole.width).toBeGreaterThan(heel.width);
		expect(watch.look([man], Here, 10)).toEqual([]);

		man.feet[1].down = false;
		watch.look([man], Here, 10);
		man.feet[1].down = true;
		expect(watch.look([man], Here, 10)).toHaveLength(2);
	});

	test('whoever comes into the picture stands already, and the far ones are left out', () => {
		const watch = new FeetWatch();
		const far = createMan(30, [false, false]);

		expect(watch.look([createMan(0, [true, true]), far], Here, 10)).toEqual([]);
		far.feet[0].down = true;
		expect(watch.look([far], Here, 10)).toEqual([]);
	});

	test('runners tread harder', () => {
		const press = (speed: number): number => {
			const watch = new FeetWatch();
			const man = createMan(0, [false, false]);

			watch.look([man], Here, 10);
			man.feet[0].down = true;
			(man as {speed: number}).speed = speed;

			return watch.look([man], Here, 10)[0].press;
		};

		expect(press(0)).toBe(1);
		expect(press(6)).toBeCloseTo(1.5);
		expect(press(50)).toBe(press(6));
	});
});

describe('the steps of the player without a body', () => {
	test('left and right in turns, only at a footfall, along the way one goes', () => {
		const own = new OwnSteps();
		const steps = Array.from({length: 40}, (_, i) => own.look({x: 0, z: i * 0.1, y: 1}, i % 10 === 9, 1 / 60, 1)).filter(step => step.length > 0);

		expect(steps).toHaveLength(4);
		expect(steps.map(([{x}]) => Math.sign(x))).toEqual([-1, 1, -1, 1]);
		expect(steps.every(([{yaw}]) => Math.abs(yaw) < 1e-6)).toBe(true);
		expect(steps[0][0].z).toBeGreaterThan(0.9);
	});

	test('a jump to another place is no step', () => {
		const own = new OwnSteps();

		own.look({x: 0, z: 0, y: 0}, false, 1 / 60, 1);
		expect(own.look({x: 500, z: 0, y: 0}, true, 1 / 60, 1)).toEqual([]);
	});
});

describe('wheels', () => {
	const create = (z: number, x = 0): Rolling => ({
		who: Here, x, z, y: 0, heading: 0, scale: 1, wheels: [{left: 1, ahead: 1.5, width: 0.2}, {left: -1, ahead: -1.5, width: 0.2}]
	});

	test('each draws one line without gaps, in pieces long enough to be worth a picture', () => {
		const watch = new WheelWatch();
		const pieces = Array.from({length: 61}, (_, i) => watch.look([create(i * 0.1)], Here, 50)).filter(treads => treads.length > 0);
		const left = pieces.map(([tread]) => tread);

		expect(pieces.length).toBeLessThanOrEqual(20);
		expect(left[0].from).toEqual([1, 1.5]);
		left.slice(1).forEach(({from}, i) => expect(from).toEqual([left[i].x, left[i].z]));
		expect(left[left.length - 1].z).toBeGreaterThan(7.1);
		expect(pieces.every(([, {x}]) => x === -1)).toBe(true);
	});

	test('standing leaves nothing, a jump no line across the map, and who was away starts anew', () => {
		const watch = new WheelWatch();

		watch.look([create(0)], Here, 50);
		expect(watch.look([create(0)], Here, 50)).toEqual([]);
		expect(watch.look([create(20)], Here, 50)).toEqual([]);
		expect(watch.look([create(20.5)], Here, 50)).toHaveLength(2);
		expect(watch.look([create(70)], Here, 50)).toEqual([]);
		expect(watch.look([create(21)], Here, 50)).toEqual([]);
	});
});
