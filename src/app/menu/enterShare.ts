// The numbers of the cover before the game (#734), apart so that they can be tested without a browser.

export interface Entering {
	/** The picture can be drawn */
	engine: boolean;
	/** The person stands on the ground */
	standing: boolean;
	/** Of the tiles wanted around them, how many are in the picture, 0 to 1 */
	tiles: number;
	people: boolean;
}

/** 1 only when everything is there */
export function getEnterShare({engine, standing, tiles, people}: Entering): number {
	if (engine && standing && tiles >= 1 && people) {
		return 1;
	}

	return (engine ? 0.2 : 0) + (standing ? 0.2 : 0) + (standing ? tiles * 0.45 : 0) + (people ? 0.1 : 0);
}

// 估：一塊圖磚抓不到時不能永遠蓋著
/** Standing, nothing left to build and nothing more has come for this long: something will not come */
const StuckMs = 30000;
/** Whatever happens, the cover does not stay longer */
const MostMs = 180000;

export function isStuck(sinceStart: number, sinceChange: number, idle: boolean): boolean {
	return sinceStart >= MostMs || idle && sinceChange >= StuckMs;
}
