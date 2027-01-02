// The national freeway mode (#1566), first part: what a car ahead does when one flashes one's headlights at it. Pure rules: no
// drawing, no input, no traffic. `highwayFlash` of src/resources/config.json
// 自己寫 highwayFlash：partmoor 沒有車輛脾氣的零件，這是這款遊戲的玩法

export type Temper = 'yield' | 'hothead';

export interface FlashSetting {
	/** How many of the drivers are hotheads, 0 to 1. By chance alone: never by the kind, colour or plate of the car */
	hotheads: number;
	/** How far ahead a flash reaches, metres */
	reach: number;
	/** Seconds from the flash to the answer */
	answer: number;
	/** Seconds the blinker goes before one who yields leaves the lane */
	signal: number;
	/** Seconds a hothead dabs the brakes, and then sits on one's tail before pushing by */
	brake: number;
	tail: number;
	/** Points for a car that makes way, and for letting a hothead go by */
	yieldPoints: number;
	passPoints: number;
	/** Each one in a row adds this share of the points, up to `most` in a row */
	row: number;
	most: number;
}

export const FlashDefaults: FlashSetting = {
	hotheads: 0.3, reach: 60, answer: 0.8, signal: 1.5, brake: 1.2, tail: 6, yieldPoints: 100, passPoints: 50, row: 0.25, most: 8
};

const Limits: Record<keyof FlashSetting, [number, number]> = {
	hotheads: [0, 1], reach: [5, 200], answer: [0, 5], signal: [0, 5], brake: [0.1, 5], tail: [1, 30],
	yieldPoints: [0, 10000], passPoints: [0, 10000], row: [0, 2], most: [0, 100]
};

/** Anything missing or out of range is as it was made */
export function readFlash(raw?: unknown): FlashSetting {
	const given = (raw ?? {}) as Record<string, unknown>;
	const setting = {...FlashDefaults};

	for (const name of Object.keys(Limits) as (keyof FlashSetting)[]) {
		const value = given[name];
		const [min, max] = Limits[name];

		if (typeof value === 'number' && value >= min && value <= max) {
			setting[name] = value;
		}
	}

	return setting;
}

/** `chance` is 0 to 1, from the caller's dice */
export const pickTemper = (chance: number, setting: FlashSetting): Temper => chance < setting.hotheads ? 'hothead' : 'yield';

/** cruise: not flashed at; done: it has had its say and flashing it again does nothing */
export type Phase = 'cruise' | 'answering' | 'signalling' | 'braking' | 'tailing' | 'done';

export interface Driver {
	temper: Temper;
	phase: Phase;
	/** Seconds in this phase */
	since: number;
}

export const createDriver = (temper: Temper): Driver => ({temper, phase: 'cruise', since: 0});

/** What the game then does with the car: blinker, change lane, brake lights, get behind, drive off */
export type Deed = 'signal' | 'moveOver' | 'brake' | 'getBehind' | 'passed' | 'pushedBy';

/** `gap`: metres from the player to the car ahead. True: the flash has been seen */
export function flash(driver: Driver, gap: number, isSameLane: boolean, setting: FlashSetting): boolean {
	if (driver.phase !== 'cruise' || !isSameLane || gap <= 0 || gap > setting.reach) {
		return false;
	}

	Object.assign(driver, {phase: 'answering', since: 0});

	return true;
}

/** `isInItsWay`: once the hothead is behind, the player is still in its lane. Returns what happens now, if anything does */
export function stepDriver(driver: Driver, seconds: number, isInItsWay: boolean, setting: FlashSetting): Deed | null {
	if (driver.phase === 'cruise' || driver.phase === 'done') {
		return null;
	}

	driver.since += seconds;

	const turn = (phase: Phase, deed: Deed): Deed => {
		Object.assign(driver, {phase, since: 0});

		return deed;
	};

	if (driver.phase === 'answering' && driver.since >= setting.answer) {
		return driver.temper === 'yield' ? turn('signalling', 'signal') : turn('braking', 'brake');
	}

	if (driver.phase === 'signalling' && driver.since >= setting.signal) {
		return turn('done', 'moveOver');
	}

	if (driver.phase === 'braking' && driver.since >= setting.brake) {
		return turn('tailing', 'getBehind');
	}

	if (driver.phase === 'tailing') {
		if (!isInItsWay) {
			return turn('done', 'passed');
		}

		if (driver.since >= setting.tail) {
			return turn('done', 'pushedBy');
		}
	}

	return null;
}

export interface Score {
	points: number;
	/** How many in a row */
	row: number;
}

export const createScore = (): Score => ({points: 0, row: 0});

/** A car that makes way counts and adds to the row; letting a hothead by counts and keeps it; being pushed by ends it */
export function count(score: Score, deed: Deed, setting: FlashSetting): void {
	if (deed === 'moveOver') {
		score.points += Math.round(setting.yieldPoints * (1 + setting.row * Math.min(score.row, setting.most)));
		score.row++;
	} else if (deed === 'passed') {
		score.points += setting.passPoints;
	} else if (deed === 'pushedBy') {
		score.row = 0;
	}
}

/** Says what happens, and calls nobody names */
export const Notes: Partial<Record<Deed, string>> = {moveOver: '前車讓你了', brake: '遇到火氣大的'};
