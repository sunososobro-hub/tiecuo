import {getPictureBeside, isOnLandmarkSite, Landmarks, standAsDrawn, turnRight} from "~/app/world/landmarks/list";
import MathUtils from "~/lib/math/MathUtils";

// Made-up shapes only: the real models are never in a test

it('keeps a drawn model the right way round: +X east, +Z south', () => {
	// one point east of the middle, one point south of it
	const {position} = standAsDrawn(new Float32Array([10, 2, 0, 0, 0, 10]), new Float32Array(6));

	// x north, y up, z east
	expect(Array.from(position).map(v => v + 0)).toEqual([0, 2, 10, -10, 0, 0]);
});

it('takes pictures only from beside the model', () => {
	expect(getPictureBeside('tex/some_roof.webp')).toBe('landmarks-enc/tex/some_roof.webp.enc');
	expect(getPictureBeside('https://example.com/a.webp')).toBe(null);
	expect(getPictureBeside(undefined)).toBe(null);
});

it('knows every site, and only there', () => {
	const at = (lat: number, lon: number): boolean => {
		const {x, y} = MathUtils.degrees2meters(lat, lon);

		return isOnLandmarkSite(x, y);
	};

	for (const {center} of Landmarks) {
		expect(at(center.lat, center.lon)).toBe(true);
		expect(at(center.lat + 0.002, center.lon)).toBe(false);
	}
});

it('turns a model to the right: its north side looks east', () => {
	const {position} = turnRight({position: new Float32Array([10, 3, 0]), normal: new Float32Array(3)}, 90);

	expect(Array.from(position).map(v => Math.round(v) + 0)).toEqual([0, 3, 10]);
});

it('makes the map\'s own memorial halls give way (#729)', () => {
	// the middles of the outlines on the map: the CKS hall itself, its base, and the Sun Yat-sen hall
	for (const [lat, lon] of [[25.034638, 121.521821], [25.034637, 121.521817], [25.040004, 121.560292]]) {
		const {x, y} = MathUtils.degrees2meters(lat, lon);

		expect(isOnLandmarkSite(x, y)).toBe(true);
	}
});
