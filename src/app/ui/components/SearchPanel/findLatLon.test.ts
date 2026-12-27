import findLatLon from "./findLatLon";

describe('coordinates in a pasted text', () => {
	for (const text of [
		'25.0330, 121.5654', '25.0330,121.5654', '25.0330，121.5654', '２５．０３３０　１２１．５６５４', '25.0330 121.5654',
		'(25.0330, 121.5654)', '（25.0330、121.5654）', ' 座標：25.0330, 121.5654 謝謝\n', '台北101 25.0330, 121.5654',
		'25.0330° N, 121.5654° E', '緯度25.0330 經度121.5654', 'https://www.google.com/maps/@25.0330,121.5654,17z',
		`25°01'58.8"N 121°33'55.4"E`, '25°01′58.8″N 121°33′55.4″E'
	]) {
		it(text.trim(), () => {
			const [lat, lon] = findLatLon(text);

			expect(lat).toBeCloseTo(25.033, 4);
			expect(lon).toBeCloseTo(121.5654, 4);
		});
	}

	it('keeps the sign', () => expect(findLatLon('-33.8568, 151.2153')).toEqual([-33.8568, 151.2153]));
	it('takes whole numbers', () => expect(findLatLon('24, 121')).toEqual([24, 121]));

	for (const text of ['', '台北車站', '25.0330', '121.5654, 25.0330', '信義路五段7號']) {
		it(`does not understand "${text}"`, () => expect(findLatLon(text)).toBeNull());
	}
});
