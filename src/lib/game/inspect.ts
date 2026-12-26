// Looking at a neighbour's arms (#4, #17 A4 and A6): not every wound is a bite, whoever has one would rather hide it,
// and whoever was wrongly suspected takes it badly. What is written and what is drawn both come from `Hurt`, so they
// always tell the same story. Pure data. 估.
import {share} from "./ledger";

export type Injury = 'bite' | 'cut' | 'scratch';
/** `sleeves` hides it altogether; a bandage says that there is something, but not what */
export type Cover = 'open' | 'bandage' | 'sleeves';

export interface Hurt {
	kind: Injury | 'none';
	/** The person's own left and right */
	arm: 'left' | 'right';
	/** Down the forearm: 0 near the elbow, 1 in the middle, 2 near the wrist */
	spot: 0 | 1 | 2;
	cover: Cover;
}

/** 估：幾成的人身上有跟咬無關的傷 */
export const CutNeighbours = 0.15;
/** 估：沒傷的人幾成也穿長袖。不然看袖子就知道誰有鬼 */
export const SleeveShare = 0.3;
/** 估：幾成用袖子藏起來、幾成包紮，剩下的露在外面 */
const Hiding: Record<Injury, [number, number]> = {bite: [0.6, 0.25], cut: [0.2, 0.3], scratch: [0.2, 0.3]};
/** This close one can look, metres */
export const InspectReach = 2.5;
/** How long somebody holds the arm up, seconds */
export const ShowSeconds = 7;
/** This close others see what the player takes or puts on, metres */
export const SeenReach = 10;

/** The arms of one neighbour: the same person always has the same, for as long as nobody bites them */
export function hurtOf(id: string, bitten: boolean): Hurt {
	const roll = (what: string): number => share(`${id} ${what}`);
	const kind = bitten ? 'bite' : roll('cut') >= CutNeighbours ? 'none' : roll('claws') < 0.5 ? 'cut' : 'scratch';
	const [sleeves, bandage] = kind === 'none' ? [SleeveShare, 0] : Hiding[kind];
	const cover = roll('hides');

	return {
		kind,
		arm: roll('arm') < 0.5 ? 'left' : 'right',
		spot: Math.floor(roll('spot') * 3) as Hurt['spot'],
		cover: cover < sleeves ? 'sleeves' : cover < sleeves + bandage ? 'bandage' : 'open'
	};
}

/** Bitten just now, out in the street: no time to hide it, unless there was a sleeve over it already */
export const bittenNow = (before: Hurt): Hurt => (
	{...before, kind: 'bite', cover: before.cover === 'sleeves' ? 'sleeves' : 'open'}
);

export const placeOf = ({arm, spot}: Hurt): string => (
	`${arm === 'left' ? '左' : '右'}前臂${['靠手肘的地方', '中間', '靠手腕的地方'][spot]}`
);

const Under: Record<Cover, string> = {open: '', bandage: '繃帶拆開，', sleeves: '袖子捲起來，'};
const Found: Record<Injury, {title: string; mark: string; after: string}> = {
	bite: {title: '是咬痕', mark: '一圈齒印', after: '這個人撐不了多久。'},
	cut: {title: '只是割傷', mark: '一道鐵皮劃的口子', after: '你冤枉人了。'},
	scratch: {title: '只是抓傷', mark: '四條抓痕，貓抓的', after: '你冤枉人了。'}
};

/** What is seen when the arm is held up */
export function describeHurt(hurt: Hurt): {title: string; text: string} {
	const under = Under[hurt.cover];

	if (hurt.kind === 'none') {
		return {title: '沒有傷', text: `${under || '兩隻手翻過來看，'}什麼都沒有。對方很不高興。`};
	}

	const {title, mark, after} = Found[hurt.kind];

	return {title, text: `${under}${placeOf(hurt)}${mark}。${after}`};
}

/** What somebody says of a wound that others can see; null when there is nothing to be seen. A bandage may cover anything */
export function woundLines({kind, cover}: Hurt): string[] | null {
	if (kind === 'none' || cover === 'sleeves') {
		return null;
	}

	return cover === 'bandage' ? BandageLines : OpenLines[kind];
}

const BandageLines = ['手喔？弄到的啦，包一下就好。', '搬東西夾到的……沒什麼。', '不要一直看我的手啦。'];
const OpenLines: Record<Injury, string[]> = {
	bite: ['剛剛那個人撲過來……應該沒事吧？', '你不要跟別人講，拜託。'],
	cut: ['這個喔？鐵皮割到的，抹口水就好了。', '沒事啦，做工的誰沒割過。'],
	scratch: ['這個喔？我家的貓抓的。', '貓啦，真的是貓，你看這個間距。']
};
export const OffendedLines = ['不要碰我。', '你憑什麼掀我袖子？', '走開，我不想跟你講話。'];
export const SuspectLines = ['你拿藥要幹嘛？', '手伸出來給我看。', '你有沒有被咬？不要過來。'];
export const CaughtLines = ['拜託不要講出去……', '我只是小傷，真的。'];
