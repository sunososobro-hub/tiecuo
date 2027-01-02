import {ArtHost, ArtWait, artAddresses, findArt} from './reservedArt';

const run = (): {seen: string[]; image: {onload?: () => void; onerror?: () => void; src?: string}} => {
	const seen: string[] = [];
	const image: {onload?: () => void; onerror?: () => void; src?: string} = {};

	findArt('a.jpg', url => seen.push(url), () => image as any);
	return {seen, image};
};

describe('reserved art', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('takes the one in the bucket', () => {
		const {seen, image} = run();

		expect(image.src).toBe(`${ArtHost}a.jpg`);
		image.onload();
		jest.advanceTimersByTime(ArtWait);
		expect(seen).toEqual([`${ArtHost}a.jpg`]);
	});

	it('takes the shipped copy when the bucket has none', () => {
		const {seen, image} = run();

		image.onerror();
		expect(seen).toEqual(['reserved/a.jpg']);
	});

	it('gives nothing when there is no shipped copy', () => {
		const seen: string[] = [];
		const image: {onerror?: () => void} = {};

		findArt('a.jpg', url => seen.push(url), () => image as any, null);
		image.onerror();
		expect(seen).toEqual([null]);
	});

	it('does not wait long, and does not change afterwards', () => {
		const {seen, image} = run();

		jest.advanceTimersByTime(ArtWait);
		image.onload();
		expect(seen).toEqual(['reserved/a.jpg']);
	});

	it('has the bucket before the shipped copy', () => {
		expect(artAddresses('a.jpg')).toEqual([`${ArtHost}a.jpg`, 'reserved/a.jpg']);
	});
});
