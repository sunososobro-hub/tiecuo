import searchPlaces from "./searchPlaces";

const answer = (entries: unknown[], ok: boolean = true): unknown => (
	{ok, status: ok ? 200 : 429, json: () => Promise.resolve(entries)}
);

test('asks for Taiwan in Chinese, once for the same words, a second apart', async () => {
	const times: number[] = [];
	const fetch = jest.fn((url: string) => {
		times.push(Date.now());

		return Promise.resolve(answer([{place_id: 1, lat: '25.0336', lon: '121.5646', display_name: '台北101'}]));
	});
	(global as any).fetch = fetch;

	const [first] = await searchPlaces(' 台北101 ');
	await searchPlaces('台北101');
	await searchPlaces('九份');

	expect(first).toMatchObject({lat: 25.0336, lon: 121.5646, name: '台北101'});
	expect(fetch).toHaveBeenCalledTimes(2);
	expect(fetch.mock.calls[0][0]).toContain('countrycodes=tw');
	expect(fetch.mock.calls[0][0]).toContain('accept-language=zh-TW');
	expect(times[1] - times[0]).toBeGreaterThanOrEqual(990);
});

test('a refusal rejects and is asked again', async () => {
	const fetch = jest.fn()
		.mockResolvedValueOnce(answer([], false))
		.mockResolvedValueOnce(answer([]));
	(global as any).fetch = fetch;

	await expect(searchPlaces('花蓮車站')).rejects.toThrow('429');
	await expect(searchPlaces('花蓮車站')).resolves.toEqual([]);
	expect(fetch).toHaveBeenCalledTimes(2);
});
