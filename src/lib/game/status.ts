// What the player's corner of the screen says (#271): one short line that is always there, warnings that come up by
// themselves, and the rest, which is only read when asked for. Pure words: no drawing.

import {Arms, describeArms} from "./arms";
import {describeWound, Health} from "./health";
import {bagLoad, describeSurvivor, isDead, Survivor} from "./hunger";
import {Stash} from "./stash";

/** 估：飽足剩這麼多就提醒 */
export const HungryAt = 0.25;

export interface StatusOf {
	survivor: Survivor;
	health: Health;
	stash: Stash;
	arms: Arms;
	homeArms: Arms;
	/** Metres from home */
	away: number;
	atHome: boolean;
	boarded: boolean;
	lit: boolean;
	/** What is in the hands */
	held: string;
	/** Out of 100 */
	stamina: number;
	/** Breath matters right now */
	isFighting: boolean;
	/** How those at home are doing (#292); nothing for one who lives alone */
	family?: string;
	/** Seconds of play in one day */
	day: number;
	/** The number of the day, where the game has its own (#1148) */
	today?: number;
	/** What is in the tank of the car (#1148) */
	tank?: string;
}

export interface Status {
	line: string;
	warnings: string[];
	/** Name and value */
	rows: [string, string][];
}

/** Short enough for one line on a phone; the row says what to do about it */
function warnWound({wound, left}: Health, day: number): string {
	return wound === 'none' ? '' : `${wound === 'bite' ? '被咬' : '割傷'}剩 ${Math.max(0, left / day).toFixed(1)} 天`;
}

export function describeStatus({survivor, health, stash, arms, homeArms, away, atHome, boarded, lit, day, held, stamina, isFighting, family, today, tank}: StatusOf): Status {
	const breath = `體力 ${Math.floor(stamina)}`;
	const line = describeSurvivor(survivor, day, today);

	if (isDead(survivor)) {
		return {line, warnings: [], rows: []};
	}

	const wound = describeWound(health, day);
	const hungry = survivor.food <= HungryAt && (survivor.meals > 0 ? '快餓昏了' : '快餓昏了，沒東西吃');
	const stored = [String(bagLoad(stash, stash.medicine)), describeArms(homeArms)].filter(Boolean).join('、');

	return {
		line: isFighting ? `${line}　${breath}` : line,
		warnings: [hungry, warnWound(health, day)].filter(Boolean) as string[],
		rows: [
			...(wound ? [['傷口', wound] as [string, string]] : []),
			['乾糧', String(survivor.meals)],
			['水', String(survivor.water)],
			['藥', String(health.medicine)],
			['體力', String(Math.floor(stamina))],
			...(tank ? [['車上的油', tank] as [string, string]] : []),
			['手上', held],
			['身上', describeArms(arms) || '空手'],
			['家裡存', stored],
			...(family && atHome ? [['家人', family] as [string, string]] : []),
			['位置', atHome ? '在家' : `離家 ${Math.round(away)} 公尺`],
			...(boarded ? [['門窗', '釘好了'] as [string, string]] : []),
			...(lit ? [['家裡的燈', '開著'] as [string, string]] : [])
		]
	};
}
