// What the phone shows and what the neighbours say in the survival story (#1148). The words are in
// src/resources/survival/words.json, here is only when which of them is there. No drawing.
import * as raw from "~/resources/survival/words.json";
import {StepsPerDay} from "./outbreak";
import {getBelievers, Story} from "./progress";
import type {Goods} from "../foraging";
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

export type LineEvent = 'hoarding' | 'panicBuying' | 'rationing';
export const LineEvents: LineEvent[] = ['hoarding', 'panicBuying', 'rationing'];

export interface Words {
	/** What each app is called; `social` has names of people, the others are one sender */
	apps: Record<string, string>;
	/** What is to be seen in each video, for whoever cannot see it */
	videos: Record<string, string>;
	posts: Post[];
	talk: Record<Mood, string[]>;
	shop: ShopWords;
	fuel: FuelWords;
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
export function findWordMistakes({apps, videos, posts, talk, shop, fuel}: Words, {events}: Scenario): string[] {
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

	return mistakes;
}
