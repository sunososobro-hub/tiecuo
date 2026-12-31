// The tank of what the player drives in the survival story (#1148, W3): driving empties it, a filling station fills it as
// long as there is any. Only in this story: elsewhere a vehicle never runs dry. Pure numbers.
import {share} from "../ledger";
import type {Outbreak} from "./scenario";

type Fuel = Outbreak['fuel'];

/** What is left after so many metres, as a share of the tank */
export const burn = (tank: number, metres: number, {tankKm}: Fuel): number => Math.max(0, tank - Math.abs(metres) / 1000 / tankKm);

/** 估：別人的車裡剩幾成 */
const Others = [0.2, 0.8];

/** What somebody else's vehicle has in it: always the same for the same one */
export const getOthersTank = (key: string): number => Others[0] + (Others[1] - Others[0]) * share(`${key} tank`);

/** At the pump. `waited` seconds of standing there so far; null when one has not asked */
export interface Filling {
	waited: number;
}

/** Seconds one has to stand there: with others in line it takes longer */
export const getFillSeconds = ({fillSeconds, waitSeconds}: Fuel, hasQueue: boolean): number => fillSeconds + (hasQueue ? waitSeconds : 0);

/** How many are still before one, going by the time one has waited */
export function countAhead(fuel: Fuel, waited: number, cars: number): number {
	return fuel.waitSeconds > 0 ? Math.max(0, Math.ceil(cars * (1 - waited / fuel.waitSeconds))) : 0;
}
