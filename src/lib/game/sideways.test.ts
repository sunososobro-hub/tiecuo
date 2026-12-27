import {canFullscreen, createTurnGate, goSideways, isFullscreen, isPhone, leaveFullscreen} from "./sideways";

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

describe('asking to turn the phone', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('says nothing when it is sideways already, or turned by the browser in time', () => {
		const asked = jest.fn();
		const gate = createTurnGate(500, asked);

		gate.update(false);
		gate.update(true);
		jest.advanceTimersByTime(300);
		gate.update(false);
		jest.advanceTimersByTime(1000);
		expect(asked).not.toHaveBeenCalled();
	});

	it('comes when turned upright in the middle of the game and goes at once', () => {
		const asked = jest.fn();
		const gate = createTurnGate(500, asked);

		gate.update(true);
		jest.advanceTimersByTime(400);
		gate.update(true);
		jest.advanceTimersByTime(100);
		expect(asked.mock.calls).toEqual([[true]]);
		gate.update(false);
		expect(asked.mock.calls).toEqual([[true], [false]]);
	});

	it('is for phones only', () => {
		expect(isPhone(true, {width: 360, height: 780})).toBe(true);
		expect(isPhone(true, {width: 844, height: 390})).toBe(true);
		expect(isPhone(true, {width: 820, height: 1180})).toBe(false);
		expect(isPhone(false, {width: 500, height: 400})).toBe(false);
	});
});
