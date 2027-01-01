import {canFullscreen, enterFullscreen, isFullscreen} from "./sideways";

it('goes into the full screen once', async () => {
	const page: any = {fullscreenElement: null, documentElement: {}};
	page.documentElement.requestFullscreen = jest.fn(async () => {
		page.fullscreenElement = page.documentElement;
	});

	expect(await enterFullscreen(page)).toBe(true);
	expect(await enterFullscreen(page)).toBe(true);
	expect(isFullscreen(page)).toBe(true);
	expect(page.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
});

it('goes on where there is none or it is refused', async () => {
	expect(canFullscreen({documentElement: {}})).toBe(false);
	expect(await enterFullscreen({documentElement: {}})).toBe(false);
	expect(await enterFullscreen({documentElement: {requestFullscreen: (): void => {
		throw new TypeError('not allowed');
	}}})).toBe(false);
});
