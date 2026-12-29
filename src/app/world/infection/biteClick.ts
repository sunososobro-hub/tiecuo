/** How far the mouse may move between down and up and still be a click, pixels */
const Slop = 6;

export interface Press {
	button: number;
	pointerType: string;
	clientX: number;
	clientY: number;
}

/**
 * A click on the picture while the mouse is not caught bites too (#895): the click that catches it, and every click where
 * the browser will not give the mouse away. A drag only turns the eyes. With the mouse caught `mousedown` does the biting,
 * and fingers have their own button
 */
export default function createBiteClick(bite: () => void): {down(e: Press, onPicture: boolean): void; up(e: Press): void} {
	let from: Press = null;

	return {
		down(e, onPicture): void {
			const {button, pointerType, clientX, clientY} = e;
			from = onPicture && button === 0 && pointerType === 'mouse' ? {button, pointerType, clientX, clientY} : null;
		},
		up(e): void {
			if (from && e.button === 0 && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) <= Slop) {
				bite();
			}

			from = null;
		}
	};
}
