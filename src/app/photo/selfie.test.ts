import * as fs from 'fs';

// The camera of the selfie (#1405): asked for and fetched only after the press, off again with every way out, and nothing of it goes anywhere

type Listener = (e: any) => void;
const heard = new Map<string, Set<Listener>>();
const kept: Record<string, string> = {};
const tracks: {readyState: string; stop(): void; addEventListener(): void}[] = [];
const fetched: string[] = [];
const asked: any[] = [];
const said: string[] = [];
const panel: {actions: any; states: string[]; onYes: () => void} = {actions: null, states: [], onYes: null};

const target = {
	addEventListener: (name: string, run: Listener): void => {
		heard.set(name, (heard.get(name) ?? new Set()).add(run));
	},
	removeEventListener: (name: string, run: Listener): void => {
		heard.get(name)?.delete(run);
	}
};
const tell = (name: string): void => [...heard.get(name) ?? []].forEach(run => run({}));
const createElement = (): object => ({
	style: {}, dataset: {}, append: (): void => {}, remove: (): void => {}, setAttribute: (): void => {}, pause: (): void => {}, play: async (): Promise<void> => {},
	getContext: (): object => ({clearRect: (): void => {}})
});
const page: any = {...target, hidden: false, createElement, body: {append: (): void => {}}, head: {append: (): void => {}}};

Object.assign(global, {
	document: page,
	window: {...target, innerWidth: 390, innerHeight: 760},
	requestAnimationFrame: (): number => 1,
	cancelAnimationFrame: (): void => {},
	fetch: async (url: string): Promise<never> => {
		fetched.push(url);
		throw new Error('no network here');
	}
});
Object.defineProperty(global, 'navigator', {configurable: true, value: {userAgent: 'test', mediaDevices: {getUserMedia: async (wanted: object) => {
	asked.push(wanted);
	const track = {readyState: 'live', stop(): void { this.readyState = 'ended'; }, addEventListener: (): void => {}};
	tracks.push(track);

	return {getTracks: (): object[] => [track]};
}}}});

jest.mock('~/app/debug', (): object => ({getGameStorage: (): object => ({
	getItem: (key: string): string => kept[key] ?? null,
	setItem: (key: string, value: string): void => {
		kept[key] = value;
	}
})}));
jest.mock('./SelfiePanel', () => ({__esModule: true, default: class {
	public constructor(_screen: unknown, actions: object) { panel.actions = actions; }
	public setState(state: string): void { panel.states.push(state); }
	public ask(onYes: () => void): void { panel.onYes = onYes; }
	public setSize(): void {}
	public setSeated(): void {}
	public destroy(): void {}
}}));

const Selfie = require('./Selfie').default;
const {CUTOUT_FILES} = require('../../../partmoor/selfie/cutout.js');
const settle = (): Promise<void> => new Promise(done => setTimeout(done, 5));
const create = (): {selfie: any; changes: boolean[]} => {
	const changes: boolean[] = [];

	return {selfie: new Selfie({say: (words: string) => said.push(words), hasPicture: false}, (isOn: boolean) => changes.push(isOn)), changes};
};
const live = (): number => tracks.filter(track => track.readyState === 'live').length;

test('nothing is asked or fetched before the press, and the first time it is said what happens to the picture', async () => {
	const {selfie} = create();

	await settle();
	expect([asked.length, fetched.length]).toEqual([0, 0]);

	panel.actions.toggle();
	await settle();
	expect([asked.length, fetched.length, typeof panel.onYes]).toEqual([0, 0, 'function']);

	panel.onYes();
	await settle();
	expect(asked).toEqual([{audio: false, video: {facingMode: 'user', width: {ideal: 1280}, height: {ideal: 960}}}]);
	expect([selfie.isOn, live()]).toEqual([true, 1]);
	// only the files of one fixed version
	expect(fetched.length).toBeGreaterThan(0);
	expect(fetched.filter(url => !CUTOUT_FILES.roots.some((root: string) => url.startsWith(root)))).toEqual([]);
	selfie.stop();
	expect([selfie.isOn, live()]).toEqual([false, 0]);
});

test.each([
	['the button', (): void => panel.actions.toggle()],
	['leaving photo mode', null],
	['another tab', (): void => {
		page.hidden = true;
		tell('visibilitychange');
		page.hidden = false;
	}],
	['leaving the page', (): void => tell('pagehide')]
])('the camera goes off: %s', async (_way, leave) => {
	const {selfie, changes} = create();

	panel.actions.toggle();
	await settle();
	expect([selfie.isOn, live()]).toEqual([true, 1]);
	(leave ?? ((): void => selfie.stop()))();
	expect([selfie.isOn, live(), changes[changes.length - 1], selfie.layers]).toEqual([false, 0, false, []]);
	selfie.stop();
});

test('no camera: said in words, and the scenery can still be taken', async () => {
	const {selfie} = create();
	const {mediaDevices} = navigator;

	for (const [name, words] of [['NotAllowedError', '沒有鏡頭權限'], ['NotFoundError', '找不到鏡頭']]) {
		(navigator as any).mediaDevices = {getUserMedia: async (): Promise<never> => {
			throw Object.assign(new Error(), {name});
		}};
		panel.actions.toggle();
		await settle();
		expect(said[said.length - 1]).toContain(words);
		expect(said[said.length - 1]).toContain('風景照照樣能拍');
		expect([selfie.isOn, panel.states[panel.states.length - 1]]).toEqual([false, 'off']);
	}

	(navigator as any).mediaDevices = mediaDevices;
	selfie.stop();
});

const Fetches: Record<string, string> = {
	'cutout.js': 'fetch(root+name,{integrity:hashes[name],credentials:\'omit\',referrerPolicy:\'no-referrer\'}'
};

test('no line of photo mode sends anything, and the report takes the canvas of the game alone', () => {
	const files = ['PhotoMode.ts', 'PhotoScreen.ts', 'Selfie.ts', 'SelfiePanel.ts', 'portraitPart.ts'].map(file => `src/app/photo/${file}`)
		.concat(['frontcam', 'cutout', 'photo', 'phoneturn'].map(part => `partmoor/selfie/${part}.js`));

	for (const file of files) {
		const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
		const found = code.match(/sendBeacon|XMLHttpRequest|WebSocket|RTCPeerConnection|MediaRecorder|indexedDB|localStorage|createReport|\bfetch\([^)]*/g) ?? [];

		// the files of the model come, nothing goes: no method, no body
		const [name] = Object.keys(Fetches).filter(part => file.endsWith(part));

		expect([file, found]).toEqual([file, name ? [Fetches[name]] : []]);
	}

	expect(fs.readFileSync('src/app/screenshot.ts', 'utf8').match(/getElementById\('\w+'\)/g)).toEqual(['getElementById(\'canvas\')', 'getElementById(\'canvas\')']);
});

test('the part that is not shipped with the game: one commit of ours, and its hash', () => {
	const {PortraitFile} = require('./portraitPart');

	expect(PortraitFile.url).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/gh\/sunososobro-hub\/partmoor@[0-9a-f]{40}\/dist\/portrait\.js$/);
	expect(PortraitFile.integrity).toMatch(/^sha384-[A-Za-z0-9+/]{64}$/);
});
