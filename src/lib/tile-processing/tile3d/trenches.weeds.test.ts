import {keepWeedsOffDitches} from "~/lib/tile-processing/tile3d/trenches";

const ditch = [{nodes: [{x: 0, y: 0}, {x: 100, y: 0}], descriptor: {width: 1}}] as unknown as Parameters<typeof keepWeedsOffDitches>[1];
const clump = (z: number, scale: number = 0.2, instanceType: string = 'shrubbery'): {type: string; instanceType: string; x: number; z: number; scale: number} =>
	({type: 'instance', instanceType, x: 50, z, scale});

test('no clump of weeds hangs into a ditch (mapmoor#82)', () => {
	// half of the water, the rim and half a clump: 0.5 + 0.3 + 0.74
	const things = [clump(1.5), clump(1.6), clump(1, 0.8), clump(1, 0.2, 'utilityPole')];

	expect(keepWeedsOffDitches(things, ditch, 1)).toEqual(things.slice(1));
	expect(keepWeedsOffDitches(things, [], 1)).toBe(things);
});
