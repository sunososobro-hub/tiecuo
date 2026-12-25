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
