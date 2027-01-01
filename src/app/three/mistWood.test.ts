import {getMistWood, MistPlaces} from "~/app/three/mistWood";

/** What `getForestRoom` of mapmoor gives on open land, near a wood and far from it */
const Open = -1.25;
/** A wood that begins so many meters to the east */
const woodFrom = (meters: number) => (dx: number): number => dx > meters ? Math.min(16, dx - meters) : Open;
const Steps = Array.from({length: 201}, (_, i) => getMistWood(woodFrom(40 - i * 0.2)));

it('leaves the puffs in the open as they are', () => {
	for (const room of [(): number => Open, (): number => 0, woodFrom(30)]) {
		expect(getMistWood(room)).toEqual({share: 1, low: 0});
	}
});

it('has none in a wood, at its edge, or where a puff would reach into the crowns', () => {
	expect(getMistWood(() => 16).share).toBe(0);
	expect(getMistWood(woodFrom(0)).share).toBe(0);
	expect(getMistWood(woodFrom(5)).share).toBe(0);
});

it('lays them down before a wood and does not take them away yet', () => {
	expect(getMistWood(woodFrom(20))).toEqual({share: 1, low: 1});
	expect(getMistWood(woodFrom(12))).toEqual({share: 1, low: 1});
});

it('changes little by little as they drift towards the trees', () => {
	for (const key of ['share', 'low'] as const) {
		const steps = Steps.slice(1).map((now, i) => key === 'share' ? Steps[i][key] - now[key] : now[key] - Steps[i][key]);

		expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
		// the wind takes a second for a meter
		expect(Math.max(...steps)).toBeLessThan(0.2);
	}
});

it('asks often enough to find a narrow strip of trees from any side, and not too often', () => {
	for (let turn = 0; turn < 32; turn++) {
		const [c, s] = [Math.cos(turn / 32 * Math.PI), Math.sin(turn / 32 * Math.PI)];
		const strip = (dx: number, dz: number): number => Math.max(Open, 5 - Math.abs(dx * c + dz * s - 3));

		expect(getMistWood(strip).share).toBeLessThan(0.05);
	}

	expect(MistPlaces.inner.length + MistPlaces.outer.length).toBeLessThanOrEqual(29);
});
