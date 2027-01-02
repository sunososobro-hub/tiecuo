// How a game of the survival story ends (#1148, W8): it got light after the last night, or the player is dead. What is to be read then
// of those at the door and of the neighbourhood watch. Pure rules
// 自己寫 結局：partmoor 的 menu、pause 是開頭和暫停；這裡是這個劇本的結算
import type {Survivor} from "../hunger";
import {isDead} from "../hunger";
import type {Guest, Knocks} from "./knocks";
import type {PatrolKept} from "./patrol";
import {getDay, Story} from "./progress";

/** What became of somebody who was let in: lives there, sits in the back room, has turned, or ran */
export type InFate = 'livesHere' | 'shutIn' | 'turned' | 'fled';
/** And of somebody who was sent away, as far as one has heard */
export type OutFate = 'unknown' | 'turnedOutside' | 'bittenOutside' | 'takenIn';
export const InFates: InFate[] = ['livesHere', 'shutIn', 'turned', 'fled'];
export const OutFates: OutFate[] = ['unknown', 'turnedOutside', 'bittenOutside', 'takenIn'];

export type Cause = NonNullable<Survivor['cause']> | 'starved';
export const Causes: Cause[] = ['bitten', 'starved', 'thirst', 'fever', 'turned', 'crashed'];

export interface Ending {
	isWon: boolean;
	day: number;
	/** Of the dead player */
	cause: Cause | null;
	takenIn: {id: string; fate: InFate}[];
	sentAway: {id: string; fate: OutFate}[];
	patrol: PatrolKept;
}

const getInFate = ({state}: Guest): InFate | null => (
	state === 'down' ? 'turned' : state === 'livesHere' || state === 'shutIn' || state === 'turned' || state === 'fled' ? state : null
);

export function getEnding(story: Story, survivor: Survivor, {guests, notes}: Knocks, patrol: PatrolKept): Ending {
	const getOutFate = (id: string): OutFate => (
		OutFates.find(fate => notes.some(({post, guest}) => guest === id && post === fate)) ?? 'unknown'
	);
	const isLost = isDead(survivor);

	return {
		isWon: story.over && !isLost, day: getDay(story), cause: isLost ? survivor.cause ?? 'starved' : null,
		takenIn: guests.flatMap(guest => getInFate(guest) ? [{id: guest.id, fate: getInFate(guest)}] : []),
		sentAway: guests.filter(({state}) => state === 'sentAway').map(({id}) => ({id, fate: getOutFate(id)})),
		patrol
	};
}

/**
 * Whether the end has to be told now, and only once: `won` is the day on which it was, kept with the game. A game that goes on after
 * that is not won again; whoever dies later on has still come to an end
 */
export const isWonNow = (story: Story, survivor: Survivor, won: number | undefined): boolean => story.over && !isDead(survivor) && won === undefined;
