// The song search of the KTV room (#1480, docs/ktv.md). GET /api/ktv?q=words -> {songs: [{id, title, channel, seconds}]}, or {songs: [], why, again}:
//   'off' no key or no database, 'full' today's searches are used up, 'busy' somebody asks for the same just now, 'down' no answer of YouTube;
//   again = seconds until it is worth asking again.
// Only videos of the channels of src/resources/ktv.json that may be embedded. The key is the encrypted variable YT_API_KEY of the Pages project:
// never in the code, never in an answer. The answers are kept on D1 (binding BOARD), for no more than the 30 days YouTube allows.
import {guard} from '../_lib/partmoor-guard.js';
import * as settings from '../../src/resources/ktv.json';
import {cleanQuery, parseSeconds} from '../../src/lib/ktv/songs';

const Api = 'https://www.googleapis.com/youtube/v3';
const DayMs = 864e5;
/** YouTube's rule for what it told: developer policies III.E.4 */
const KeepMs = 29 * DayMs;
const TimeoutMs = 8000;
/** Whoever asks for the others; should that one die, the words are free again after this */
const TurnMs = 20000;
const RestMs = {down: 60000, full: 3600000};
/** The row that stands for every search. No words look like it: they are cleaned */
const All = '*';
const Tables = [
	'CREATE TABLE IF NOT EXISTS ktv_search(q TEXT PRIMARY KEY,at INTEGER NOT NULL,rest INTEGER NOT NULL,data TEXT NOT NULL) WITHOUT ROWID',
	'CREATE TABLE IF NOT EXISTS pm_day(name TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(name,day)) WITHOUT ROWID' // the one of the guard
];
const ready = new WeakSet();

class Stop extends Error {
	constructor(why, restMs = RestMs[why]) {
		super(why);
		this.why = why;
		this.restMs = restMs;
	}
}

const answer = (body, {seconds = 0, status = 200} = {}) => new Response(JSON.stringify(body), {status, headers: {
	'content-type': 'application/json; charset=utf-8', 'cache-control': seconds ? `public, max-age=${Math.ceil(seconds)}` : 'no-store'
}});

/** YouTube's day: it ends at midnight on its own coast */
const getDay = now => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Los_Angeles'}).format(now);

/** Takes one search out of today's share in one step, so that it is never passed however many copies of this run */
async function spend(db, now) {
	const name = 'tiecuo/ktv-youtube';
	const {results: [row]} = await db.prepare(
		'INSERT INTO pm_day(name,day,n) VALUES(?1,?2,1) ON CONFLICT(name,day) DO UPDATE SET n=n+1 WHERE n<?3 RETURNING n'
	).bind(name, getDay(now), settings.searchesPerDay).all();

	if (!row) {
		throw new Stop('full');
	}

	// the first of the day tidies up
	if (row.n === 1) {
		await db.batch([
			db.prepare('DELETE FROM pm_day WHERE name=?1 AND day<?2').bind(name, getDay(now - 14 * DayMs)),
			db.prepare('DELETE FROM ktv_search WHERE at<?1 AND rest<?2').bind(now - KeepMs, now)
		]);
	}
}

async function youtube(path, query, {key, referer, signal}) {
	let said, response;

	try {
		// a key that is kept to some sites asks who it is
		response = await fetch(`${Api}/${path}?${new URLSearchParams({...query, key})}`, {headers: {referer}, signal});
		said = await response.json();
	} catch {
		throw new Stop('down');
	}

	if (!response.ok) {
		const reason = said?.error?.errors?.[0]?.reason ?? '';

		// the reason only: the address has the key in it
		console.error('ktv: YouTube', path, response.status, reason);
		throw new Stop(/quota|limit/i.test(reason) ? 'full' : 'down');
	}

	return Array.isArray(said?.items) ? said.items : [];
}

/** One search, and one look at all it found: length, country, whether it may stand on another page */
async function search(q, call) {
	const found = await youtube('search', {
		part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', regionCode: 'TW', relevanceLanguage: 'zh-Hant', maxResults: 50, q
	}, call);
	const ids = found.map(({id}) => id?.videoId).filter(id => /^[\w-]{11}$/.test(id));

	if (!ids.length) {
		return [];
	}

	const videos = new Map((await youtube('videos', {part: 'snippet,contentDetails,status', id: ids.join(), maxResults: 50}, call)).map(video => [video.id, video]));

	return ids.map(id => videos.get(id)).filter(video => {
		const {blocked, allowed} = video?.contentDetails?.regionRestriction ?? {};

		return video?.status?.embeddable && video.status.privacyStatus === 'public' && (video.snippet.liveBroadcastContent ?? 'none') === 'none' &&
			!blocked?.includes('TW') && (!allowed || allowed.includes('TW'));
	}).map(({id, snippet, contentDetails}) => ({
		id, title: snippet.title, channel: snippet.channelTitle, channelId: snippet.channelId, seconds: parseSeconds(contentDetails.duration)
	}));
}

/** All that was found is kept, and sorted out here: a new channel in the list needs no new search */
function pick(found) {
	const {channels, seconds: [least, most]} = settings;
	const official = new Set(channels.map(({id}) => id));

	return found.filter(({channelId, seconds}) => official.has(channelId) && seconds >= least && seconds <= most)
		.map(({id, title, channel, seconds}) => ({id, title, channel, seconds}));
}

async function look(q, db, call) {
	const now = Date.now();
	const not = (why, ms) => answer({songs: [], why, again: Math.max(3, Math.ceil(ms / 1000))});
	const give = ({at, found}) => answer({songs: pick(found)}, {seconds: Math.min(3600, Math.max(60, (at + settings.freshDays * DayMs - now) / 1000))});

	if (!ready.has(db)) {
		await db.batch(Tables.map(table => db.prepare(table)));
		ready.add(db);
	}

	const {results} = await db.prepare('SELECT q,at,rest,data FROM ktv_search WHERE q IN (?1,?2)').bind(q, All).all();
	const mine = results.find(row => row.q === q);
	const everyone = results.find(row => row.q === All);
	const old = mine?.data && now - mine.at < KeepMs ? {at: mine.at, found: JSON.parse(mine.data)} : null;

	if (old && now - old.at < settings.freshDays * DayMs) {
		return give(old);
	}

	const fallBack = (why, ms) => old ? give(old) : not(why, ms);

	if (everyone?.rest > now) {
		return fallBack(everyone.data, everyone.rest - now);
	}

	// one asks for all who want the same words
	const turn = await db.prepare(
		"INSERT INTO ktv_search(q,at,rest,data) VALUES(?1,0,?2,'') ON CONFLICT(q) DO UPDATE SET rest=?2 WHERE rest<=?3 RETURNING q"
	).bind(q, now + TurnMs, now).all();

	if (!turn.results.length) {
		return fallBack('busy', 3000);
	}

	try {
		await spend(db, now);
		const found = await search(q, {...call, signal: AbortSignal.timeout(TimeoutMs)});

		await db.prepare('UPDATE ktv_search SET at=?2,rest=0,data=?3 WHERE q=?1').bind(q, now, JSON.stringify(found)).run();
		return give({at: now, found});
	} catch (e) {
		if (!(e instanceof Stop)) {
			throw e;
		}

		// one failure is enough for all words: asking on would only use up the day
		await db.batch([
			db.prepare('INSERT INTO ktv_search(q,at,rest,data) VALUES(?1,?2,?3,?4) ON CONFLICT(q) DO UPDATE SET at=?2,rest=?3,data=?4').bind(All, now, now + e.restMs, e.why),
			db.prepare('UPDATE ktv_search SET rest=0 WHERE q=?1').bind(q)
		]);
		return fallBack(e.why, e.restMs);
	}
}

export async function onRequest({request, env}) {
	if (request.method !== 'GET') {
		return answer({error: 'method'}, {status: 405});
	}

	const url = new URL(request.url);
	const q = cleanQuery(url.searchParams.get('q') ?? '');

	if (!q) {
		return answer({error: 'q'}, {status: 400});
	}

	// the searches are few: no other site gets any of them
	if (!['same-origin', null].includes(request.headers.get('sec-fetch-site'))) {
		return answer({error: 'site'}, {status: 403});
	}

	if (!env.YT_API_KEY || !env.BOARD) {
		return answer({songs: [], why: 'off', again: 3600});
	}

	const no = await guard(request, env.BOARD, {game: 'tiecuo', what: 'ktv', perMinute: 15, perDay: 3000});

	if (no) {
		return no;
	}

	try {
		return await look(q, env.BOARD, {key: env.YT_API_KEY, referer: `${url.origin}/`});
	} catch (e) {
		// the database is out: without its count nothing may be asked outside
		console.error('ktv', e?.message);
		return answer({songs: [], why: 'down', again: 60});
	}
}
