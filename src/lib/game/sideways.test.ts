import {canFullscreen, goSideways, isFullscreen, isFullscreenMissing, isPhone, isTapToEnter, leaveFullscreen} from "./sideways";

const createPage = (): any => {
	const page: any = {fullscreenElement: null, documentElement: {}};
	page.documentElement.requestFullscreen = jest.fn(async () => {
		page.fullscreenElement = page.documentElement;
	});
	page.exitFullscreen = jest.fn(async () => {
		page.fullscreenElement = null;
	});

	return page;
};

describe('into the full screen and sideways', () => {
	it('asks for the full screen first, then locks', async () => {
		const page = createPage();
		const lock = jest.fn(async () => {
			expect(isFullscreen(page)).toBe(true);
		});

		expect(await goSideways(page, {orientation: {lock}})).toEqual({isFull: true, isLocked: true});
		await leaveFullscreen(page);
		expect(isFullscreen(page)).toBe(false);
	});

	it('goes on where there is no full screen: an iPhone, a browser inside another app', async () => {
		const page = {documentElement: {}};

		expect(canFullscreen(page)).toBe(false);
		expect(await goSideways(page, {})).toEqual({isFull: false, isLocked: false});
		await leaveFullscreen(page);
	});

	it('goes on when either is refused', async () => {
		const page = createPage();
		const lock = async (): Promise<void> => {
			throw new Error('NotSupportedError');
		};

		expect(await goSideways(page, {orientation: {lock}})).toEqual({isFull: true, isLocked: false});

		const refusing = {documentElement: {requestFullscreen: (): void => {
			throw new TypeError('not allowed');
		}}};
		expect(await goSideways(refusing, {orientation: {lock}})).toEqual({isFull: false, isLocked: false});
	});

	it('does not ask twice', async () => {
		const page = createPage();
		await goSideways(page, {});
		await goSideways(page, {});
		expect(page.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
	});
});

it('is for phones only', () => {
	expect(isPhone(true, {width: 360, height: 780})).toBe(true);
	expect(isPhone(true, {width: 844, height: 390})).toBe(true);
	expect(isPhone(true, {width: 820, height: 1180})).toBe(false);
	expect(isPhone(false, {width: 500, height: 400})).toBe(false);
});

describe('tapping into the full screen (#799)', () => {
	const tap = {isPhone: true, isInstalled: false, hasLeft: false, isLink: false};
	const full = (): any => {
		const page: any = {fullscreenElement: null, documentElement: {}};
		page.documentElement.requestFullscreen = (): void => {
			page.fullscreenElement = page.documentElement;
		};

		return page;
	};

	test('the first tap, and again after having dropped out', () => {
		const page = full();

		expect(isTapToEnter(page, tap)).toBe(true);
		page.fullscreenElement = page.documentElement;
		expect(isTapToEnter(page, tap)).toBe(false);
		page.fullscreenElement = null;
		expect(isTapToEnter(page, tap)).toBe(true);
	});

	test('not on a link, not after leaving by the button, not on a computer or a tablet', () => {
		expect(isTapToEnter(full(), {...tap, isLink: true})).toBe(false);
		expect(isTapToEnter(full(), {...tap, hasLeft: true})).toBe(false);
		expect(isTapToEnter(full(), {...tap, isPhone: false})).toBe(false);
		// the button stays, to go back by
		expect(isFullscreenMissing(full(), true, false)).toBe(true);
	});

	test('nothing where the browser cannot, or when opened from the home screen', () => {
		expect(isTapToEnter({documentElement: {}}, tap)).toBe(false);
		expect(isFullscreenMissing({documentElement: {}}, true, false)).toBe(false);
		expect(isTapToEnter(full(), {...tap, isInstalled: true})).toBe(false);
		expect(isFullscreenMissing(full(), true, true)).toBe(false);
	});
});
