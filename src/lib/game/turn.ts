// The picture turned by a quarter inside a page that stays upright (#607): where a point of the page is in the picture.
// No page here, only numbers. The names: `page` is what the browser tells, `picture` is what the game lives in.

/** 'left': the left edge of the picture is at the top of the page, for a phone laid on its left side. 'right': the other way */
export type Side = 'left' | 'right';

/** The upright page in CSS pixels; `shift`: how far the picture is pushed up the page, to clear the keyboard */
export interface Turn {
	width: number;
	height: number;
	side: Side;
	shift: number;
}

export type Point = [x: number, y: number];

export const toPicture = ({width, height, side, shift}: Turn, x: number, y: number): Point => (
	side === 'left' ? [y + shift, width - x] : [height - shift - y, x]
);

export const toPage = ({width, height, side, shift}: Turn, x: number, y: number): Point => (
	side === 'left' ? [width - y, x - shift] : [y, height - shift - x]
);

/** A way moved instead of a point */
export const toPictureMove = ({side}: Turn, dx: number, dy: number): Point => side === 'left' ? [dy, -dx] : [-dy, dx];

/** What puts the picture on the page. Its origin is the upper left corner */
export function getMatrix({width, height, side, shift}: Turn): string {
	return side === 'left' ? `matrix(0,1,-1,0,${width},${-shift})` : `matrix(0,-1,1,0,0,${height - shift})`;
}

/**
 * Only a phone's page that is higher than wide is turned. The keyboard takes height and never width: while somebody
 * types and the width stays, everything stays as it is
 */
export const isTurnNeeded = (
	now: {width: number; height: number}, before: {width: number; isTurned: boolean} | null, isTyping: boolean
): boolean => (
	isTyping && before && before.width === now.width ? before.isTurned : now.height > now.width
);

/** Whether the picture is turned now: not while the page that is up wants to be seen upright (#973), whichever its name */
export const isTurnedNow = (isNeeded: boolean, isKeptUpright: boolean): boolean => isNeeded && !isKeptUpright;

/** Width and height, upright and sideways change places in the condition of a style */
export const swapMedia = (condition: string): string => condition.replace(
	/\b(width|height|portrait|landscape)\b/g,
	word => ({width: 'height', height: 'width', portrait: 'landscape', landscape: 'portrait'})[word]
);

/** Whether a condition asks for the shape of the page at all */
export const isAboutShape = (condition: string): boolean => /\b(width|height|orientation)\b/.test(condition);

/** m/s² across a phone before it counts as laid on that side, and how many readings in a row */
const Lying = 6;
const Readings = 12;

/** Which way round the phone is held, from what pulls it down: x to its right, y to its top. Null until it is sure */
export function createSideFinder(): (x: number, y: number) => Side | null {
	let side: Side = null;
	let count = 0;

	return (x, y) => {
		const now = Math.abs(x) > Lying && Math.abs(x) > Math.abs(y) * 1.5 ? (x > 0 ? 'left' : 'right') : null;

		count = now === side ? count + 1 : 1;
		side = now;

		return count >= Readings ? side : null;
	};
}
