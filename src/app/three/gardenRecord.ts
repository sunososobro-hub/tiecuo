// Whether the garden under water once took the page down on this phone (#1118). iOS and Android close a page that takes too
// much memory without a word, as in startRecord.ts: what is left is what was written down before

const Key = 'tiecuo-garden';
/** Another month, another version, maybe another phone */
const ForgetAfter = 30 * 24 * 3600e3;

export interface GardenRecord {
	/** Closed from outside while it was there, or too slow: the water of the reef from now on */
	readonly isBroken: boolean;
	/** It is there from now on, or no longer */
	hold(isThere: boolean): void;
	/** It did not work here */
	fail(): void;
}

export default function createGardenRecord(storage: Pick<Storage, 'getItem' | 'setItem'>, now: () => number = Date.now): GardenRecord & {watch(): void} {
	let isBroken = false;
	let isThere = false;

	const write = (isOpen: boolean): void => {
		try {
			storage.setItem(Key, JSON.stringify({open: isOpen, broken: isBroken, at: now()}));
		} catch (e) {
			// full or not allowed: the next page knows nothing
		}
	};

	try {
		const last = JSON.parse(storage.getItem(Key));

		isBroken = !!last && (last.open === true || last.broken === true) && now() - last.at < ForgetAfter;

		// from open to broken, once: the day it happened stays
		if (isBroken && last.open) {
			write(false);
		}
	} catch (e) {
		// not allowed, or rubbish
	}

	return {
		get isBroken(): boolean {
			return isBroken;
		},

		hold(value: boolean): void {
			if (value !== isThere) {
				isThere = value;

				if (!isBroken) {
					write(value);
				}
			}
		},

		fail(): void {
			isBroken = true;
			write(false);
		},

		/** Closed while nobody looks, or by the player, is nothing special */
		watch(): void {
			document.addEventListener('visibilitychange', () => {
				if (isThere && !isBroken) {
					write(document.visibilityState === 'visible');
				}
			});
			window.addEventListener('pagehide', () => {
				if (isThere && !isBroken) {
					write(false);
				}
			});
		}
	};
}
