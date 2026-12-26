import Crowd, {Town} from "./Crowd";

const home = {x: 0, z: 0, halfX: 4, halfZ: 4, residents: Array.from({length: 40}, (_, i) => ({id: `1:0:${i}`}))};
const town = {allows: () => true, count: () => 40, getHomes: () => [home], isHomesOnly: () => true} as unknown as Town;

test('somebody going home walks in and does not come out again', () => {
	const crowd = new Crowd(4, Math.random, town);
	const out = (): number => crowd.walkers.filter(walker => walker.resident).length;
	crowd.update(0, 0, 1, 0.1);
	expect(out()).toBeGreaterThan(0);

	for (let i = 0; i < 300; i++) {
		crowd.update(0, 0, 1, 0.1, undefined, () => true);
	}

	expect(out()).toBe(0);
});

test('one who shows an arm stands still, faces the player, and then walks away', () => {
	const crowd = new Crowd(4, () => 0.5, {allows: () => true, count: () => 40} as unknown as Town);
	crowd.update(0, 0, 1, 0.05);
	const walker = crowd.walkers[0];
	Object.assign(walker, {x: 2, z: 0, heading: 0, walking: true, showing: 2});

	for (let i = 0; i < 30; i++) {
		crowd.update(0, 0, 1, 0.05);
	}

	expect([walker.x, walker.z]).toEqual([2, 0]);
	expect(Math.sin(walker.heading)).toBeCloseTo(-1);

	for (let i = 0; i < 40; i++) {
		crowd.update(0, 0, 1, 0.05);
	}

	expect(walker.x).toBeGreaterThan(2.5);
});

test('at the edge of town one turns round in steps, not in an instant', () => {
	const strip = {allows: (x: number) => Math.abs(x) < 6, count: () => 40} as unknown as Town;
	const crowd = new Crowd(4, () => 0.5, strip);
	crowd.update(0, 0, 1, 0.05);
	const walker = crowd.walkers[0];
	Object.assign(walker, {x: 0, z: 0, heading: Math.PI / 2, walking: true, hidden: false});
	let most = 0;

	for (let i = 0; i < 200 && crowd.walkers[0] === walker; i++) {
		const before = walker.heading;
		crowd.update(0, 0, 1, 0.05);
		most = Math.max(most, Math.abs(walker.heading - before));
	}

	expect(most).toBeGreaterThan(0.1);
	expect(most).toBeLessThan(0.3);
	expect(Math.abs(walker.x)).toBeLessThan(6);
});
