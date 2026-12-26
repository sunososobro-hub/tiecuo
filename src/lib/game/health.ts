// The player's wound (#4, #17): a bite does not turn at once, and a cut from tin roofing is not a bite. Pure numbers, all 估.
import {isDead, Survivor} from "./hunger";

export type Wound = 'none' | 'cut' | 'bite';

/** 被咬幾天後變身 */
export const DaysToTurn = 2;
/** 割傷不治，幾天後惡化到沒命 */
export const DaysToFester = 4;

export interface Health {
	wound: Wound;
	/** Seconds until the wound ends it */
	left: number;
	/** Portions of medicine carried */
	medicine: number;
}

export const createHealth = (): Health => ({wound: 'none', left: 0, medicine: 0});

/** A bite outweighs a cut; being bitten again changes nothing */
export function hurt(health: Health, wound: 'cut' | 'bite', day: number): boolean {
	if (health.wound === 'bite' || health.wound === wound) {
		return false;
	}

	health.wound = wound;
	health.left = day * (wound === 'bite' ? DaysToTurn : DaysToFester);

	return true;
}

/** True when the wound has just ended it */
export function passWound(health: Health, survivor: Survivor, seconds: number): boolean {
	if (health.wound === 'none' || isDead(survivor)) {
		return false;
	}

	health.left -= seconds;

	if (health.left > 0) {
		return false;
	}

	survivor.cause = health.wound === 'bite' ? 'turned' : 'fever';
	survivor.food = 0;

	return true;
}

/** 估：身上最多帶幾份藥 */
export const MaxMedicine = 4;

export const canTreat = ({wound, medicine}: Health): boolean => wound !== 'none' && medicine > 0;

/** One portion: heals a cut; a bite it only holds back, by one day. True when one was used */
export function treat(health: Health, day: number): boolean {
	if (!canTreat(health)) {
		return false;
	}

	health.medicine--;

	if (health.wound === 'cut') {
		health.wound = 'none';
		health.left = 0;
	} else {
		health.left += day;
	}

	return true;
}

export function describeWound({wound, left}: Health, day: number): string {
	if (wound === 'none') {
		return '';
	}

	const days = Math.max(0, left / day).toFixed(1);

	return wound === 'bite' ? `被咬傷（${days} 天後變身）` : `割傷（${days} 天內要上藥）`;
}
