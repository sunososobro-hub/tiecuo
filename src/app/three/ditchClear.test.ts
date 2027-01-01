import getDitches from "~/app/three/ditchClear";
import {drawLand, finish, Land} from "~/app/three/landCover";
import {DitchFlag} from "~/lib/tile-processing/tile3d/shoreNumbers";
import {ProjectedTextures as T} from "~/lib/tile-processing/tile3d/textures";
import Config from "~/app/Config";

/** One triangle of a square from (10, 10) to (20, 20), as a flat strip of water or of a ditch */
const piece = (id: number, v: number): Parameters<typeof getDitches>[1][number] => ({
	position: new Float32Array([10, 0, 10, 20, 0, 10, 10, 0, 20]),
	uv: new Float32Array([-0.3, v, 0.5, v, 0.5, v]),
	normalId: new Uint8Array([0, 0, 0, id, 0, 0, 0, id, 0, 0, 0, id])
});
/** Of the rim of a trench, outside of its opening: `RimBeyond` of mapmoor */
const RimBeyond = 0.15;
const trench = new Float32Array([100, 100, 110, 100, 100, 110]);

describe('DitchClear (mapmoor#82)', () => {
	test('is nothing without a ditch: other water and other ground do not count', () => {
		expect(getDitches(null, [piece(T.Shore, 0.5), piece(T.Grass, DitchFlag)], 1)).toBeNull();
	});

	test('keeps off a trench by the reach of a blade and the rim beyond its opening', () => {
		const ditches = getDitches(trench, [], 1);

		expect(ditches.isNear(102, 102, 0.3)).toBe(true);
		expect(ditches.isNear(105, 100 - RimBeyond - 0.29, 0.3)).toBe(true);
		expect(ditches.isNear(105, 100 - RimBeyond - 0.31, 0.3)).toBe(false);
		expect(ditches.isNear(300, 300, 0.3)).toBe(false);
	});

	test('keeps off the whole flat strip, its rim too', () => {
		const ditches = getDitches(null, [piece(T.Shore, DitchFlag)], 1);

		expect(ditches.isNear(11, 11, 0.3)).toBe(true);
		expect(ditches.isNear(15, 9.8, 0.3)).toBe(true);
		expect(ditches.isNear(15, 9.6, 0.3)).toBe(false);
	});

	test('nothing of the banks grows there', () => {
		const ditches = getDitches(trench, [], 1);
		const cells = finish(drawLand(new Float32Array(), [], ditches));
		const size = Config.TileSize / 1024;
		const at = (x: number, z: number): number => cells[Math.floor(x / size) * 1024 + Math.floor(z / size)];

		expect(at(103, 103)).toBe(Land.Taken);
		expect(at(105, 99.5)).toBe(Land.Taken);
		expect(at(105, 97)).toBe(Land.Open);
	});
});
