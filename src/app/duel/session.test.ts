import session, {RetryMs} from './session';
import {applyDuel, createRound, describeDropped, DuelVersion, retell} from '../../lib/game/duel';

jest.mock('../debug', () => ({playApart: jest.fn()}));
jest.mock('../menu/menuState', () => ({__esModule: true, default: {close: jest.fn()}}));

/** The line as the browser part of the rooms sees it; the test plays the server */
class Line {
	public static all: Line[] = [];
	public readyState = 1;
	public sent: string[] = [];
	public onmessage: (e: {data: string}) => void;
	public onclose: (e: {code: number}) => void;

	public constructor(public readonly url: string) {
		Line.all.push(this);
	}

	public send(data: string): void {
		this.sent.push(data);
	}

	public close(): void {
		this.readyState = 3;
	}

	public tell(message: object): void {
		this.onmessage({data: JSON.stringify(message)});
	}

	public hi(id: number, players: [number, number][]): void {
		this.tell({t: 'hi', id, key: 'k', host: 1, max: 2, players, shut: false, now: Date.now()});
	}
}

const page = {hidden: false, seen: [] as (() => void)[]};
const last = (): Line => Line.all[Line.all.length - 1];

beforeAll(() => {
	Object.assign(global, {
		WebSocket: Line,
		document: {
			get hidden(): boolean {
				return page.hidden;
			},
			addEventListener: (name: string, run: () => void) => page.seen.push(run),
			removeEventListener: (name: string, run: () => void) => page.seen = page.seen.filter(other => other !== run)
		},
		location: {href: 'https://x.test/'},
		history: {replaceState: jest.fn()}
	});
	applyDuel({on: true, url: 'https://x.test/room'});
});

beforeEach(() => {
	jest.useFakeTimers();
	page.hidden = false;
	Line.all = [];
});

afterEach(() => {
	session.leave();
	jest.useRealTimers();
});

test('tries to get back about as long as the server keeps the seat', () => {
	const total = RetryMs.reduce((sum, wait) => sum + wait, 0);
	expect(total).toBeGreaterThanOrEqual(50000);
	expect(total).toBeLessThanOrEqual(65000);
});

test('the host comes back to a room that was given up: opened again under the same code, once looked at', () => {
	session.open('zombie');
	const {code} = session;
	last().hi(1, [[1, 1]]);
	page.hidden = true;
	last().tell({t: 'no', why: 'none'});
	expect(Line.all).toHaveLength(1);
	expect(session.state).toBe('connecting');

	page.hidden = false;
	page.seen.forEach(run => run());
	expect(Line.all).toHaveLength(2);
	expect(last().url).toContain(`room=${code}`);
	expect(last().url).toContain('new=1');
	expect(page.seen).toHaveLength(0);
	last().hi(1, [[1, 1]]);
	expect(session.state).toBe('waiting');
});

test('cancelled while away: nothing is opened', () => {
	session.open('zombie');
	last().hi(1, [[1, 1]]);
	page.hidden = true;
	last().tell({t: 'no', why: 'none'});
	session.leave();
	expect(session.state).toBe('off');
	expect(page.seen).toHaveLength(0);
});

test('a guest is not given a room of his own, and an idle one is not opened again', () => {
	session.join('ABCDE');
	last().tell({t: 'no', why: 'none'});
	expect(session.why).toBe('none');
	expect(session.state).toBe('off');

	session.open('zombie');
	last().hi(1, [[1, 1]]);
	last().onclose({code: 4003});
	expect(session.why).toBe('idle');
	expect(Line.all).toHaveLength(2);
});

test('a guest whose yes was lost says it again', () => {
	session.join('ABCDE');
	last().hi(2, [[1, 1], [2, 1]]);
	const role = {t: 'msg', from: 1, d: ['role', 'zombie', DuelVersion]};
	last().tell(role);
	last().tell(role);
	expect(session.state).toBe('playing');
	expect(last().sent.filter(data => data.includes('"yes"'))).toHaveLength(2);
});

test('after a drop each side tells again what counts, and the reason is said in the round', () => {
	const survivor = {...createRound('survivor'), bites: 2, winner: 'zombie' as const};
	expect(retell(survivor)).toEqual([['bitten', 2], ['won', 'zombie']]);
	expect(retell({...createRound('zombie'), shots: 7})).toEqual([['hurt', 7]]);
	expect(retell(createRound('zombie'))).toEqual([]);
	expect(describeDropped('none')).toBe('離開太久，房間已經收掉了');
	expect(describeDropped('lost')).toBe('連不上');
});
