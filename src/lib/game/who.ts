// Who the player is (#292). Only the seed and what was picked are kept; everything else follows from them, so the
// same seed is the same person on every device and in every later visit.
// 自己寫 名字和住處：partmoor 沒有，只有這款用得到

import '../../../partmoor/random.js';
import {Counties, Town} from "./counties";
import {AgeBand, GivenNames, Sex, Surnames, surnameWeight} from "./names";

export type {AgeBand, Sex} from "./names";

export const AgeBands: AgeBand[] = ['young', 'middle', 'old'];
export const AgeLabels: Record<AgeBand, string> = {young: '青年', middle: '中年', old: '老年'};

export interface Who {
	seed: number;
	sex: Sex;
	age: AgeBand;
	/** A key of `Counties` */
	county: string;
}

export interface Life {
	name: string;
	years: number;
	/** The town they live in, in their county */
	town: Town;
}

const Years: Record<AgeBand, [number, number]> = {young: [18, 29], middle: [30, 59], old: [60, 80]};

export function describeLife({seed, sex, age, county}: Who): Life {
	const random = Partmoor.createRandom(`life ${seed}`);
	const surname = random.pick(Array.from(Surnames), (_, i) => surnameWeight(i));
	const name = surname + random.pick(GivenNames[sex][age]);
	const years = random.int(...Years[age]);
	// its own stream: another county keeps the name and the age
	const town = random.fork(county).pick(Counties[county]);

	return {name, years, town};
}

/** null when the data is not a person, so that a damaged game keeps the old look */
export function readWho(value: any): Who | null {
	const {seed, sex, age, county} = value ?? {};

	return Number.isInteger(seed) && seed >= 0 && (sex === 'male' || sex === 'female') &&
		AgeBands.includes(age) && Object.prototype.hasOwnProperty.call(Counties, county) ? {seed, sex, age, county} : null;
}
