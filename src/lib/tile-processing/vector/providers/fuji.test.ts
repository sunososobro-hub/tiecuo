import {isFujiTile, isInFuji} from "./fuji";
import MathUtils from "../../../math/MathUtils";

const tile = (lat: number, lon: number, zoom: number): [number, number, number] => {
	const {x, y} = MathUtils.degrees2meters(lat, lon);
	const at = MathUtils.meters2tile(x, y, zoom);

	return [Math.floor(at.x), Math.floor(at.y), zoom];
};

describe('the part of Japan on the map', () => {
	it('holds Kawaguchiko and the top of Fuji, not Tokyo or Taiwan', () => {
		expect(isInFuji(35.51, 138.76)).toBe(true);
		expect(isInFuji(35.3606, 138.7274)).toBe(true);
		expect(isInFuji(35.68, 139.76)).toBe(false);
		expect(isFujiTile(...tile(35.51, 138.76, 16))).toBe(true);
		expect(isFujiTile(...tile(35.51, 138.76, 9))).toBe(true);
		expect(isFujiTile(...tile(24.9137, 121.1457, 16))).toBe(false);
		expect(isFujiTile(...tile(24.9137, 121.1457, 9))).toBe(false);
	});
});
