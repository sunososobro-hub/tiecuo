/*
 * What one round of the two-player game costs (#962). Both ends run for real (`session` and `DuelGame`, the copies of partmoor)
 * against the real room server and its gate (tools/duel/worker.js); only the sockets and the storage of Cloudflare are made up
 * here, nothing goes over a network. The figure is the one the gate itself has written down when the room is gone.
 */
import * as fs from 'fs';
import * as path from 'path';

jest.mock('cloudflare:workers', () => ({
	DurableObject: class {
		public constructor(public ctx: unknown, public env: unknown) {}
	}
}), {virtual: true});
jest.mock('../../menu/menuState', () => ({__esModule: true, default: {close: (): void => undefined}}));
jest.mock('../../debug', () => ({playApart: (): void => undefined}));
jest.mock('./DuelHud', () => ({
	__esModule: true,
	default: class {
		public say(): void {}
		public show(): void {}
		public hide(): void {}
		public pass(): void {}
		public end(): void {}
	}
}));

/** Most requests one round may cost. Over it: the PR is red. Set with a little room over what docs/multiplayer.md says */
const RoundBudget = {usual: 65, worst: 95};

const Root = path.join(__dirname, '../../../..');
const readText = (name: string): string => fs.readFileSync(path.join(Root, name), 'utf8');
const FrameMs = 50;
/** m/s of somebody running */
const Speed = 4;

/** The types of jest here are older than jest itself */
const clock = jest as any;

type Data = string;

const realImmediate = setImmediate;
/** Lets every message on its way arrive, then moves the clock */
async function advance(ms: number): Promise<void> {
	await new Promise(resolve => realImmediate(resolve));
	jest.advanceTimersByTime(ms);
	await new Promise(resolve => realImmediate(resolve));
}

/* ---- Cloudflare, as much of it as the room server touches ---- */

/** One end of a socket pair as the server holds it */
class ServerEnd {
	public readyState = 1;
	public owner: any = null;
	public client: FakeSocket = null;
	private attachment: any = null;
	private readonly early: Data[] = [];
	private closedWith: number = null;

	public accept(): void {}

	public serializeAttachment(value: unknown): void {
		this.attachment = value && JSON.parse(JSON.stringify(value));
	}

	public deserializeAttachment(): any {
		return this.attachment && {...this.attachment};
	}

	public send(data: Data): void {
		if (this.client) {
			this.client.receive(data);
		} else {
			this.early.push(data);
		}
	}

	public close(code: number): void {
		if (this.readyState !== 1) {
			return;
		}

		this.readyState = 3;
		this.closedWith = code;
		this.client?.shut(code);
	}

	public connect(client: FakeSocket): void {
		this.client = client;
		this.early.splice(0).forEach(data => client.receive(data));

		if (this.closedWith !== null) {
			client.shut(this.closedWith);
		}
	}
}

let cloud: {env: any; fetch(request: unknown, env: unknown): Promise<any>};

/** What each kind of message is for (#966). Anything not here counts as 其他, so that nothing goes unseen */
const Kinds: Record<string, string[]> = {
	位置: ['at'], 開槍: ['shot', 'hurt'], 咬: ['bite', 'bitten'], 對時: ['time'], 開房進房: ['role', 'yes', 'there', 'go', 'shut', 'bye']
};
let sent: Record<string, number>;

function countSent(data: Data): void {
	const message = JSON.parse(data);
	const kind = message.t === 'msg' ? message.d[0] : message.t;
	const name = Object.keys(Kinds).find(key => Kinds[key].includes(kind)) ?? '其他';
	sent[name] = (sent[name] ?? 0) + 1;
}

class FakeSocket {
	public readyState = 0;
	public onmessage: (event: {data: Data}) => void = null;
	public onclose: (event: {code: number}) => void = null;
	private server: ServerEnd = null;

	public constructor(address: string, protocols: string[]) {
		const headers: Record<string, string> = {
			upgrade: 'websocket', origin: 'https://tiecuo.pages.dev', 'sec-websocket-protocol': protocols.join(', ')
		};

		void Promise.resolve().then(async () => {
			const answer = await cloud.fetch({url: address, headers: {get: (name: string): string => headers[name] ?? null}}, cloud.env);
			this.readyState = 1;
			this.server = answer.webSocket;
			this.server.connect(this);
		});
	}

	public receive(data: Data): void {
		void Promise.resolve().then(() => this.onmessage?.({data}));
	}

	public shut(code: number): void {
		this.readyState = 3;
		void Promise.resolve().then(() => this.onclose?.({code}));
	}

	public send(data: Data): void {
		// answered by the edge without waking the room, and not billed (setWebSocketAutoResponse)
		if (data === 'ping') {
			this.receive('pong');
			return;
		}

		countSent(data);
		const {server} = this;
		server.owner.queue(() => server.owner.object.webSocketMessage(server, data));
	}

	public close(): void {
		const {server} = this;
		this.readyState = 3;

		if (server?.readyState === 1) {
			server.readyState = 3;
			server.owner.queue(() => server.owner.object.webSocketClose(server));
		}
	}
}

/** Objects by name, each handling one message after the other */
function createNamespace(make: (ctx: unknown) => any): any {
	const made = new Map<string, any>();

	return {
		idFromName: (name: string): string => name,
		get: (name: string): any => {
			if (!made.has(name)) {
				const stored = new Map<string, unknown>();
				const sockets: ServerEnd[] = [];
				let line: Promise<unknown> = Promise.resolve();
				const holder: any = {
					queue: (work: () => unknown): void => {
						line = line.then(work);
					}
				};

				holder.object = make({
					storage: {
						get: async (key: string): Promise<unknown> => stored.get(key),
						put: async (key: string, value: unknown): Promise<void> => void stored.set(key, JSON.parse(JSON.stringify(value))),
						setAlarm: async (): Promise<void> => undefined,
						deleteAlarm: async (): Promise<void> => undefined,
						deleteAll: async (): Promise<void> => stored.clear()
					},
					blockConcurrencyWhile: (work: () => unknown): unknown => work(),
					acceptWebSocket: (socket: ServerEnd): void => {
						socket.owner = holder;
						sockets.push(socket);
					},
					getWebSockets: (): ServerEnd[] => sockets.filter(socket => socket.readyState === 1)
				});
				holder.fetch = (request: unknown): unknown => holder.object.fetch(typeof request === 'string' ? {url: request} : request);
				made.set(name, holder);
			}

			return made.get(name);
		}
	};
}

function createCloud(): typeof cloud {
	const world = globalThis as any;
	world.WebSocket = FakeSocket;
	// the room keeps the second end and hands out the first: one object stands for both here
	world.WebSocketPair = function createPair(): unknown {
		const end = new ServerEnd();

		return {0: end, 1: end};
	};
	world.Response = class {
		public webSocket: unknown;
		public constructor(public body: unknown, init: {webSocket?: unknown} = {}) {
			this.webSocket = init.webSocket;
		}

		public static json(value: unknown): unknown {
			return {json: async (): Promise<unknown> => value};
		}
	};
	world.location = {href: 'https://tiecuo.pages.dev/', origin: 'https://tiecuo.pages.dev', pathname: '/', search: ''};
	world.history = {state: null, replaceState: (): void => undefined};

	let server: any;
	jest.isolateModules(() => {
		server = require('../../../../tools/duel/worker.js');
	});

	const env: any = {};
	env.ROOM = createNamespace(ctx => new server.Room(ctx, env));
	env.GATE = createNamespace(ctx => new server.Gate(ctx, env));

	return {env, fetch: server.default.fetch};
}

/* ---- the two players ---- */

interface Walk {
	/** Where the survivor is, metres from the start, and where he looks, at so many seconds of the round */
	survivor(t: number): {x: number; z: number; yaw: number};
	/** Seconds of the round at which the zombie has caught up and uses its teeth, for so long */
	bites: number[];
	/** Whether a hit lands in this frame */
	isHit(t: number, hits: number): boolean;
}

/** Runs that weave a little, a corner every six seconds and a rest now and then; a few bursts of fire */
function createUsualWalk(): Walk {
	const path: {x: number; z: number; yaw: number}[] = [];
	let x = 0;
	let z = 0;

	for (let frame = 0; frame * FrameMs <= 400000; frame++) {
		const t = frame * FrameMs / 1000;
		const leg = Math.floor(t / 6);
		// round a square, so the two stay near the start
		const yaw = (leg % 4) * Math.PI / 2 + Math.sin(t * 2) * 0.7;

		if (leg % 5 !== 4) {
			x += Math.cos(yaw) * Speed * FrameMs / 1000;
			z += Math.sin(yaw) * Speed * FrameMs / 1000;
		}

		path.push({x, z, yaw});
	}

	return {
		survivor: t => path[Math.round(t * 1000 / FrameMs)],
		bites: [90, 200],
		// four bursts of eight hits
		isHit: (t, hits) => hits < 32 && t > 40 && t % 60 >= 40 && t % 60 < 44 && Math.round(t * 1000 / FrameMs) % 10 === 0
	};
}

/** Never straight and never still; fire from the first second on, the hits that count spread so that the zombie is left standing */
function createWorstWalk(): Walk {
	return {
		survivor: t => ({x: Math.cos(t * 2.5) * 3, z: Math.sin(t * 2.5) * 3, yaw: t * 2.5 + Math.PI / 2}),
		bites: [90, 200],
		// before the head start is over nothing counts, but it is still told
		isHit: t => Math.round(t * 1000 / FrameMs) % (t < 14 ? 6 : 160) === 0
	};
}

function createSide(settings: unknown): any {
	const side: any = {};

	jest.isolateModules(() => {
		require('../../../lib/game/duel').applyDuel(settings);
		side.session = require('../../duel/session').default;
		side.DuelGame = require('./DuelGame').default;
		side.mode = require('../../../lib/game/mode');
		side.MathUtils = require('../../../lib/math/MathUtils').default;
	});

	return side;
}

async function playRound(walk: Walk): Promise<{requests: number; messages: number; perDay: number; seconds: number; round: any; sent: Record<string, number>}> {
	clock.useFakeTimers({now: Date.UTC(2026, 11, 30, 3)});
	cloud = createCloud();
	sent = {};

	const config = JSON.parse(readText('src/resources/config.json')).duel;
	const zombie = createSide(config);
	const survivor = createSide(config);

	zombie.session.open('zombie');
	await advance(1000);
	survivor.session.join(zombie.session.code);
	await advance(1000);
	expect([zombie.session.state, survivor.session.state]).toEqual(['playing', 'playing']);

	const {lat, lon} = zombie.mode.StartPlaces.zombie;
	const start = zombie.MathUtils.degrees2meters(lat, lon);
	const scale = zombie.MathUtils.getMercatorScaleFactor(lat);
	let onStruck: (isHeadShot: boolean) => void = null;

	for (const side of [zombie, survivor]) {
		side.yaw = 0;
		side.game = new side.DuelGame({
			controls: {
				get walkYaw(): number {
					return side.yaw;
				},
				feetHeight: 0,
				setPace: (): void => undefined,
				jolt: (): void => undefined
			},
			outbreak: {setGuest: (guest: any): void => {
				onStruck = guest?.onStruck ?? onStruck;
			}},
			getHeight: () => 0,
			// the walks below say where each one stands
			canStand: () => false,
			onBitten: (): void => undefined,
			isDead: () => false
		});
	}

	const rounds = [zombie.session.round, survivor.session.round];
	let t = 0;
	let hits = 0;
	const hunter = {x: 0, z: 0, yaw: 0};

	for (; (zombie.session.room || survivor.session.room) && t < 390; t += FrameMs / 1000) {
		const prey = walk.survivor(t);
		const isClose = walk.bites.some(at => t >= at && t < at + 5);
		// the zombie runs the same way a moment later, and closes up step by step before it bites
		const gap = Math.min(1, ...walk.bites.map(at => Math.max(0, at - t, t - at - 5) / 3));
		const chaser = walk.survivor(Math.max(0, t - 1.5 * gap));
		survivor.yaw = prey.yaw;
		zombie.yaw = chaser.yaw;
		const place = (p: {x: number; z: number}): [number, number] => [start.x + p.x * scale, start.y + p.z * scale];

		if (onStruck && !rounds[1].winner && walk.isHit(t, hits)) {
			onStruck(false);
			hits++;
		}

		survivor.game.update(...place(prey), scale, FrameMs / 1000, true);
		zombie.game.update(...place(chaser), scale, FrameMs / 1000, true);

		if (isClose) {
			[hunter.x, hunter.z] = place(chaser);
			// it looks at whom it sees, as a player would
			const {rival} = zombie.game;
			hunter.yaw = Math.atan2(rival.z - hunter.z, rival.x - hunter.x);
			zombie.game.bite(hunter, {scale, canSee: () => true});
		}

		await advance(FrameMs);
	}

	await advance(1000);
	const usage = await (await cloud.env.GATE.get('gate').fetch('https://gate/usage')).json();
	const day = usage.days['2026-12-30'];
	jest.useRealTimers();

	// one room with both in it, closed and accounted for
	expect([day.rooms, day.shared, day.no, usage.open]).toEqual([1, 1, 0, 0]);

	return {requests: day.used, messages: day.msgs, perDay: usage.perDay, seconds: t, round: rounds[1], sent};
}

test('a round played to its end stays within its budget, and docs/multiplayer.md says what it costs', async () => {
	const usual = await playRound(createUsualWalk());
	const worst = await playRound(createWorstWalk());
	const config = JSON.parse(readText('src/resources/config.json')).duel;

	for (const played of [usual, worst]) {
		// the whole round: head start, the full time, both bites taken, the survivor still standing
		expect(played.seconds).toBeGreaterThan(config.headStart + config.seconds);
		expect([played.round.winner, played.round.bites]).toEqual(['survivor', 2]);
		expect(played.round.shots).toBeGreaterThan(20);
	}

	const count = (value: number): string => value.toLocaleString('en-US');
	const rounds = (played: {requests: number; perDay: number}): number => Math.floor(played.perDay / played.requests);
	const rows = [
		`| 訊息 | ${count(usual.messages)} | ${count(worst.messages)} |`,
		`| 請求（20 則算 1 個，加開房、進房等固定的） | ${usual.requests} | ${worst.requests} |`,
		`| 一天 ${count(usual.perDay)} 個可打 | ${rounds(usual)} 局 | ${rounds(worst)} 局 |`,
		...[...Object.keys(Kinds), '其他'].map(name => `| ${name}（則） | ${count(usual.sent[name] ?? 0)} | ${count(worst.sent[name] ?? 0)} |`),
		// what the gate charges for coming in, on top of the messages
		`| 開房進房的固定請求（gate） | ${usual.requests - Math.ceil(usual.messages / 20)} | ${worst.requests - Math.ceil(worst.messages / 20)} |`
	];

	// every message the room counted is in one of the kinds
	for (const played of [usual, worst]) {
		expect(Object.values(played.sent).reduce((sum, n) => sum + n, 0)).toBe(played.messages);
	}
	process.stdout.write(`\n一局用量（一般走法｜一直亂轉）\n${rows.join('\n')}\n`);

	expect(usual.requests).toBeLessThanOrEqual(RoundBudget.usual);
	expect(worst.requests).toBeLessThanOrEqual(RoundBudget.worst);

	const doc = readText('docs/multiplayer.md');

	for (const row of rows) {
		expect(doc).toContain(row);
	}
}, 120000);
