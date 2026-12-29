import {decrypt, fitPodium, isOnSite, Podium, stand, Tower} from "~/app/world/landmarks/taipei101";
import MathUtils from "~/lib/math/MathUtils";

// Made-up keys and shapes only: the real model is never in a test

it('reads what was encrypted with the key: IV, then data and tag', async () => {
	const {webcrypto} = require('crypto');
	(globalThis as any).crypto ??= webcrypto;
	const key = webcrypto.getRandomValues(new Uint8Array(32));
	const iv = webcrypto.getRandomValues(new Uint8Array(12));
	const aes = await (webcrypto.subtle as any).importKey('raw', key, 'AES-GCM', false, ['encrypt']);
	const sealed = await (webcrypto.subtle as any).encrypt({name: 'AES-GCM', iv}, aes, new Uint8Array([1, 2, 3]));
	const file = new Uint8Array(Buffer.concat([iv, new Uint8Array(sealed)])).buffer;

	expect(Array.from(new Uint8Array(await decrypt(file, Buffer.from(key).toString('base64'))))).toEqual([1, 2, 3]);
});

it('stands the spire on the origin with the podium to the west', () => {
	// a spire at (5, 500, 7), a podium reaching 100 m towards +X of the file, which is east
	const file = new Float32Array([5, 500, 7, 5, -2, 7, 105, -2, 7, -25, -2, 7]);
	const {position} = stand(file, new Float32Array(12));

	expect([position[0], position[1], position[2]].map(v => Math.round(v) + 0)).toEqual([0, 502, 0]);
	// the far end of the podium: west, so z (east) is negative
	expect([position[6], position[8]].map(v => Math.round(v) + 0)).toEqual([0, -100]);
});

it('knows the site', () => {
	const at = (lat: number, lon: number): boolean => {
		const {x, y} = MathUtils.degrees2meters(lat, lon);

		return isOnSite(x, y);
	};

	expect(at(Tower.lat, Tower.lon)).toBe(true);
	expect(at(25.0325, Tower.lon)).toBe(false);
});

it('keeps the podium of Taipei 101 off the roads (#509)', () => {
	// x north, z east: a wall of the tower, one of the podium at its far side, the podium's back wall, and the roof of a canopy
	const quad = (...c: number[]): number[] => c;
	const position = new Float32Array([
		...quad(-34, 0, -34, 34, 0, -34, 34, 60, -34),
		...quad(-68, 0, -116, 68, 0, -116, 68, 30, -116),
		...quad(-68, 0, -33, 68, 0, -33, 68, 30, -33),
		...quad(-5, 6, -123, 5, 6, -123, 5, 6, -116)
	]);
	const normal = new Float32Array(position.length).fill(0).map((_, i) => i % 3 === 2 ? -1 : 0);
	const standing = {position, normal};

	fitPodium(standing, Uint32Array.from({length: 12}, (_, i) => i));

	const at = (i: number): number[] => Array.from(standing.position.slice(i * 3, i * 3 + 3)).map(v => Math.round(v * 10) / 10);

	expect([at(0), at(1), at(2)]).toEqual([[-34, 0, -34], [34, 0, -34], [34, 60, -34]]);
	expect([at(3), at(4)]).toEqual([[Podium.south, 0, Podium.west], [Podium.north, 0, Podium.west]]);
	expect([at(6)[0], at(7)[0]]).toEqual([Podium.south, Podium.north]);
	expect(standing.normal[3 * 3 + 2]).toBeCloseTo(-1);

	// The east edge of Shifu Road is 121 m west of the spire, the north edge of Xinyi Road 69 m south of it (map of 2026-12-25)
	for (let i = 0; i < 12; i++) {
		expect(at(i)[2]).toBeGreaterThan(-105);
		expect(at(i)[0]).toBeGreaterThan(-45);
	}
});
