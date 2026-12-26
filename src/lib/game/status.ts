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
	/** Seconds of play in one day */
	day: number;
}

export interface Status {
	line: string;
	warnings: string[];
	/** Name and value */
	rows: [string, string][];
}

export function describeStatus({survivor, health, stash, arms, homeArms, away, atHome, boarded, lit, day}: StatusOf): Status {
	const line = describeSurvivor(survivor, day);

	if (isDead(survivor)) {
		return {line, warnings: [], rows: []};
	}

	const wound = describeWound(health, day);
	const hungry = survivor.food <= HungryAt && (survivor.meals > 0 ? '快餓昏了，吃點東西' : '快餓昏了，去找吃的');
	const stored = [String(bagLoad(stash, stash.medicine)), describeArms(homeArms)].filter(Boolean).join('、');

	return {
		line,
		warnings: [hungry, wound].filter(Boolean) as string[],
		rows: [
			['乾糧', String(survivor.meals)],
			['水', String(survivor.water)],
			['藥', String(health.medicine)],
			['身上', describeArms(arms) || '空手'],
			['家裡存', stored],
			['位置', atHome ? '在家' : `離家 ${Math.round(away)} 公尺`],
			...(boarded ? [['門窗', '釘好了'] as [string, string]] : []),
			...(lit ? [['家裡的燈', '開著'] as [string, string]] : [])
		]
	};
}
