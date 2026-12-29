// How it starts: somebody bites people at the airport, far from this small town. Pure data and a clock, no three.js, so it can be tested with node.
// The street has one ordinary day before the dead come. Where the sickness comes from is never said. All names are made up except the airport.
export let DAY = 240;                                         // seconds of play in one day; the map sets it from its tuning (#416)

/** at: seconds since the start; news is what the phone shows, event is what changes on the street */
export const EVENTS = [
	{at: 8, news: ['快訊', '桃園機場有旅客咬傷人，入境大廳暫時封閉']},
	{at: 55, news: ['即時', '被咬的地勤送醫後攻擊護理師。官員：個案，請民眾不要搶購']},
	{at: 80, event: 'worried'},
	{at: 110, news: ['社會', '國道南下車多，不少人提早返鄉']},
	{at: 130, event: 'returnee'},
	{at: 165, news: ['快訊', '北部三家醫院停收急診，原因沒有說明']},
	{at: 180, event: 'careful_home'},
	{at: DAY, event: 'night'},
	{at: DAY + 6, news: ['警報', '請留在家中，鎖好門窗。不要靠近被咬的人']},
	{at: DAY + 14, event: 'dead'}
];

/** Another length of day: what happens when it ends moves with it */
export function setDay(seconds) {
	for (const e of EVENTS) if (e.at >= DAY) e.at += seconds - DAY;
	DAY = seconds;
}

/** What the neighbours say when you walk up to them: first day, after the second report, and once it is here */
export const LINES = {
	easy: [['早啊，吃飽沒？', '機場那個喔？新聞都嘛亂報。', '機場離這裡那麼遠，免驚啦。'], ['你臉色那麼難看，沒睡飽喔？', '又要叫人去搶衛生紙了啦，每次都這樣。', '戴口罩？熱死人，我才不要。'], ['那個人是喝醉了吧？', '我去跟他講兩句，叫他回家。']],
	careful: [['那個新聞你看了沒？我覺得怪怪的。', '不好意思，站遠一點講。'], ['你的手……怎麼了嗎？', '我東西買一買就要回去關門了。', '不要靠那麼近，拜託。'], ['不要過來！', '你有沒有被咬？手給我看！']],
	hoard: ['買這麼多喔？你家要開店？', '你也在屯喔？笑死。', '吃到過期啦你。'],
	cut: ['這個喔？鐵皮割到的，抹口水就好了。', '沒事啦，做工的誰沒割過。'],
	month: [['還活著就好。', '吃的剩不多了。', '晚上燈關掉，不要出聲。'], ['那邊別去，人很多……你知道我說哪種人。', '有看到藥的話跟我講。']].flat(),
	returnee: ['我從北部回來的，塞了六個小時。', '手喔？搬行李夾到的……沒什麼。', '不要一直看我的手啦。']
};

export const stage = time => time < 55 ? 0 : time < DAY ? 1 : 2;
// The time of day (#534). One clock for the sky, the dead and the lit windows: a new game opens at 17:00, the dark
// comes at 18:30 and takes the biggest part of the day. Each part of the day has its own share of `DAY` seconds, so
// the evening is slow enough to learn the gun in, the night long and the light hours quick (lib/game/night.ts).
export let DUSK_SHARE = 0.23, NIGHT_SHARE = 0.6;
/** Minutes of the clock: where a new game opens, where the dark comes and where it goes */
export const START = 17 * 60, DUSK = 18 * 60 + 30, DAWN = 5 * 60 + 30;
const Day = 24 * 60;

export function setNight(dusk, night) {
	DUSK_SHARE = dusk;
	NIGHT_SHARE = night;
}

/** 0 to 1440 */
export const minutes = time => {
	const f = (time % DAY) / DAY;
	if (f < DUSK_SHARE) return START + f / DUSK_SHARE * (DUSK - START);
	if (f < DUSK_SHARE + NIGHT_SHARE) return (DUSK + (f - DUSK_SHARE) / NIGHT_SHARE * (Day - DUSK + DAWN)) % Day;
	return DAWN + (f - DUSK_SHARE - NIGHT_SHARE) / (1 - DUSK_SHARE - NIGHT_SHARE) * (START - DAWN);
};

/** The other way round: seconds into a day at which the clock shows `m` */
export const secondsAt = m => {
	const since = (m - START + Day) % Day;
	const dusk = DUSK - START, night = Day - DUSK + DAWN;
	if (since < dusk) return since / dusk * DUSK_SHARE * DAY;
	if (since < dusk + night) return (DUSK_SHARE + (since - dusk) / night * NIGHT_SHARE) * DAY;
	return (DUSK_SHARE + NIGHT_SHARE + (since - dusk - night) / (START - DAWN) * (1 - DUSK_SHARE - NIGHT_SHARE)) * DAY;
};

export const clock = time => {
	// a hair more: 18:30 must not read 18:29
	const m = Math.floor(minutes(time) + 1e-6) % Day;
	return `第 ${Math.floor(time / DAY) + 1} 天 ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** @param on {news(kind, text, clock), event(name)}  @param start seconds already played: what happened before is in `read` but not told again */
export function createStory(on, start = 0, events = EVENTS) {
	const past = events.filter(e => e.at <= start);
	let next = past.length;
	const story = {time: start, read: past.filter(e => e.news).map(e => [clock(e.at), ...e.news]).reverse(), update(dt) {
		story.time += dt;
		while (next < events.length && events[next].at <= story.time) { const e = events[next++]; if (e.news) { story.read.unshift([clock(e.at), ...e.news]); on.news(...e.news, clock(e.at)); } if (e.event) on.event(e.event); }
	}, stage: () => stage(story.time), clock: () => clock(story.time)};
	return story;
}

/** The next thing this person says; never the same line twice in a row */
export function lineFor(person, at) {
	const list = person.lines ? LINES[person.lines] : LINES[person.careful ? 'careful' : 'easy'][at]; person.said = ((person.said ?? person.seed) + 1) % list.length; return list[person.said];
}
