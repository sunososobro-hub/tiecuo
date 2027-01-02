// What the phone shows and what the neighbours say in the survival story (#1148). The words are in
// src/resources/survival/words.json, here is only when which of them is there. No drawing.
import * as raw from "~/resources/survival/words.json";
import {StepsPerDay} from "./outbreak";
import {getBelievers, Story} from "./progress";
import type {Goods} from "../foraging";
import {Cause, Causes, InFate, InFates, OutFate, OutFates} from "./ending";
import {Note, Sign, Signs} from "./knocks";
import type {FacilityKind} from "../mapGuide";
import type {Seen} from "./guide";
import {Wakings, Woken} from "./sleep";
import type {GoalState} from "./goals";
import type {Scenario} from "./scenario";
import type {Level} from "./shopping";

/** How somebody takes it: has heard nothing, does not know what to think, believes it, is beside themselves */
export type Mood = 'unheard' | 'unsure' | 'believes' | 'panics';
export const Moods: Mood[] = ['unheard', 'unsure', 'believes', 'panics'];

export interface Comment {
	who: string;
	text: string;
	/** Written once this event has begun; without one, together with the post */
	event?: string;
}

export interface Post {
	id: string;
	app: string;
	/** There once this event has begun; without one, from the start */
	event?: string;
	who: string;
	text: string;
	/** A name of `videos` */
	video?: string;
	comments?: Comment[];
}

/** What is to be read and heard at a shop or a filling station (W3) */
export interface ShopWords {
	/** What each shelf looks like, after the name of what stands on it */
	levels: Record<Level, string>;
	goods: Record<Goods, string>;
	bag: string;
	take: string;
	allGone: string;
	/** Before the list of how many of each one may take, and after the name of what one has had one's share of */
	rationed: string;
	hadYours: string;
	/** What those in line say, from the event of that name on */
	line: Record<LineEvent, string[]>;
	/** Those two say these one after the other */
	quarrels: {who: string; text: string}[][];
}

export interface FuelWords {
	name: string;
	/** The gauge, and what is to be read when it is empty */
	tank: string;
	dry: string;
	fill: string;
	/** `{n}` is a number */
	ahead: string;
	filling: string;
	open: string;
	queue: string;
	gone: string;
}

/** What a button says, and the smaller line under it */
type ButtonWords = [string, string];

/** Who comes to the door, and what is said and written about it (W4). `{name}`, `{n}` and the like are filled in */
export interface KnockWords {
	heard: string;
	/** The back room is taken */
	full: string;
	goSee: string;
	title: string;
	/** Three of the signs are to be seen or heard at once; `slip` is in the answers */
	seen: Record<Exclude<Sign, 'slip'> | 'cut' | 'none', string[]>;
	buttons: Record<'ask' | 'letIn' | 'shutIn' | 'sendAway', ButtonWords>;
	/** What somebody says at the door, and to two questions: `slip` does not fit with the rest */
	stories: {plea: string; asks: {ask: string; ok: string; slip: string}[]}[];
	replies: Record<'letIn' | 'shutIn' | 'sendAway' | 'left', string[]>;
	inside: Record<'well' | 'unwell' | 'hungry' | 'freed' | 'upset', string[]>;
	room: Record<'title' | 'since' | 'calm' | 'banging', string> & Record<'time' | 'ask' | 'open' | 'openTurned' | 'shut', ButtonWords> & {
		answers: Record<'well' | 'unwell' | 'long', string[]>;
	};
	news: Record<'meals' | 'water' | 'tip' | 'tipNone' | 'turned' | 'turnedShut' | 'fled', string>;
	posts: Record<string, Omit<Post, 'id' | 'event'>>;
	/** Of neighbours who hold it against the player that somebody was sent away */
	cold: string[];
	/** Somebody at the door sees one of the dead come (W5) */
	scared: string;
	home: Record<'title' | 'stash' | 'full' | 'mouths' | 'nothing' | 'hungry' | 'hungryNote' | 'inTrunk' | 'none', string> &
		Record<'eat' | 'store' | 'take', ButtonWords>;
	neighbour: {title: string; knock: ButtonWords; hurt: string[]; calm: string[]; afraid: string[]; nobody: string};
}

/** The dark, the lamp of the house and the front door (W5) */
export interface NightWords {
	/** Before it gets dark: on the days when one of them may come, on the last day, and when the lamp burns */
	dusk: Record<'stray' | 'gone' | 'lamp', string>;
	lamp: Record<'isOn' | 'isOff' | 'seen', string> & Record<'on' | 'off', ButtonWords>;
	door: Record<'title' | 'holds' | 'weak' | 'helped' | 'quiet' | 'broken' | 'gone' | 'loose' | 'later' | 'spoils' | 'spoilt', string> & Record<'mend', ButtonWords>;
}

/** The street as it goes down (W6) */
export interface TownWords {
	/** Once, when that event begins: from the radio, or over the wall */
	said: Record<string, string>;
	/** In the place of the goods, at a shop that is no longer open */
	shops: Record<'closed' | 'pried' | 'burnt', [string, string]>;
	/** What the barrier and the one who asks are called; what is asked, with two answers each; and what is said to who may go on, and to who was asked already */
	roadblock: {title: [string, string]; asks: {ask: string; answers: ButtonWords[]}[]; pass: string; known: string};
	/** Who says it, and what, when a car is taken: somebody who sees it, and its driver */
	theft: Record<'seen' | 'driver', [string, string]>;
	noPower: [string, string];
	thirst: Record<'title' | 'gauge' | 'none', string> & Record<'drink', ButtonWords>;
}

/** What to do now (W7) */
export interface GoalWords {
	/** Once, when a new game begins: who one is and how long it has to be stood */
	intro: string;
	now: string;
	today: string;
	/** When nothing is left to do */
	none: string;
	states: Record<GoalState, string>;
	/** `{n}` metres, and `{n}` kilometres */
	distance: [string, string];
	here: string;
	/** By the `words` of a goal, or its id: what it says, and how it is done. `{water}` and `{food}` are how far one is */
	items: Record<string, ButtonWords>;
}

/** The boot of a car (W8). `{n}` and `{size}` are portions */
export type TrunkWords = Record<'title' | 'count' | 'holds' | 'empty' | 'full' | 'bagFull', string> & Record<'put' | 'take', ButtonWords>;

/** Beside the bed or the sofa, and on waking up (W8) */
export interface SleepWords {
	title: string;
	lie: ButtonWords;
	/** In the place of the button on the last night */
	notNow: string;
	asleep: string;
	getUp: string;
	woken: Record<Woken, string>;
}

/** What one can say: on the button, under it, and what they answer */
type Option = [string, string, string];

/** The neighbourhood watch (W8) */
export interface PatrolWords {
	title: string;
	help: Record<'comes' | 'hello' | 'ask', string> & Record<'accept' | 'decline', Option>;
	ledger: Record<'comes' | 'hello' | 'ask', string> & Record<'honest' | 'less' | 'silent', Option>;
	/** When nobody talks to them, and what they have put down */
	nobody: string;
	carried: string;
}

/** How it ends (W8) */
export interface EndingWords {
	won: {title: string; lead: string};
	lost: {title: string; causes: Record<Cause, string>};
	rows: Record<'until' | 'takenIn' | 'sentAway' | 'patrol', string>;
	nobody: string;
	takenIn: Record<InFate, string>;
	sentAway: Record<OutFate, string>;
	/** By the answer to the question how much there is in the house; `none`: they never asked */
	patrol: Record<'honest' | 'less' | 'silent' | 'ignored' | 'none', string>;
	goOn: string;
	again: string;
}

export type LineEvent = 'hoarding' | 'panicBuying' | 'rationing';
export const LineEvents: LineEvent[] = ['hoarding', 'panicBuying', 'rationing'];

/** What is on the maps, and being led somewhere (W9) */
export interface GuideWords {
	kinds: Record<FacilityKind, string>;
	/** Why it is no use going there, after the name */
	seen: Record<Seen, string>;
	home: string;
	car: string;
	me: string;
	target: string;
	way: string;
	/** To be led there, and not any more */
	lead: string;
	stop: string;
	/** `{kind}` */
	to: string;
	/** There is a way, `{distance}`; there is none */
	along: string;
	straight: string;
	noSignal: string;
}

export interface Words {
	/** What each app is called; `social` has names of people, the others are one sender */
	apps: Record<string, string>;
	/** What is to be seen in each video, for whoever cannot see it */
	videos: Record<string, string>;
	posts: Post[];
	talk: Record<Mood, string[]>;
	shop: ShopWords;
	fuel: FuelWords;
	knock: KnockWords;
	night: NightWords;
	town: TownWords;
	goals: GoalWords;
	guide: GuideWords;
	trunk: TrunkWords;
	sleep: SleepWords;
	patrol: PatrolWords;
	ending: EndingWords;
}

export const getWords = (): Words => raw as unknown as Words;

/** 0..1, always the same for the same words */
function getShare(text: string): number {
	let hash = 0x811C9DC5;

	for (let i = 0; i < text.length; i++) {
		hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
	}

	return (Math.imul(hash ^ (hash >>> 15), 0x85EBCA6B) >>> 0) / 2 ** 32;
}

/** 估：so many times those who believe it have heard of it */
const HeardOf = 3;

/** One neighbour, when this share of the area believes it. The same one is always early or always late, and never goes back */
export function getMood(id: string, believers: number): Mood {
	const late = getShare(`${id} hears`);

	return late < 2 * believers - 1 ? 'panics' : late < believers ? 'believes' : late < HeardOf * believers ? 'unsure' : 'unheard';
}

export const moodOf = (scenario: Scenario, story: Story, area: string, id: string): Mood => (
	getMood(id, getBelievers(scenario, story, area))
);

/** What this one says when met for the `time`th time (from 0): not the same twice in a row */
export function getLine(words: Words, id: string, mood: Mood, time: number): string {
	const lines = words.talk[mood];

	return lines[(Math.floor(getShare(`${id} says`) * lines.length) + time) % lines.length];
}

/** The next thing to be heard at a shop: of the latest that has begun, or a line of a quarrel. `time` counts from 0 */
export function getLineTalk({shop}: Words, events: string[], time: number): {who: string; text: string} | null {
	if (events.includes('queueFights')) {
		const all = shop.quarrels.flat();

		return all[time % all.length];
	}

	const event = [...LineEvents].reverse().find(name => events.includes(name));

	return event ? {who: '', text: shop.line[event][time % shop.line[event].length]} : null;
}

export const fillIn = (text: string, n: number): string => text.replace('{n}', String(n));

/** The same for more than one word */
export const fillAll = (text: string, values: Record<string, string | number>): string => (
	text.replace(/\{(\w+)\}/g, (all, name) => name in values ? String(values[name]) : all)
);

/** One of these, always the same for the same share */
export const pick = <T>(list: readonly T[], share: number): T => list[Math.min(list.length - 1, Math.floor(share * list.length))];

/** What the neighbours wrote about those who came to the door, as posts of the phone; what they begin with is `begunBy` */
export function getNotePosts({knock}: Words, notes: Note[], nameOf: (guest: string) => string): Post[] {
	return notes.filter(({post}) => knock.posts[post]).map(note => {
		const {text, comments = [], ...rest} = knock.posts[note.post];
		const values = {name: nameOf(note.guest)};
		const id = `knock ${note.post} ${note.guest}`;

		return {
			...rest, id, event: id, text: fillAll(text, values),
			comments: comments.map(comment => ({...comment, text: fillAll(comment.text, values)}))
		};
	});
}

export const getNoteDays = (notes: Note[]): Begun => Object.fromEntries(
	notes.map(({post, guest, day}) => [`knock ${post} ${guest}`, day])
);

/** A post as it is now: only the comments that have been written, and the day it came */
export interface Shown extends Post {
	comments: Comment[];
	day: number;
}

type Begun = Record<string, number>;

const isThere = ({event}: {event?: string}, begun: Begun): boolean => event === undefined || begun[event] !== undefined;

/** Everything on the phone, the newest first. What has come once stays */
export const getFeed = ({posts}: Words, begun: Begun): Shown[] => posts
	.map((post, at) => ({post, at, day: post.event ? begun[post.event] : 0}))
	.filter(({post}) => isThere(post, begun))
	.sort((a, b) => b.day - a.day || b.at - a.at)
	.map(({post, day}) => ({...post, day, comments: (post.comments ?? []).filter(comment => isThere(comment, begun))}));

export interface Notice {
	key: string;
	/** The post it leads to */
	post: string;
	title: string;
	text: string;
	day: number;
}

/** What the phone has buzzed for so far, the oldest first: a post that came, and new comments under an older one */
export function getNotices(words: Words, begun: Begun): Notice[] {
	const notices: Notice[] = [];

	for (const post of words.posts) {
		if (!post.event || !isThere(post, begun)) {
			continue;
		}

		// what is there from the first moment on was there before: no buzz for it
		if (begun[post.event] > 1.5 / StepsPerDay) {
			notices.push({key: post.id, post: post.id, title: `${words.apps[post.app]}　${post.who}`, text: post.text, day: begun[post.event]});
		}

		for (const event of new Set((post.comments ?? []).map(comment => comment.event))) {
			if (event && event !== post.event && begun[event] !== undefined) {
				const [first] = post.comments.filter(comment => comment.event === event);

				notices.push({
					key: `${post.id} ${event}`, post: post.id, title: `${words.apps[post.app]}　你看過的貼文有新留言`,
					text: `${first.who}：${first.text}`, day: Math.max(begun[event], begun[post.event])
				});
			}
		}
	}

	return notices.map((notice, at) => ({notice, at})).sort((a, b) => a.notice.day - b.notice.day || a.at - b.at).map(({notice}) => notice);
}

/** Mistakes in the words, each with where it is; none for a good file */
export function findWordMistakes({apps, videos, posts, talk, shop, fuel, knock, night, town, goals, trunk, sleep, patrol, ending}: Words, {events, goals: list}: Scenario): string[] {
	const mistakes: string[] = [];
	const names = new Set(events.map(({id}) => id));
	const ids = new Set<string>();
	const need = (isGood: unknown, text: string): void => {
		if (!isGood) {
			mistakes.push(text);
		}
	};

	for (const {id, app, event, who, text, video, comments = []} of posts) {
		need(!ids.has(id), `posts ${id}：名字重複`);
		ids.add(id);
		need(apps[app], `posts ${id}：沒有 ${app} 這個 app`);
		need(event === undefined || names.has(event), `posts ${id}：沒有 ${event} 這件事`);
		need(who && text, `posts ${id}：沒有人名或內文`);
		need(video === undefined || videos[video], `posts ${id}：沒有 ${video} 這支影片`);

		for (const [i, comment] of comments.entries()) {
			need(comment.who && comment.text, `posts ${id} 留言 ${i + 1}：沒有人名或內文`);
			need(comment.event === undefined || names.has(comment.event), `posts ${id} 留言 ${i + 1}：沒有 ${comment.event} 這件事`);
		}
	}

	for (const mood of Moods) {
		need(talk[mood]?.length > 1 && talk[mood].every(Boolean), `talk ${mood}：至少要兩句`);
	}

	for (const [where, part, names] of [
		['shop.levels', shop?.levels, ['full', 'less', 'few', 'none']], ['shop.goods', shop?.goods, ['food', 'water', 'medicine']],
		['shop', shop, ['bag', 'take', 'allGone', 'rationed', 'hadYours']],
		['fuel', fuel, ['name', 'tank', 'dry', 'fill', 'ahead', 'filling', 'open', 'queue', 'gone']]
	] as [string, Record<string, unknown>, string[]][]) {
		names.forEach(name => need(typeof part?.[name] === 'string' && part[name], `${where} ${name}：沒有字`));
	}

	for (const event of LineEvents) {
		need(shop?.line?.[event]?.length > 1 && shop.line[event].every(Boolean), `shop.line ${event}：至少要兩句`);
	}

	need(shop?.quarrels?.length > 0 && shop.quarrels.every(lines => lines.length > 1 && lines.every(({who, text}) => who && text)),
		'shop.quarrels：至少一段，每段兩句以上，要有誰說的');

	const texts = (where: string, part: unknown, names: string[], least: number = 0): void => {
		for (const name of names) {
			const value = (part as Record<string, unknown>)?.[name];
			const isGood = least ? Array.isArray(value) && value.length >= least && value.every(text => typeof text === 'string' && text) :
				typeof value === 'string' && value;

			need(isGood, `${where} ${name}：${least ? `至少要 ${least} 句` : '沒有字'}`);
		}
	};

	texts('knock', knock, ['heard', 'full', 'goSee', 'title', 'scared']);
	texts('night.dusk', night?.dusk, ['stray', 'gone', 'lamp']);
	texts('night.lamp', night?.lamp, ['isOn', 'isOff', 'seen']);
	texts('night.lamp', night?.lamp, ['on', 'off'], 2);
	texts('night.door', night?.door, ['title', 'holds', 'weak', 'helped', 'quiet', 'broken', 'gone', 'loose', 'later', 'spoils', 'spoilt']);
	texts('night.door', night?.door, ['mend'], 2);
	texts('knock.seen', knock?.seen, [...Signs.filter(sign => sign !== 'slip'), 'cut', 'none'], 1);
	texts('knock.buttons', knock?.buttons, ['ask', 'letIn', 'shutIn', 'sendAway'], 2);
	texts('knock.replies', knock?.replies, ['letIn', 'shutIn', 'sendAway', 'left'], 1);
	texts('knock.inside', knock?.inside, ['well', 'unwell', 'hungry', 'freed', 'upset'], 2);
	texts('knock.room', knock?.room, ['title', 'since', 'calm', 'banging']);
	texts('knock.room', knock?.room, ['time', 'ask', 'open', 'openTurned', 'shut'], 2);
	texts('knock.room.answers', knock?.room?.answers, ['well', 'unwell', 'long'], 2);
	texts('knock.news', knock?.news, ['meals', 'water', 'tip', 'tipNone', 'turned', 'turnedShut', 'fled']);
	texts('knock', knock, ['cold'], 2);
	texts('knock.home', knock?.home, ['title', 'stash', 'full', 'mouths', 'nothing', 'hungry', 'hungryNote', 'inTrunk', 'none']);
	texts('knock.home', knock?.home, ['eat', 'store', 'take'], 2);
	texts('knock.neighbour', knock?.neighbour, ['title', 'nobody']);
	texts('knock.neighbour', knock?.neighbour, ['knock', 'hurt', 'calm', 'afraid'], 2);
	need(knock?.stories?.length > 1, 'knock.stories：至少兩個人');
	(knock?.stories ?? []).forEach(({plea, asks}, i) => need(
		plea && asks?.length === 2 && asks.every(({ask, ok, slip}) => ask && ok && slip && ok !== slip), `knock.stories ${i + 1}：要有來意和兩個問題，各有兩種回答`
	));

	Object.entries(town?.said ?? {}).forEach(([event, text]) => need(names.has(event) && text, `town.said ${event}：沒有這件事或沒有字`));
	texts('town.shops', town?.shops, ['closed', 'pried', 'burnt'], 2);
	texts('town', town, ['noPower'], 2);
	texts('town.roadblock', town?.roadblock, ['pass', 'known']);
	texts('town.roadblock', town?.roadblock, ['title'], 2);
	need(town?.roadblock?.asks?.length === 2 && town.roadblock.asks.every(({ask, answers}) => ask && answers?.length === 2 && answers.every(all => all.length === 2 && all.every(Boolean))),
		'town.roadblock.asks：要有兩個問題，各有兩個回答');
	texts('town.theft', town?.theft, ['seen', 'driver'], 2);
	texts('town.thirst', town?.thirst, ['title', 'gauge', 'none']);
	texts('town.thirst', town?.thirst, ['drink'], 2);

	texts('trunk', trunk, ['title', 'count', 'holds', 'empty', 'full', 'bagFull']);
	texts('trunk', trunk, ['put', 'take'], 2);
	texts('sleep', sleep, ['title', 'notNow', 'asleep', 'getUp']);
	texts('sleep', sleep, ['lie'], 2);
	texts('sleep.woken', sleep?.woken, Wakings);
	texts('patrol', patrol, ['title', 'nobody', 'carried']);
	texts('patrol.help', patrol?.help, ['comes', 'hello', 'ask']);
	texts('patrol.help', patrol?.help, ['accept', 'decline'], 3);
	texts('patrol.ledger', patrol?.ledger, ['comes', 'hello', 'ask']);
	texts('patrol.ledger', patrol?.ledger, ['honest', 'less', 'silent'], 3);
	texts('ending', ending, ['nobody', 'goOn', 'again']);
	texts('ending.won', ending?.won, ['title', 'lead']);
	texts('ending.lost', ending?.lost, ['title']);
	texts('ending.lost.causes', ending?.lost?.causes, Causes);
	texts('ending.rows', ending?.rows, ['until', 'takenIn', 'sentAway', 'patrol']);
	texts('ending.takenIn', ending?.takenIn, InFates);
	texts('ending.sentAway', ending?.sentAway, OutFates);
	texts('ending.patrol', ending?.patrol, ['honest', 'less', 'silent', 'ignored', 'none']);

	texts('goals', goals, ['intro', 'now', 'today', 'none', 'here']);
	texts('goals.states', goals?.states, ['done', 'missed', 'now', 'open', 'later']);
	texts('goals', goals, ['distance'], 2);
	const wanted = new Set(list.map(({id, words}) => words ?? id));
	texts('goals.items', goals?.items, [...wanted], 2);
	Object.keys(goals?.items ?? {}).forEach(name => need(wanted.has(name), `goals.items ${name}：沒有這個目標`));

	for (const {id, words, done} of list) {
		const [text = ''] = goals?.items?.[words ?? id] ?? [];
		const counted = Object.keys(done?.have ?? done?.bought ?? {});
		need((text.match(/\{(\w+)\}/g) ?? []).every(mark => counted.includes(mark.slice(1, -1))), `goals.items ${words ?? id}：有一個數字目標裡沒有`);
	}

	for (const name of ['missed', 'fled', 'turnedOutside', 'bittenOutside', 'takenIn']) {
		const post = knock?.posts?.[name];
		need(post && apps[post.app] && post.who && post.text && (post.comments ?? []).every(({who, text}) => who && text), `knock.posts ${name}：少了什麼`);
	}

	return mistakes;
}
