import {fromTemple, TempleConfig, TemplePose, toTemple} from "./temple";

describe('the temple of the island', () => {
	it('lies as the island does, its front to the south', () => {
		const front = fromTemple(0, 10);
		const right = fromTemple(10, 0);

		// of the map x is the north, z the east
		expect(front.x).toBeLessThan(TemplePose.x - 9);
		expect(front.z).toBeCloseTo(TemplePose.z);
		expect(right.z).toBeGreaterThan(TemplePose.z + 9);
		expect(toTemple(front.x, front.z).z).toBeCloseTo(10);
	});

	it('places only what it has', () => {
		for (const {item} of TempleConfig.place) {
			expect(TempleConfig.files[item]).toBeDefined();
		}
	});
});

test('the two raised on tables stand on them, not above them', () => {
	// the top of the altar table in its file
	const Top = 1.07;

	for (const item of ['dizang', 'wenshu']) {
		const statue = TempleConfig.place.find(place => place.item === item);
		const table = TempleConfig.place.find(({item: other, at}) => other === 'altarTable' && at[0] === statue.at[0] && at[2] === statue.at[2]);

		expect(table.at[1] + Top * table.scale * table.stretch).toBeCloseTo(statue.at[1], 1);
	}
});
