import {drawOpening, isInTriangles, OpeningReach, OpeningSize} from "./openingPicture";

/** 1 m wide and 20 m long */
const strip = new Float32Array([10, 10, 10, 30, 11, 10, 11, 10, 10, 30, 11, 30]);

it('is full above a ditch, fades out beside it, and is empty where there is none', () => {
	const pixels = new Uint8Array(OpeningSize ** 2);
	const at = (x: number, z: number): number => pixels[Math.round(x * 4 - 0.5) * OpeningSize + Math.round(z * 4 - 0.5)];

	expect(drawOpening(pixels, strip, 0, 0)).toBe(true);
	expect(at(10.4, 20.1)).toBe(255);
	expect(at(11.125, 20.1)).toBeCloseTo(255 * 0.75, -1);
	expect(at(12, 20.1)).toBe(0);
	expect(at(10.4, 31)).toBe(0);
});

it('says when nothing of it is in the picture', () => {
	const pixels = new Uint8Array(OpeningSize ** 2);

	expect(drawOpening(pixels, strip, OpeningReach * 2, 0)).toBe(false);
	expect(pixels.some(value => value > 0)).toBe(false);
});

it('knows who stands over it', () => {
	expect(isInTriangles(strip, 10.5, 20)).toBe(true);
	expect(isInTriangles(strip, 10.02, 29.9)).toBe(true);
	expect(isInTriangles(strip, 11.2, 20)).toBe(false);
	expect(isInTriangles(strip, 10.5, 30.2)).toBe(false);
});
