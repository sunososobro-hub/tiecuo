// How far the survival story (#1148) has come: which stage it is in, how orderly each area still is, what is going on there.
// It goes in steps of its own, so that the pace of the frames, or sleeping through a night, changes nothing. Pure numbers.
import {Course, readCourse, runOutbreak, StepsPerDay} from "./outbreak";
import type {Condition, Scenario, Stage, StoryEvent} from "./scenario";

export interface Area {
	/** 0..100, only ever falls */
	order: number;
	/** Share of the usual goods on the shelves, only ever falls */
	shelves: number;
	/** Share that believes it because the player said so */
	warned: number;
	/** The day each event began here */
	begun: Record<string, number>;
}

/** Plain JSON, so it can be saved as it is */
export interface Story {
	seed: number;
	/** Steps gone by, see StepsPerDay */
	step: number;
	/** Index in the stages */
	stage: number;
	/** The day each stage began */
	stageDays: number[];
	/** Days the news are ahead of the outbreak: only when a stage had to end on its latest day */
	ahead: number;
	police: number;
	areas: Record<string, Area>;
	/** The last stage has ended: the player has made it */
	over: boolean;
}

const courses = new WeakMap<Scenario, Course>();

/** Worked out once for each scenario */
export function getCourse(scenario: Scenario): Course {
	if (!courses.has(scenario)) {
		courses.set(scenario, runOutbreak(scenario.outbreak));
	}

	return courses.get(scenario);
}

export function createStory({outbreak}: Scenario, seed: number = 0): Story {
	const areas: Record<string, Area> = {};

	for (const id of Object.keys(outbreak.areas)) {
		areas[id] = {order: 100, shelves: 1, warned: 0, begun: {}};
	}

	return {seed, step: 0, stage: 0, stageDays: [0], ahead: 0, police: 1, areas, over: false};
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isCounts = (value: unknown): boolean => value !== null && typeof value === 'object' && Object.values(value).every(isCount);

/** A kept story; null when it is not one, or only half of it */
export function readStory(raw: any): Story | null {
	const {seed, step, stage, stageDays, ahead, police, areas, over} = raw ?? {};
	const isWhole = [seed, step, stage, ahead, police].every(isCount) && Array.isArray(stageDays) && stageDays.every(isCount) &&
		areas !== null && typeof areas === 'object' && Object.values<any>(areas).every(area => (
			[area?.order, area?.shelves, area?.warned].every(isCount) && isCounts(area.begun)
		));

	return isWhole ? {seed, step, stage, stageDays, ahead, police, areas, over: over === true} : null;
}

/** Days into the story. A day begins at sunrise */
export const getDay = ({step}: Story): number => step / StepsPerDay;
export const getStage = ({stages}: Scenario, {stage}: Story): Stage => stages[stage];

/** Seconds of play in a day, and the share of it that is light: it comes first */
export const getDaySeconds = ({outbreak: {time}}: Scenario): number => time.lightSeconds + time.darkSeconds;
export const getLightShare = (scenario: Scenario): number => scenario.outbreak.time.lightSeconds / getDaySeconds(scenario);
export const isDark = (scenario: Scenario, day: number): boolean => day - Math.floor(day) >= getLightShare(scenario);

/** Share of an area that believes it: the news come later out in the country, a warning by the player comes on top */
export function getBelievers(scenario: Scenario, story: Story, area: string): number {
	const heard = readCourse(getCourse(scenario).believers, getDay(story) + story.ahead - scenario.outbreak.areas[area].knowsLate);

	return 1 - (1 - heard) * (1 - story.areas[area].warned);
}

/** The player tells people of an area; `part` of those who did not believe it now do */
export function warnArea(story: Story, area: string, part: number): void {
	const here = story.areas[area];
	here.warned = 1 - (1 - here.warned) * (1 - Math.min(1, Math.max(0, part)));
}

/** Something the player or an event did to the order of an area */
export function hurtOrder(story: Story, area: string, amount: number): void {
	const here = story.areas[area];
	here.order = Math.max(0, here.order - Math.max(0, amount));
}

/** Everybody in Taiwan so far: bitten, turned, and bitten but away by car or train */
export function countOutbreak(scenario: Scenario, day: number): {bitten: number; turned: number; fled: number} {
	const course = getCourse(scenario);
	const bitten = readCourse(course.bitten, day);

	return {bitten, turned: readCourse(course.turned, day), fled: bitten * scenario.outbreak.spread.fledShare};
}

/** What the emptiest shop of an area has left: some are bought out long before the others */
export const getEmptiest = ({outbreak}: Scenario, {shelves}: Area): number => (
	Math.max(0, 1 - (1 - shelves) * outbreak.shops.busiest)
);

/** All parts of a condition hold in an area */
function holds(scenario: Scenario, story: Story, area: string, when: Condition): boolean {
	const day = getDay(story);
	const here = story.areas[area];
	const {after} = when;

	return !(
		countOutbreak(scenario, day).turned < when.cases ||
		getBelievers(scenario, story, area) < when.believers ||
		here.order > when.orderBelow ||
		getEmptiest(scenario, here) > when.emptyShop ||
		story.police > when.policeBelow ||
		day < when.day ||
		day < when.nightOf + getLightShare(scenario) ||
		after && !(day - here.begun[after[0]] >= after[1] - 1e-9)
	);
}

/** The latest day of a stage has come before its condition: what it waited for happens now */
function force(scenario: Scenario, story: Story, {believers, emptyShop, policeBelow}: Condition): void {
	const {leadArea, shops} = scenario.outbreak;
	const lead = story.areas[leadArea];

	if (believers !== undefined) {
		const last = getCourse(scenario).believers.length;

		for (let i = 0; i < last && getBelievers(scenario, story, leadArea) < believers; i++) {
			story.ahead += 1 / StepsPerDay;
		}
	}

	if (emptyShop !== undefined) {
		lead.shelves = Math.min(lead.shelves, 1 - (1 - emptyShop) / shops.busiest);
	}

	if (policeBelow !== undefined) {
		story.police = Math.min(story.police, policeBelow);
	}
}

const fall = (value: number, goal: number, most: number): number => value > goal ? Math.max(goal, value - most) : value;

function canShow({stages}: Scenario, {stage}: Story, {from, to}: StoryEvent): boolean {
	return stage >= stages.findIndex(({id}) => id === from) && stage <= stages.findIndex(({id}) => id === to);
}

function step(scenario: Scenario, story: Story): void {
	const {outbreak, stages, events} = scenario;
	const stage = stages[story.stage];
	story.step++;

	for (const [id, here] of Object.entries(story.areas)) {
		// who has not heard of it goes on as before
		const believers = getBelievers(scenario, story, id);
		here.order = fall(here.order, 100 - (100 - stage.order) * believers, outbreak.order.fallPerDay / StepsPerDay);
		here.shelves = fall(here.shelves, 1 - (1 - stage.shelves) * believers, outbreak.shops.buyPerDay * believers / StepsPerDay);
	}

	const unrest = 1 - story.areas[outbreak.leadArea].order / 100;
	story.police = fall(story.police, stage.police, outbreak.police.fallPerDay * unrest / StepsPerDay);

	for (const [id, here] of Object.entries(story.areas)) {
		for (const event of events) {
			if (here.begun[event.id] === undefined && canShow(scenario, story, event) && holds(scenario, story, id, event.when ?? {})) {
				here.begun[event.id] = getDay(story);
				hurtOrder(story, id, event.cost ?? 0);
			}
		}
	}

	const late = story.step >= Math.floor(stage.latest * StepsPerDay);

	if (late) {
		force(scenario, story, stage.until);
	}

	if (late || holds(scenario, story, outbreak.leadArea, stage.until)) {
		if (story.stage === stages.length - 1) {
			story.over = true;
		} else {
			story.stage++;
			story.stageDays.push(getDay(story));
		}
	}
}

/** Brings the story up to `day`, however long it has been. It never goes back. Once it is over the days still go by: one may play on (W8) */
export function advanceStory(scenario: Scenario, story: Story, day: number): void {
	const goal = Math.floor(day * StepsPerDay + 1e-6);

	while (story.step < goal) {
		step(scenario, story);
	}
}

/** What is going on in an area right now */
export function getEvents(scenario: Scenario, story: Story, area: string): StoryEvent[] {
	const {begun} = story.areas[area];

	return scenario.events.filter(event => (
		begun[event.id] !== undefined && canShow(scenario, story, event) && (!event.night || isDark(scenario, getDay(story)))
	));
}

export type Manners = 'orderly' | 'hoarding' | 'looting' | 'lawless';

/** How people behave at such an order: everybody on the street goes by this, not by conditions of their own */
export const getManners = (order: number): Manners => (
	order >= 70 ? 'orderly' : order >= 40 ? 'hoarding' : order >= 15 ? 'looting' : 'lawless'
);
