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

/** What homes keep, the better one first */
const HomeArms: {kind: SupplyKind; label: string}[] = [{kind: 'knife', label: '菜刀'}, {kind: 'tool', label: '工具'}];

export type Arms = Partial<Record<SupplyKind, number>>;

const carried = (arms: Arms): number => HomeArms.reduce((sum, {kind}) => sum + (arms[kind] ?? 0), 0);

/** What searching this home would give: null when hands are full, it has nothing one does not carry already, or one is dead */
export function findArm(arms: Arms, survivor: Survivor, ledger: SupplyLedger, site: Site): {kind: SupplyKind; label: string} | null {
	if (isDead(survivor) || carried(arms) >= MaxCarried) {
		return null;
	}

	const left = getSupplies(ledger, site);

	return HomeArms.find(({kind}) => left[kind] > 0 && !arms[kind]) ?? null;
}

export function takeArm(arms: Arms, survivor: Survivor, ledger: SupplyLedger, site: Site): void {
	const found = findArm(arms, survivor, ledger, site);

	if (found) {
		arms[found.kind] = (arms[found.kind] ?? 0) + takeSupplies(ledger, site, found.kind, 1);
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

		if (distance <= nearest && HomeArms.some(({kind}) => getSupplies(ledger, site)[kind] > 0)) {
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
		for (const {kind} of HomeArms) {
			stored[kind] = (stored[kind] ?? 0) + (arms[kind] ?? 0);
			arms[kind] = 0;
		}
	}
}

/** For the player's line: empty when nothing is carried */
export function describeArms(arms: Arms): string {
	return HomeArms.filter(({kind}) => arms[kind]).map(({kind, label}) => `${label} ${arms[kind]}`).join('、');
}
