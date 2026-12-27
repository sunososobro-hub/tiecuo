// A game that is played with the phone held sideways (#574): into the full screen and locked that way where the browser
// allows it, and asked to turn the phone where it does not. Nothing here knows the game, everything is found out by
// trying: no list of phones or browsers.
// 自己寫 sideways：這次排程拿不到 partmoor 倉庫，之後搬成 partmoor 零件（疊在 `screen` 上）

type Ask = (options?: {navigationUI?: 'hide'}) => Promise<void> | void;

/** What is used of `document`; the prefixed names are Safari's on an iPad */
export interface FullPage {
	documentElement: {requestFullscreen?: Ask; webkitRequestFullscreen?: Ask};
	fullscreenElement?: unknown;
	webkitFullscreenElement?: unknown;
	exitFullscreen?: () => Promise<void> | void;
	webkitExitFullscreen?: () => Promise<void> | void;
}

/** What is used of `screen` */
export interface TurnableScreen {
	orientation?: {lock?: (way: 'landscape') => Promise<void>};
}

/** Smaller than this on its short side is a phone, more is a tablet: those may be held any way. CSS pixels */
const PhoneSide = 600;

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

export async function leaveFullscreen(page: FullPage): Promise<void> {
	try {
		await (page.exitFullscreen ? page.exitFullscreen() : page.webkitExitFullscreen?.());
	} catch (e) {
		// already out of it
	}
}

async function lockSideways(screen: TurnableScreen): Promise<boolean> {
	try {
		if (!screen.orientation?.lock) {
			return false;
		}

		await screen.orientation.lock('landscape');

		return true;
	} catch (e) {
		return false;
	}
}

/** Both steps, the second one only works after the first. Neither one fails: do not wait for it to start the game */
export async function goSideways(page: FullPage, screen: TurnableScreen): Promise<{isFull: boolean; isLocked: boolean}> {
	const isFull = await enterFullscreen(page);

	// tried without it too: a page opened from the home screen may lock without being asked for the full screen
	return {isFull, isLocked: await lockSideways(screen)};
}

export const isPhone = (isTouch: boolean, screen: {width: number; height: number}): boolean => (
	isTouch && Math.min(screen.width, screen.height) < PhoneSide
);

/**
 * Says when the player has to be asked to turn the phone. A moment after it is upright, as the browser may be about to
 * turn it by itself; gone at once when it is sideways
 */
export function createTurnGate(wait: number, onChange: (isAsking: boolean) => void): {update(isUpright: boolean): void} {
	let timer: ReturnType<typeof setTimeout> = null;
	let isAsking = false;

	const set = (value: boolean): void => {
		if (value !== isAsking) {
			isAsking = value;
			onChange(value);
		}
	};

	return {
		update(isUpright): void {
			if (!isUpright) {
				clearTimeout(timer);
				timer = null;
				set(false);
			} else if (!isAsking && timer === null) {
				timer = setTimeout(() => {
					timer = null;
					set(true);
				}, wait);
			}
		}
	};
}
