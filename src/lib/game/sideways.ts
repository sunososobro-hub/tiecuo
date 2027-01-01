// The full screen by its button in the menu (#574), which computers have too. Phones go into it and play sideways by
// partmoor's `sideways` (app/sideways.ts).

type Ask = (options?: {navigationUI?: 'hide'}) => Promise<void> | void;

/** What is used of `document`; the prefixed names are Safari's on an iPad */
export interface FullPage {
	documentElement: {requestFullscreen?: Ask; webkitRequestFullscreen?: Ask};
	fullscreenElement?: unknown;
	webkitFullscreenElement?: unknown;
}

export const canFullscreen = ({documentElement: root}: FullPage): boolean => (
	Boolean(root.requestFullscreen ?? root.webkitRequestFullscreen)
);

export const isFullscreen = (page: FullPage): boolean => Boolean(page.fullscreenElement ?? page.webkitFullscreenElement);

/** True when it worked. Has to be called while the tap is being handled, or the browser refuses */
export async function enterFullscreen(page: FullPage): Promise<boolean> {
	const root = page.documentElement;

	try {
		if (!canFullscreen(page)) {
			return false;
		}

		if (!isFullscreen(page)) {
			await (root.requestFullscreen ? root.requestFullscreen({navigationUI: 'hide'}) : root.webkitRequestFullscreen());
		}

		return true;
	} catch (e) {
		return false;
	}
}
