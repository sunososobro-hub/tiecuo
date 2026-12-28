// How a phone's trigger works (#573): firing along the sights, or only firing. Kept in this browser

const Key = 'tiecuo-fire-only';
let isFireOnly: boolean = null;

/** True: holding the trigger does not bring the gun up */
export function getFireOnly(): boolean {
	if (isFireOnly === null) {
		try {
			isFireOnly = localStorage.getItem(Key) === '1';
		} catch (e) {
			isFireOnly = false;
		}
	}

	return isFireOnly;
}

export function setFireOnly(value: boolean): void {
	isFireOnly = value;

	try {
		localStorage.setItem(Key, value ? '1' : '0');
	} catch (e) {
		// not allowed: it holds until the page is closed
	}
}
