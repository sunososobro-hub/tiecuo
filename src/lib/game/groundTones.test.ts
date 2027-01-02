import {getRainDamp, getRegionTone, getSeenLight, getShoreDamp, readTones, ToneFacts, ToneKinds, ToneRegion, Tones} from "./groundTones";

const facts = (rain: number | null, light: number = 1, weight: number = 1): ToneFacts => ({getYearlyRain: () => rain, getHarbourLight: () => ({light, weight})});

describe('the tones of the ground (#1395)', () => {
	it('leaves every color alone with nothing but the line for all of Taiwan', () => {
		const everywhere = Tones.regions.filter(({places}) => !places);

		expect(everywhere).toHaveLength(1);

		for (const kind of ToneKinds) {
			expect(getRegionTone(everywhere, kind, 24, 121)).toEqual({light: 1, warm: 0, damp: 1});
		}
	});

	it('has sensible numbers in config.json', () => {
		const {walls, rain, seen, shore, regions} = Tones;

		expect(Math.hypot(...walls.sunSide)).toBeCloseTo(1, 3);

		for (const {damp, strength} of [walls.sea, walls.quay, walls.retaining, walls.ditch]) {
			expect([damp, strength].every(v => v >= 0 && v <= 1)).toBe(true);
		}

		for (const {least, most, strength} of [rain, seen]) {
			expect(least > 0.3 && least <= 1 && most >= 1 && most < 1.9 && strength >= 0 && strength <= 2).toBe(true);
		}

		expect(shore.reach).toBeGreaterThan(0);

		for (const {name, places, fade, concrete} of regions) {
			expect(name).toBeTruthy();
			expect(Object.values(concrete).every(Number.isFinite)).toBe(true);

			for (const [lat, lon, reach] of places ?? []) {
				expect(lat > 21 && lat < 27 && lon > 117 && lon < 123 && reach > 0).toBe(true);
			}

			// narrower than that one would see it from one picture to the next
			expect(places ? fade : 1).toBeGreaterThanOrEqual(0.5);
		}
	});

	it('ends a region little by little', () => {
		const regions: ToneRegion[] = [{name: 'all'}, {name: 'island', places: [[22.66, 121.49, 5]], fade: 2, concrete: {light: 0.8, warm: 0.5, damp: 1.2}}];
		const at = (kilometres: number): number => getRegionTone(regions, 'concrete', 22.66 + kilometres / 111.32, 121.49).light;

		expect(getRegionTone(regions, 'concrete', 22.66, 121.49)).toEqual({light: 0.8, warm: 0.5, damp: 1.2});
		expect(at(4.9)).toBeCloseTo(0.8, 5);
		expect(at(6)).toBeCloseTo(0.9, 2);
		expect(at(7.1)).toBe(1);

		for (let i = 0; i < 1000; i++) {
			// ten meters on, less than the eye tells apart
			expect(Math.abs(at(i * 0.01) - at((i + 1) * 0.01))).toBeLessThan(0.004);
		}
	});

	it('makes a rainy place damper, within its limits, and one nobody knows of as usual', () => {
		const damp = (rain: number | null): number => getRainDamp(Tones, facts(rain), 0, 0);

		expect(damp(3600)).toBeGreaterThan(damp(2000));
		expect(damp(2000)).toBeGreaterThan(damp(1000));
		expect(damp(99999)).toBe(Tones.rain.most);
		expect(damp(1)).toBe(Tones.rain.least);
		expect(damp(null)).toBe(1);
	});

	it('follows the satellite only within its limits, and only where that saw something', () => {
		const seen = (light: number, weight?: number): number => getSeenLight(Tones, facts(0, light, weight), 0, 0);

		expect(seen(1)).toBe(1);
		expect(seen(1.2)).toBeGreaterThan(1);
		expect(seen(0.05)).toBe(Tones.seen.least);
		expect(seen(9)).toBe(Tones.seen.most);
		expect(seen(9, 0)).toBe(1);
	});

	it('is damper at the sea, and where no sea is known it is not', () => {
		expect(getShoreDamp(Tones, 0)).toBeCloseTo(1 + Tones.shore.add, 6);
		expect(getShoreDamp(Tones, Infinity)).toBe(1);
	});

	it('can have each layer switched off', () => {
		const off = readTones({rain: {on: false}, shore: {on: false}, seen: {on: false}});

		expect(off.rain.usual).toBeGreaterThan(0);
		expect([getRainDamp(off, facts(9000), 0, 0), getShoreDamp(off, 0), getSeenLight(off, facts(0, 3), 0, 0)]).toEqual([1, 1, 1]);
		expect(readTones(undefined).on).toBe(false);
	});
});
