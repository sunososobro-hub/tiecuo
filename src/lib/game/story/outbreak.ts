// How the outbreak of the survival story (#1148) goes by itself: how long each bitten one has, how many there are in all of
// Taiwan and how many believe it. No distances: in truth it is slower, but only the first days are used. Same numbers, same course.
import {share} from "../ledger";
import type {Outbreak} from "./scenario";

/** Steps of the story in a day: a quarter of an hour on its clock */
export const StepsPerDay = 96;
/** How far ahead it is worked out, days */
const Horizon = 40;
/** So many kinds of bitten ones, from the fastest to the slowest */
const Kinds = 24;

export interface Course {
	/** In all of Taiwan, by step: bitten so far, turned so far, share that believes it */
	bitten: number[];
	turned: number[];
	believers: number[];
}

/** Hours until the one at `at` (0 the fastest, 1 the slowest) turns: from least to most, and `mean` on the average */
function hoursAt({least, mean, most}: Outbreak['incubation'], at: number): number {
	return least + (most - least) * at ** ((most - mean) / (mean - least));
}

export interface Bite {
	/** An id of `bites` in outbreak.json */
	where: string;
	/** Hours on the clock of the story */
	hours: number;
}

/** Where somebody is bitten and how long it takes: the same for the same seed and person. `where` when it is known already */
export function getBite({bites, incubation}: Outbreak, seed: number, person: string, where?: string): Bite {
	const known = bites.findIndex(bite => bite.where === where);
	const drawn = share(`${seed}/${person}/where`);
	let from = 0;
	let index = 0;

	while (index < bites.length - 1 && (known >= 0 ? index < known : drawn >= from + bites[index].share)) {
		from += bites[index++].share;
	}

	// each place has its own slice of the slow and the fast ones, so that the mean of all stays as it is
	const at = Math.min(1, from + bites[index].share * share(`${seed}/${person}/hours`));

	return {where: bites[index].where, hours: hoursAt(incubation, at)};
}

export function runOutbreak({people, incubation, spread, news}: Outbreak): Course {
	const delays = Array.from({length: Kinds}, (_, i) => (
		Math.max(1, Math.round(hoursAt(incubation, (i + 0.5) / Kinds) / 24 * StepsPerDay))
	));
	// one comes off the plane bitten
	const bites = [1];
	const course: Course = {bitten: [1], turned: [0], believers: [0]};
	let dead = 0;

	for (let step = 1; step <= Horizon * StepsPerDay; step++) {
		const before = step - 1;
		const turning = delays.reduce((sum, delay) => sum + (bites[step - delay] ?? 0), 0) / Kinds;
		dead += turning;
		const bitten = Math.min(
			people - course.bitten[before],
			dead * spread.bitesPerDay / StepsPerDay * (1 - course.bitten[before] / people)
		);
		dead = Math.max(0, dead - bitten * spread.killedPerBite);
		bites.push(bitten);

		const believers = course.believers[before];
		const told = news.spreadPerDay / StepsPerDay * believers + news.convincedPerCase * turning;
		course.bitten.push(course.bitten[before] + bitten);
		course.turned.push(course.turned[before] + turning);
		course.believers.push(Math.min(1, believers + (1 - believers) * told));
	}

	return course;
}

/** A value of the course on some day; before the first it is as on the first */
export function readCourse(values: number[], day: number): number {
	const at = Math.min(values.length - 1, Math.max(0, day * StepsPerDay));
	const low = Math.floor(at);

	return values[low] + ((values[low + 1] ?? values[low]) - values[low]) * (at - low);
}
