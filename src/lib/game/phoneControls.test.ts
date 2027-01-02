import {Box, getBox, getOwnPlace, locksRun, PhoneButton, pickNear} from "./phoneControls";

const Phones: [number, number][] = [[640, 360], [740, 360], [844, 390], [932, 430]];
/** What is on the screen together. Beside the gear, the dots and the view at the upper right, 48 pixels each */
const States: Record<string, PhoneButton[]> = {
	walking: ['stick', 'near', 'fire', 'push', 'leave'],
	// one of the dead at a shut door with a wall to climb (#810)
	dead: ['stick', 'near', 'fire', 'push', 'leave', 'eye', 'search', 'jump', 'leap'],
	// the ears (#864): where there is no piece to search, they are beside the eye
	ears: ['stick', 'near', 'fire', 'tongue', 'push', 'leave', 'eye', 'ear', 'jump', 'leap'],
	driving: ['wheel', 'leave', 'brake', 'gas'],
	// snorkelling (#1122)
	swimming: ['stick', 'near', 'rise', 'dive'],
	// one of the dead with somebody in reach of the tongue (#788), at a door with a wall to climb
	tongue: ['stick', 'near', 'fire', 'tongue', 'push', 'leave', 'eye', 'search', 'jump', 'leap']
};

/** The top row of a car (#840) */
const getBar = (width: number): Box => ({left: width / 2 - 135, right: width / 2 + 135, top: 8, bottom: 40});

const gap = (a: Box, b: Box): number => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom);

describe('the places of the buttons', () => {
	it.each(Phones)('do not touch each other, the edges, or the middle at %i x %i', (width, height) => {
		const corner: Box = {left: width - 172, right: width - 12, top: 8, bottom: 56};
		const ammo: Box = {left: width / 2 - 75, right: width / 2 + 75, top: height - 60, bottom: height};

		for (const names of Object.values(States)) {
			const boxes = [...names.map(name => getBox(name, width, height)), corner, ammo, ...(names.includes('wheel') ? [getBar(width)] : [])];

			boxes.forEach((box, i) => {
				expect(box.right - box.left).toBeGreaterThanOrEqual(48);
				expect(box.bottom - box.top).toBeGreaterThanOrEqual(i === names.length + 2 ? 32 : 48);
				expect(Math.min(box.left, box.top, width - box.right, height - box.bottom)).toBeGreaterThanOrEqual(0);
				boxes.slice(i + 1).forEach(other => expect(gap(box, other)).toBeGreaterThanOrEqual(8));
			});

			for (const name of names) {
				const box = getBox(name, width, height);
				// the slider is wide: it may reach a little further in than a round button
				expect(box.right <= width * (name === 'wheel' ? 0.36 : 1 / 3) || box.left >= width * 0.64).toBe(true);
			}
		}
	});
});

it('one thing at a time stands beside the trigger', () => {
	expect(pickNear(['L', 'Q', 'E'], ['E', 'Q'])).toBe('E');
	expect(pickNear(['L'], ['E', 'Q'])).toBe(null);
});

it('a door in reach keeps the place beside the trigger for one of the dead at a wall', () => {
	const shown = ['fire', 'G', 'E'];
	expect(shown.map(key => getOwnPlace(key, true))).toEqual(['fire', 'leave', null]);
	expect(pickNear(shown.filter(key => !getOwnPlace(key, true)), ['E', 'J'])).toBe('E');
});

it('one of the dead has the eye and the ears by their own places', () => {
	expect(['R', 'Y'].map(key => getOwnPlace(key, true))).toEqual(['eye', 'ear']);
	expect(getOwnPlace('Y', false)).toBe(null);
	// 翻找 stands where the ears would
	expect(getOwnPlace('Y', true, true)).toBe(null);
});

it('the living change guns with a button of its own (#842)', () => {
	expect(getOwnPlace('X', false)).toBe('leave');
	expect(getOwnPlace('X', true)).toBe(null);
});

it('a run is kept only when the thumb went far ahead', () => {
	expect(locksRun(10, -130, 60)).toBe(true);
	expect(locksRun(10, -100, 60)).toBe(false);
	expect(locksRun(100, -130, 60)).toBe(false);
	expect(locksRun(0, 200, 60)).toBe(false);
});

it('the radio of a vehicle does not take the place of the tongue, which is on the brake (#1307)', () => {
	expect(getOwnPlace('T', true)).toBe('tongue');
	expect(getOwnPlace('T', true, false, true)).toBe(null);
	expect(getOwnPlace('X', false, false, true)).toBe(null);
});
