// Whether the garden under water once took the page down on this phone (#1118). iOS and Android close a page that takes too
// much memory without a word, as in startRecord.ts: what is left is what was written down before

const Key = 'tiecuo-garden';
/** Another month, another version, maybe another phone */
const ForgetAfter = 30 * 24 * 3600e3;

export interface GardenRecord {
	/** Closed from outside while it was there, or too slow: the water of the reef from now on */
	readonly isBroken: boolean;
	/** What it was, if it could still be told; 'closed' when the page went without a word */
	readonly why: string;
	/** It is there from now on, or no longer */
	hold(isThere: boolean): void;
	/** It did not work here */
	fail(why?: string): void;
}

export default function createGardenRecord(storage: Pick<Storage, 'getItem' | 'setItem'>, now: () => number = Date.now): GardenRecord & {watch(): void; forget(): void} {
	let isBroken = false;
	let isThere = false;
	let why = '';

	const write = (isOpen: boolean): void => {
		try {
			storage.setItem(Key, JSON.stringify({open: isOpen, broken: isBroken, at: now(), why: why || undefined}));
		} catch (e) {
			// full or not allowed: the next page knows nothing
		}
	};

	try {
		const last = JSON.parse(storage.getItem(Key));

		isBroken = !!last && (last.open === true || last.broken === true) && now() - last.at < ForgetAfter;

		if (isBroken) {
			why = last.open ? 'closed' : String(last.why ?? '');
		}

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

		get why(): string {
			return why;
		},

		hold(value: boolean): void {
			if (value !== isThere) {
				isThere = value;

				if (!isBroken) {
					write(value);
				}
			}
		},

		fail(reason: string = ''): void {
			isBroken = true;
			why = reason.slice(0, 160);
			write(false);
		},

		/** `?garden=retry` */
		forget(): void {
			isBroken = false;
			why = '';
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
