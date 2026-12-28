import {asHome, isInTaiwan} from "./home";
import MathUtils from "../math/MathUtils";

const at = (lat: number, lon: number): {x: number; z: number} => {
	const {x, y} = MathUtils.degrees2meters(lat, lon);
	return {x, z: y};
};
const start = {lat: 24.9137, lon: 121.1457};

describe('home', () => {
	it('keeps a home in Taiwan and on its islands', () => {
		for (const [lat, lon] of [[22.63, 120.3], [24.43, 118.32], [26.16, 119.95], [22.05, 121.55], [20.7, 116.72]]) {
			expect(asHome(at(lat, lon), start)).toEqual(at(lat, lon));
		}
	});

	it('keeps a home around Mount Fuji', () => {
		expect(asHome(at(35.51, 138.76), start)).toEqual(at(35.51, 138.76));
	});

	it('puts a saved home outside Taiwan back to the start', () => {
		for (const place of [at(31.23, 121.47), at(40.76494, -73.9786), {x: 0, z: 0}]) {
			expect(isInTaiwan(place)).toBe(false);
			expect(asHome(place, start)).toEqual(at(start.lat, start.lon));
		}
	});
});
