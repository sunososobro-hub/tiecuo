// The boot of a car in the survival story (#1148, W8): what is in it, apart from the bag and from what is put away at home, and which
// vehicles are kept with the game so that nothing in them comes out of nowhere or is lost. Pure rules, plain JSON
// 自己寫 後車廂：partmoor 沒有物品格；份數跟背包、家裡的存糧是同一種
import {bagLoad, isDead, Survivor} from "../hunger";
import type {Health} from "../health";
import {createStash, fillBag, Stash} from "../stash";
import type {Vehicle} from "../traffic";

/** `trunk` of outbreak.json */
export interface TrunkNumbers {
	/** Portions of everything together in one boot */
	size: number;
}

export type Trunk = Stash;

/** A vehicle somebody has been in, as it is kept. Map units */
export interface KeptCar {
	vehicle: Pick<Vehicle, 'type' | 'kind' | 'paint' | 'rider' | 'length'>;
	x: number;
	z: number;
	/** As atan2(dx, dz) */
	heading: number;
	/** Share of a full one */
	tank: number;
	trunk: Trunk;
	/** The one the player came with */
	isOwn?: boolean;
	/** Up on a bridge, and not under it */
	isUp?: boolean;
}

export const createTrunk = createStash;
export const countTrunk = (trunk: Trunk): number => bagLoad(trunk, trunk.medicine);

/** Everything in the bag that there is room for, one of each in turn. How many portions went in */
export function putIn(trunk: Trunk, survivor: Survivor, health: Health, {size}: TrunkNumbers): number {
	const before = countTrunk(trunk);
	const bag: Trunk = {meals: survivor.meals, water: survivor.water, medicine: health.medicine};

	for (let moved = !isDead(survivor); moved;) {
		moved = false;

		for (const kind of ['meals', 'water', 'medicine'] as const) {
			if (bag[kind] >= 1 && countTrunk(trunk) + 1 <= size) {
				bag[kind]--;
				trunk[kind]++;
				moved = true;
			}
		}
	}

	Object.assign(survivor, {meals: bag.meals, water: bag.water});
	health.medicine = bag.medicine;

	return countTrunk(trunk) - before;
}

/** Into the bag, as much as it holds. How many portions came out */
export function takeOut(trunk: Trunk, survivor: Survivor, health: Health): number {
	const before = countTrunk(trunk);

	if (!isDead(survivor)) {
		fillBag(trunk, survivor, health);
	}

	return before - countTrunk(trunk);
}

/** All of them together, for a house that has moved: nothing is left behind */
export function sumTrunks(trunks: Trunk[]): Trunk {
	const all = createTrunk();

	for (const trunk of trunks) {
		all.meals += trunk.meals;
		all.water += trunk.water;
		all.medicine += trunk.medicine;
	}

	return all;
}

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
/** Half the width of the map, map units */
const WorldReach = 20037509;
const isOnMap = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= WorldReach;

/** What was kept; a vehicle that makes no sense is left out, and there is only one that is the player's */
export function readCars(raw: unknown): KeptCar[] {
	const cars = (Array.isArray(raw) ? raw : []).filter(one => (
		['car', 'scooter', 'moto'].includes(one?.vehicle?.type) && [one.vehicle.kind, one.vehicle.paint, one.vehicle.rider, one.vehicle.length].every(isAmount) &&
		isOnMap(one.x) && isOnMap(one.z) && Number.isFinite(one.heading)
	)).map(({vehicle: {type, kind, paint, rider, length}, x, z, heading, tank, trunk, isOwn, isUp}): KeptCar => ({
		vehicle: {type, kind, paint, rider, length}, x, z, heading, tank: isAmount(tank) ? Math.min(1, tank) : 0,
		trunk: {
			meals: isAmount(trunk?.meals) ? Math.floor(trunk.meals) : 0, water: isAmount(trunk?.water) ? Math.floor(trunk.water) : 0,
			medicine: isAmount(trunk?.medicine) ? Math.floor(trunk.medicine) : 0
		},
		...(isOwn === true ? {isOwn} : {}), ...(isUp === true ? {isUp} : {})
	}));
	const own = cars.find(({isOwn}) => isOwn);

	return cars.filter(car => !car.isOwn || car === own);
}

/** Everything wrong with `trunk` of outbreak.json, a line for each */
export function findTrunkMistakes(trunk: any): string[] {
	return [
		...Object.keys(trunk ?? {}).filter(key => key !== 'size').map(key => `outbreak.trunk：不認得「${key}」`),
		...(Number.isInteger(trunk?.size) && trunk.size >= 1 && trunk.size <= 200 ? [] : ['outbreak.trunk.size：要是 1～200 的整數'])
	];
}
