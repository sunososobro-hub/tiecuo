// The weapons the player finds in homes and carries (#37). Pure numbers: what is taken comes out of the book of supplies.

import {Health} from "./health";
import {isDead, Survivor} from "./hunger";
import {moveAtHome, Stash, useHome} from "./stash";
import {getSupplies, shopSite, SupplyKind, SupplyLedger, Site, takeSupplies} from "./supplies";
import {distanceAndBearing, Place} from "./survival";

/** This close to the walls of a home one can search it, metres. 估 */
export const SearchRange = 3;
/** 身上最多帶幾件。估 */
export const MaxCarried = 2;

/**
 * What can be in one's hands, the better one first. The book of supplies only knows knives and tools:
 * a tool out of a home is a bat, one from a hardware shop is a stick. The guns come last: nobody shoots unasked (guns.ts)
 */
export const ArmKinds = ['billhook', 'knife', 'bat', 'tool', 'pistol', 'rifle', 'worn_pistol', 'worn_carbine', 'smg', 'mg3'] as const;
export type ArmKind = typeof ArmKinds[number];
export const ArmLabels: Record<ArmKind, '柴刀' | '菜刀' | '球棒' | '棍子' | '手槍' | '步槍' | '舊手槍' | '舊卡賓槍' | '衝鋒槍' | 'MG3'> =
	{billhook: '柴刀', knife: '菜刀', bat: '球棒', tool: '棍子', pistol: '手槍', rifle: '步槍', worn_pistol: '舊手槍', worn_carbine: '舊卡賓槍', smg: '衝鋒槍', mg3: 'MG3'};

export type Arms = Partial<Record<ArmKind, number>>;

const carried = (arms: Arms): number => ArmKinds.reduce((sum, kind) => sum + (arms[kind] ?? 0), 0);

export const hasRoomForArm = (arms: Arms): boolean => carried(arms) < MaxCarried;

export interface Found {
	/** What leaves the book */
	kind: SupplyKind;
	/** What it is in the hands */
	arm: ArmKind;
	label: string;
}

/** What searching this home would give: null when hands are full, it has nothing one does not carry already, or one is dead */
export function findArm(arms: Arms, survivor: Survivor, ledger: SupplyLedger, site: Site): Found | null {
	if (isDead(survivor) || !hasRoomForArm(arms)) {
		return null;
	}

	const left = getSupplies(ledger, site);

	const tool: ArmKind = 'building' in site ? 'bat' : 'tool';
	const choices: [SupplyKind, ArmKind][] = [['knife', 'knife'], ['tool', tool]];
	const found = choices.find(([kind, arm]) => left[kind] > 0 && !arms[arm]);

	return found ? {kind: found[0], arm: found[1], label: ArmLabels[found[1]]} : null;
}

export function takeArm(arms: Arms, survivor: Survivor, ledger: SupplyLedger, site: Site): void {
	const found = findArm(arms, survivor, ledger, site);

	if (found) {
		arms[found.arm] = (arms[found.arm] ?? 0) + takeSupplies(ledger, site, found.kind, 1);
	}
}

/** The site of the nearest hardware shop within `reach` metres that still has something to take; null when none */
export function findHardware(places: Place[], ledger: SupplyLedger, lat: number, lon: number, reach: number): Site | null {
	let best: Site = null;
	let nearest = reach;

	for (const place of places) {
		if (place.shop !== 'hardware') {
			continue;
		}

		const {distance} = distanceAndBearing(lat, lon, place.lat, place.lon);
		const site = shopSite(place);

		if (distance <= nearest && (getSupplies(ledger, site).knife > 0 || getSupplies(ledger, site).tool > 0)) {
			best = site;
			nearest = distance;
		}
	}

	return best;
}

export interface HomeMove {
	label: string;
	food: boolean;
	arms: boolean;
}

/** What the one button at home does: weapons are put down with the food, and food is only taken back with no weapon in hand */
export function homeMove(stash: Stash, survivor: Survivor, health: Health, arms: Arms): HomeMove | null {
	if (isDead(survivor)) {
		return null;
	}

	const move = moveAtHome(stash, survivor, health);

	if (carried(arms) > 0) {
		const food = move === 'store';

		return {label: food ? '放下物資和傢伙' : '放下傢伙', food, arms: true};
	}

	return move && {label: move === 'store' ? '放下物資' : '拿回物資', food: true, arms: false};
}

export function useHomeWithArms(stash: Stash, survivor: Survivor, health: Health, arms: Arms, stored: Arms): void {
	const move = homeMove(stash, survivor, health, arms);

	if (move?.food) {
		useHome(stash, survivor, health);
	}

	if (move?.arms) {
		for (const kind of ArmKinds) {
			stored[kind] = (stored[kind] ?? 0) + (arms[kind] ?? 0);
			arms[kind] = 0;
		}
	}
}

/** Which one of those put away at home comes out next, the guns first; null with full hands or none there */
export function findStored(arms: Arms, stored: Arms, survivor: Survivor): ArmKind | null {
	return isDead(survivor) || !hasRoomForArm(arms) ? null : [...ArmKinds].reverse().find(kind => stored[kind]) ?? null;
}

export function takeStored(arms: Arms, stored: Arms, survivor: Survivor): ArmKind | null {
	const kind = findStored(arms, stored, survivor);

	if (kind) {
		stored[kind]--;
		arms[kind] = (arms[kind] ?? 0) + 1;
	}

	return kind;
}

/** For the player's line: empty when nothing is carried */
export function describeArms(arms: Arms): string {
	return ArmKinds.filter(kind => arms[kind]).map(kind => `${ArmLabels[kind]} ${arms[kind]}`).join('、');
}
