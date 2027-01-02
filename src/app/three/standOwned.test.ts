import standOwned from './standOwned';
import ControlsSystem from '~/app/systems/ControlsSystem';
import TerrainSystem from '~/app/systems/TerrainSystem';

jest.mock('~/app/systems/ControlsSystem', () => ({__esModule: true, default: class {}}));
jest.mock('~/app/systems/TerrainSystem', () => ({__esModule: true, default: class {}}));

/** A hillside that rises `a` metres for each one to +x and `b` to +z */
const onHill = (a: number, b: number): any => {
	const height = (x: number, z: number): number => 100 + a * x + b * z;
	const systems = new Map<unknown, unknown>([
		[TerrainSystem, {terrainHeightProvider: {getHeightGlobalInterpolated: height}}],
		[ControlsSystem, {collision: {
			followDeck: (_: object, x: number, z: number): number => height(x, z),
			getWheelHeight: (x: number, z: number): number => height(x, z)
		}}]
	]);

	return {systemManager: {getSystem: (type: unknown) => systems.get(type)}};
};

const Lying = {angle: 1.32, lift: 0.15};

/** Degrees between the way the side of the motorcycle looks and straight out of the hillside */
function getGap(a: number, b: number, heading: number, side: 1 | -1): number {
	const owned = {pose: {x: 0, z: 0, heading, pitch: 0, lean: 0}, spec: {length: 2.1}, tip: {share: 1, side}} as any;
	const {slope, lean} = standOwned(onHill(a, b), owned, false, 1, Lying);
	// its left, +x, as three.js turns it: lean about z, slope about x, heading about y
	const [x, y] = [Math.cos(lean), Math.sin(lean)];
	const [up, along] = [y * Math.cos(slope), y * Math.sin(slope)];
	const left = [x * Math.cos(heading) + along * Math.sin(heading), up, -x * Math.sin(heading) + along * Math.cos(heading)];
	const out = [-a, 1, -b].map(value => value / Math.hypot(a, 1, b));

	return Math.acos(side * (left[0] * out[0] + left[1] * out[1] + left[2] * out[2])) * 180 / Math.PI;
}

test('on its side it lies on the slope, whichever way it points: no wheel is up in the air (#1408)', () => {
	// on its handlebar it does not lie quite flat
	const flat = getGap(0, 0, 0, 1);

	expect(flat).toBeCloseTo(90 - Lying.angle * 180 / Math.PI, 5);

	for (const [a, b] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0.5, -0.5]]) {
		for (const heading of [0, 1, 2.5, -1.2]) {
			for (const side of [1, -1] as const) {
				expect(getGap(a, b, heading, side)).toBeLessThan(flat + 12);
			}
		}
	}
});
