import createSharedPictures from "~/app/world/interiors/sharePictures";

test('opens each picture once, also when asked for while it is still opening', async () => {
	const share = createSharedPictures<object>();
	const open = jest.fn(async () => ({}));
	const [first, second] = await Promise.all([share('linen', open), share('linen', open)]);

	expect(second).toBe(first);
	expect(await share('wood', open)).not.toBe(first);
	expect(open).toHaveBeenCalledTimes(2);
});

test('tries again after one that failed', async () => {
	const share = createSharedPictures<number>();

	await expect(share('linen', () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
	expect(await share('linen', async () => 1)).toBe(1);
});
