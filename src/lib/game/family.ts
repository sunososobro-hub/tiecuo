// Those who live with the player (#292): they eat what is put away at home, stand about in the house, and the
// vehicle waits at the door. Pure numbers; what is a wall or a road is asked of the caller.
// 自己寫 擺放和吃飯：只有這款有家和存糧

import {Stash} from "./stash";
import {Tuning} from "./tuning";

/** 估：一個人一天吃幾份，跟玩家一樣多 */
export const mealsADay = (): number => 1 / (Tuning.game.daysWithoutFood * Tuning.game.mealValue);

export interface Table {
	/** Meals they would have eaten by now and have not */
	owed: number;
}

export const isHungry = (table: Table, stash: Stash): boolean => table.owed >= 1 && stash.meals < 1;

/** @returns how many meals were taken from what is put away */
export function feedFamily(table: Table, stash: Stash, members: number, seconds: number, day: number): number {
	// nobody makes up for more than the one meal each that they missed
	table.owed = Math.min(members, table.owed + members * mealsADay() * seconds / day);
	const eaten = Math.min(Math.floor(table.owed), Math.floor(stash.meals));
	table.owed -= eaten;
	stash.meals -= eaten;

	return eaten;
}

/** Map units */
export interface Spot {
	x: number;
	z: number;
}

/** Whether something of `radius` metres can be there */
export type IsFree = (x: number, z: number, radius: number) => boolean;

const Body = 0.3;

/** Places around `home` for so many to stand, apart from each other. Fewer when there is no room */
export function standingSpots(home: Spot, count: number, isFree: IsFree, scale: number): Spot[] {
	const spots: Spot[] = [];

	for (const radius of [1.4, 1.9, 1, 2.5, 3.2]) {
		for (let turn = 0; turn < 12 && spots.length < count; turn++) {
			const angle = (turn + radius) * Math.PI / 6;
			const x = home.x + Math.cos(angle) * radius * scale;
			const z = home.z + Math.sin(angle) * radius * scale;

			if (isFree(x, z, Body) && spots.every(spot => Math.hypot(spot.x - x, spot.z - z) > 0.9 * scale)) {
				spots.push({x, z});
			}
		}
	}

	return spots;
}

export interface Doorway {
	x: number;
	z: number;
	/** The way into the house */
	inX: number;
	inZ: number;
}

/** Half the length and the width of what is parked, metres */
const Sizes = {scooter: [0.9, 0.35], car: [2.3, 0.9]};

/**
 * Beside the front door, along the wall, leaving the doorway clear. Off the road when there is room for that.
 * `heading` as atan2(dx, dz)
 */
export function parkingSpot(
	door: Doorway, kind: 'scooter' | 'car', isFree: IsFree, onRoad: (x: number, z: number) => boolean, scale: number
): (Spot & {heading: number}) | null {
	const [half, side] = Sizes[kind];
	const [alongX, alongZ] = [-door.inZ, door.inX];
	const spots: Spot[] = [];

	for (const out of [side + 0.4, side + 1.1, side + 2, side + 3.5, side + 5]) {
		for (const beside of [1, -1, 2.2, -2.2, 3.6, -3.6]) {
			const along = beside * (half + 0.7);
			const x = door.x + (alongX * along - door.inX * out) * scale;
			const z = door.z + (alongZ * along - door.inZ * out) * scale;
			const isClear = [-0.7, 0, 0.7].every(part => (
				isFree(x + alongX * part * half * scale, z + alongZ * part * half * scale, side + 0.1)
			));

			if (isClear) {
				spots.push({x, z});
			}
		}
	}

	const spot = spots.find(({x, z}) => !onRoad(x, z)) ?? spots[0];

	return spot ? {...spot, heading: Math.atan2(alongX, alongZ)} : null;
}
