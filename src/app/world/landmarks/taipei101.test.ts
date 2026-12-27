import {decrypt, isOnSite, stand, Tower} from "~/app/world/landmarks/taipei101";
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
