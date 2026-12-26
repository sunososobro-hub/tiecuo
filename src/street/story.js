// How it starts: somebody bites people at the airport, far from this small town. Pure data and a clock, no three.js, so it can be tested with node.
// The street has one ordinary day before the dead come. Where the sickness comes from is never said. All names are made up except the airport.
export let DAY = 240;                                         // seconds of play in one day; the map sets it from its tuning (#416)
export const OPEN = 8 * 60, CLOSE = 18 * 60;                  // the minutes of the clock a day stands for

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
// Day one is an ordinary 08:00-18:00. From day two each day starts at night (the first
// NightShare of it, src/lib/game/night.ts), so the clock runs 19:00-05:00 through the
// dark and 05:00-19:00 through the light, continuous across the day boundary (#404).
export const NIGHT_SHARE = 0.3, DUSK = 19 * 60, DAWN = 5 * 60;
export const clock = time => {
	const day = Math.floor(time / DAY), f = (time % DAY) / DAY;
	let m;
	if (day === 0) m = OPEN + f * (CLOSE - OPEN);
	else if (f < NIGHT_SHARE) m = DUSK + f / NIGHT_SHARE * (24 * 60 - DUSK + DAWN);
	else m = DAWN + (f - NIGHT_SHARE) / (1 - NIGHT_SHARE) * (DUSK - DAWN);
	m = Math.floor(m) % (24 * 60);
	return `第 ${day + 1} 天 ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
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
