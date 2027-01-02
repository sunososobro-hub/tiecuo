import isBehindHouse, {readHouseBoxes} from "~/app/world/fittings/isBehindHouse";
import {getHouseHeight, HouseRecipes} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

const Scale = 1.1;
const Height = getHouseHeight(HouseRecipes[2]) * Scale;

// A townhouse of the next tile, 4.5 m wide and 12 m deep, its front in the middle of 1000, 500; the block of this tile is 5 cm smaller all round
test.each([0, 1, 2.5])('what hangs on a block inside of a townhouse is not drawn, turned by %s', turn => {
	const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
	const tile = {
		position: {x: 900, z: 400}, instanceBuffers: new Map([
			['house2', {rawLOD0: new Float32Array([100, 0, 100, Scale, turn])}], ['bench', {rawLOD0: new Float32Array([100, 0, 100, Scale, turn])}]
		])
	} as any;
	const houses = readHouseBoxes(tile);
	/** Across the front to the right, and out of it, meters; `facing` is turned from the front */
	const at = (kind: string, across: number, out: number, y: number, facing: number): any => ({
		kind, x: 1000 + (across * cos + out * sin) * Scale, y: y * Scale, z: 500 + (out * cos - across * sin) * Scale, rotation: turn + facing, wider: 0.9
	});
	const isHidden = (...args: [string, number, number, number, number]): boolean => isBehindHouse(at(...args), houses, Scale);

	expect(houses).toHaveLength(1);

	// its side and its front
	for (const kind of ['windowWide', 'windowHalfCaged', 'balcony', 'coolerSplit', 'pipe', 'shutter']) {
		expect([kind, isHidden(kind, 2.2, -6, 4, Math.PI / 2), isHidden(kind, 0, -0.05, 4, 0)]).toEqual([kind, true, true]);
		// a block before it, and one beside it that looks the same way
		expect([kind, isHidden(kind, 2.3, -6, 4, Math.PI / 2), isHidden(kind, 5, -0.05, 4, 0)]).toEqual([kind, false, false]);
	}

	// over its roof there is only air, but a pipe comes down from there
	expect(isHidden('windowWide', 2.2, -6, Height / Scale + 0.5, Math.PI / 2)).toBe(false);
	expect(isHidden('pipe', 2.2, -6, Height / Scale + 0.5, Math.PI / 2)).toBe(true);
	expect([isHidden('tank', 0, -6, Height / Scale - 1, 0), isHidden('tank', 0, -6, Height / Scale + 1, 0)]).toEqual([true, false]);
});
