import {Land} from "~/app/three/landCover";
import getMapmoor from "~/lib/mapmoor";

test('`Land` has the numbers of the surfaces of mapmoor (mapmoor#82)', () => {
	const surface = getMapmoor().getSurface;

	expect([surface('grass'), surface('asphalt', 'road'), surface('concrete')]).toEqual([Land.Open, Land.Road, Land.Taken]);
	expect([Land.Open, Land.Road, Land.Built, Land.Taken].map(land => getMapmoor().mayStand('bankPlant', land))).toEqual([true, true, false, false]);
});

test('no clump of weeds hangs into a ditch', () => {
	const ditch = [{nodes: [{x: 0, y: 0}, {x: 100, y: 0}], descriptor: {width: 1}}];
	const clump = (z: number, scale: number = 0.2, instanceType: string = 'shrubbery'): {type: string; instanceType: string; x: number; z: number; scale: number} =>
		({type: 'instance', instanceType, x: 50, z, scale});
	// half of the water, the rim and half a clump: 0.5 + 0.3 + 0.74
	const things = [clump(1.5), clump(1.6), clump(1, 0.8), clump(1, 0.2, 'utilityPole')];

	const clear = (ditches: typeof ditch): typeof things => {
		const occupied = getMapmoor().createOccupied({scale: 1, sources: [getMapmoor().createDitchLines(ditches, 1)]});

		return getMapmoor().clearWeedClumps(things, (x, z, reach) => occupied.mayStand('weedClump', x, z, reach));
	};

	expect(clear(ditch)).toEqual(things.slice(1));
	expect(clear([])).toEqual(things);
});
