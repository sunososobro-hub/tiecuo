import isOnCutWall from "~/app/world/fittings/isOnCutWall";
import type {Vertex} from "~/app/world/interiors/openBuilding";
import cutAway, {Side} from "~/lib/game/cutAway";

const Scale = 1.1;
/** A wall of 12 x 9.9 m on z = 0 that looks to +z, turned round the corner at 0, 0, and the one behind it */
const build = (turn: number): Float32Array => new Float32Array([0, -8].flatMap(z => (
	[[0, 0], [12, 0], [12, 9.9], [0, 0], [12, 9.9], [0, 9.9]].flatMap(([x, y]) => [
		(x * Math.cos(turn) + z * Math.sin(turn)) * Scale, y * Scale, (z * Math.cos(turn) - x * Math.sin(turn)) * Scale
	])
)));
const toVertices = (corners: Float32Array): Vertex[] => Array.from({length: corners.length / 3}, (_, i) => (
	{position: Array.from(corners.subarray(i * 3, i * 3 + 3))} as Vertex
));
/** As a shop of 4 m in height takes it out of the whole ground floor */
const shop: Side[] = [[0, -1, 0, 4 * Scale]];

test('the floors over a shop keep what hangs on them, the ground floor does not', () => {
	for (const turn of [0, 1, 2.5]) {
		const whole = toVertices(build(turn));
		const left = toVertices(cutAway(build(turn), 3, shop));
		const at = (kind: string, x: number, y: number): any => ({
			kind, x: x * Math.cos(turn) * Scale, y: y * Scale, z: -x * Math.sin(turn) * Scale, rotation: turn, wider: 0.9, higher: 1
		});

		for (const kind of ['windowWide', 'windowWideCaged', 'coolerSplit', 'balcony']) {
			expect([kind, isOnCutWall(at(kind, 4, 6.6), left, Scale)]).toEqual([kind, true]);
			expect([kind, isOnCutWall(at(kind, 4, 0.9), whole, Scale)]).toEqual([kind, true]);
			expect([kind, isOnCutWall(at(kind, 4, 0.9), left, Scale)]).toEqual([kind, false]);
		}

		// half over the edge of what was cut, over the end of the wall, and a pipe that came down to the ground
		expect(isOnCutWall(at('balcony', 4, 3.3), left, Scale)).toBe(false);
		expect(isOnCutWall(at('windowWide', 0.5, 6.6), left, Scale)).toBe(false);
		expect(isOnCutWall(at('pipe', 4, 6.6), left, Scale)).toBe(false);
	}
});

test('nothing is left of a building that is gone', () => {
	expect(isOnCutWall({kind: 'windowWide', x: 4, y: 7, z: 0, rotation: 0, wider: 1, higher: 1}, [], Scale)).toBe(false);
});
