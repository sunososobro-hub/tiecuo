import type {ShutterPlace} from "../../../../mapmoor/buildings";
import {WallRoom} from "~/lib/tile-processing/tile3d/wallAddons";
import {chooseShutters, ColorTurn, fitShutter, isShutter, ShutterColors, ShutterSize} from "~/lib/tile-processing/tile3d/wallShutters";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";

const Scale = 1.1;
const painted = (more: Partial<ShutterPlace> = {}): ShutterPlace => ({
	piece: 0, x: 10, y: 5.088, z: 20, rotation: 1, width: 3.6, height: 3.22, rise: 0, color: ShutterColors[2], out: 1.2, lift: 0.08, isCrossed: false, ...more
});
const houses = [{id: [7, 0] as const, isHome: true}];

test('covers the whole painted one and stands on the ground', () => {
	const [{kind, x, y, z, wider, higher}] = chooseShutters([painted()], houses, new WallRoom(Scale));

	expect([kind, x, z]).toEqual(['shutter', 10, 20]);
	expect(y).toBeCloseTo(5, 5);
	expect(ShutterSize.half * wider).toBeGreaterThan(1.8);
	expect(ShutterSize.half * wider).toBeLessThan(1.9);
	expect(y + ShutterSize.height * higher * Scale).toBeCloseTo(5.088 + 3.22 * Scale, 5);
});

test('the color is in whole rounds of the turn: which way it looks is the same', () => {
	ShutterColors.forEach((color, i) => {
		for (const rotation of [-Math.PI, -1, 0, 3.1, Math.PI]) {
			const [fitting] = chooseShutters([painted({color, rotation})], houses, new WallRoom(Scale));

			// As the shader reads it, in the precision it has there
			expect(Math.round(Math.fround(fitting.rotation) / ColorTurn) + 0).toBe(i);
			expect(Math.cos(fitting.rotation)).toBeCloseTo(Math.cos(rotation), 5);
			expect(Math.sin(fitting.rotation)).toBeCloseTo(Math.sin(rotation), 5);
		}
	});
});

test('the painted one stays where the model has no place', () => {
	expect(fitShutter(painted({isCrossed: true}))).toBe('behind a sign');
	expect(fitShutter(painted({out: 0.2}))).toBe('against another wall');
	expect(fitShutter(painted({rise: 0.4}))).toBe('on a slope');
	expect(fitShutter(painted({lift: 1}))).toBe('not on the ground');
	expect(fitShutter(painted({lift: -1}))).toBe('not on the ground');
	expect(fitShutter(painted({height: 6}))).toBe('not its size');
	expect(fitShutter(painted({width: 1}))).toBe('not its size');
	expect(fitShutter(painted({color: 0x123456}))).toBe('not its size');
	expect(chooseShutters([painted({isCrossed: true})], houses, new WallRoom(Scale))).toEqual([]);
});

test('takes its part of the wall', () => {
	const room = new WallRoom(Scale);

	chooseShutters([painted()], houses, room);

	expect(room.isFree({piece: 0, x: 10, y: 8, z: 20, rotation: 1}, [0.5, 0.5, 0, 0.5])).toBe(false);
	expect(room.isFree({piece: 0, x: 10, y: 9, z: 20, rotation: 1}, [0.5, 0.5, 0, 0.5])).toBe(true);
});

test('a roof of sheet metal is no shutter, nor a wall in its color', () => {
	expect(isShutter(ExtrudedTextures.RoofMetal, ShutterColors[0])).toBe(true);
	expect(isShutter(ExtrudedTextures.RoofMetal, 0x4F7FA8)).toBe(false);
	expect(isShutter(ExtrudedTextures.FacadePlasterWall, ShutterColors[0])).toBe(false);
});
