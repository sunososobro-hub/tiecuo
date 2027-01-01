import * as fs from 'fs';
import * as path from 'path';
import {getTempleCenter, getTemplePlaces, getTempleStep, getTempleWalls, levelForTemple, TempleConfig} from "./temple";

const Four = ['puxian', 'guanyin', 'dizang', 'wenshu'];

describe('the temple of the island', () => {
	it('lies on level ground, and leaves the land far from it', () => {
		const center = getTempleCenter();

		expect(levelForTemple(center.x, center.z, 9)).toBeCloseTo(TempleConfig.site.level);
		expect(levelForTemple(center.x + 500, center.z, 9)).toBe(9);
	});

	it('has a floor in the hall, steps before it, and floors in the wings', () => {
		expect(getTempleStep(0, 0)).toBeCloseTo(0.3888);
		expect(getTempleStep(0, 4)).toBeCloseTo(0.259);
		expect(getTempleStep(0, 4.2)).toBeCloseTo(0.13);
		expect(getTempleStep(-7.6, 5.3)).toBeCloseTo(0.29);
		expect(getTempleStep(0, 8)).toBeNull();
		expect(getTempleStep(30, 0)).toBeNull();
	});

	it('places only what it has', () => {
		for (const {item} of TempleConfig.place) {
			expect(TempleConfig.files[item]).toBeDefined();
		}

		expect(getTempleWalls(0, 1).length % 18).toBe(0);
	});

	it('shows each of the four once, as pictures or as statues by the setting alone', () => {
		for (const [statues, name] of [['standee', (one: string) => one], ['model', (one: string) => `${one}Statue`]] as const) {
			const items = getTemplePlaces(statues).map(({item}) => item);

			expect(Four.map(one => items.filter(item => item === name(one)).length)).toEqual([1, 1, 1, 1]);
		}
	});

	it('stands the four in one row, apart, inside the hall, with their eyes about level', () => {
		// the eyes in the pictures, pixels from the top of 640
		const eyes: Record<string, number> = {puxian: 87, guanyin: 117, dizang: 130, wenshu: 127};
		const places = getTemplePlaces('standee');
		const row = Four.map(name => {
			const {at} = places.find(({item}) => item === name);
			const [width, height] = TempleConfig.files[name].size;

			return {left: at[0] - width / 2, right: at[0] + width / 2, z: at[2], eye: at[1] + height * (1 - eyes[name] / 640)};
		});

		row.slice(1).forEach((one, i) => expect(one.left).toBeGreaterThan(row[i].right));
		expect(row[0].left).toBeGreaterThan(TempleConfig.hall.x0);
		expect(row[3].right).toBeLessThan(TempleConfig.hall.x1);
		expect(Math.max(...row.map(one => one.z)) - Math.min(...row.map(one => one.z))).toBeLessThan(0.1);
		// #1033: within 0.5 m at the old size, which is 0.21 at this one
		expect(Math.max(...row.map(one => one.eye)) - Math.min(...row.map(one => one.eye))).toBeLessThan(0.23);
	});

	it('has a bundled glb for every model it puts down', () => {
		const resources = path.join(__dirname, '../../resources');
		const models = JSON.parse(fs.readFileSync(path.join(resources, 'models.json'), 'utf8')).models;

		for (const {item} of TempleConfig.place) {
			const {slot} = TempleConfig.files[item];

			if (slot) {
				expect(fs.existsSync(path.join(resources, models[slot].local))).toBe(true);
			}
		}
	});
});
