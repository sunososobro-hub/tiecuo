// From the shutter to the photo of a selfie (#1441): the careful cut where there is one, and a photo all the same where it is not there, too slow or broken

type Listener = (e: any) => void;
const camera = {live: false, opening: false, video: {id: 'video', videoWidth: 1280, videoHeight: 960}, off: null as (why: string) => void, asked: null as object};
const portrait = {trouble: '', loaded: false, loads: 0, load: async (): Promise<void> => {}, cut: null as () => Promise<object>, asked: [] as any[], released: 0, options: null as any};
const quick = {id: 'quick', width: 640, height: 480};
const cutout = {loaded: false, load: async (): Promise<void> => {}, picture: null as object, options: null as any, look: null as any};
const drawn: string[] = [];
const panel: {actions: any} = {actions: null};
const nextFrames: Listener[] = [];

jest.mock('../../../partmoor/selfie/frontcam.js', () => ({createFrontCam: ({onClose}: {onClose: (why: string) => void}): object => ({
	get live(): boolean { return camera.live; }, get opening(): boolean { return false; }, get video(): object { return camera.video; },
	open: async (asked: object): Promise<object> => {
		camera.live = true;
		camera.asked = asked;
		camera.off = (why): void => {
			if (camera.live) {
				camera.live = false;
				onClose(why);
			}
		};

		return {ok: true};
	},
	close: (): void => camera.off('closed'), destroy: (): void => camera.off?.('closed')
})}));
jest.mock('../../../partmoor/selfie/cutout.js', () => ({createCutout: (options: object): object => {
	cutout.options = options;

	return {
		get loaded(): boolean { return cutout.loaded; }, get ready(): boolean { return Boolean(cutout.picture); }, get picture(): object { return cutout.picture; },
		load: (): Promise<void> => cutout.load(), set look(look: object) { cutout.look = look; }, step: async (): Promise<boolean> => true,
		dress: (person: any): object => ({...person, id: `dressed ${person.id}`}), stop: (): void => { cutout.picture = null; }, release: (): void => {}
	};
}}));
jest.mock('./portraitPart', () => ({loadPortraitPart: async (): Promise<object> => {
	if (portrait.trouble === 'no part') {
		throw new Error('portrait: the part did not come');
	}

	return {
	portraitTrouble: (): string => portrait.trouble,
	createPortrait: (options: object): object => {
		portrait.options = options;

		return {
			get loaded(): boolean { return portrait.loaded; },
			load: (): Promise<void> => {
				portrait.loads++;

				return portrait.load();
			},
			cut: (source: any, {guard}: any): Promise<object> => {
				portrait.asked.push([source.id, guard.id]);

				return portrait.cut();
			},
			release: (): void => { portrait.released++; portrait.loaded = false; }
		};
	}
	};
}}));
jest.mock('../../../partmoor/selfie/photo.js', () => ({
	createFigure: (): object => ({at: {scale: 1, mirror: true}, bind: () => (): void => {}, place: (): void => {}, draw: (_g: unknown, _w: number, _h: number, {id}: {id: string}): number => drawn.push(id)}),
	sceneTone: (): object => ({bright: 1, tint: null}),
	composePhoto: (source: any, {layers = []}: any = {}): object => {
		layers.forEach((layer: Listener) => layer(null));

		return {id: 'photo', of: source.id};
	},
	photoFile: async (): Promise<object> => ({name: 'file'})
}));
jest.mock('../../../partmoor/selfie/phoneturn.js', () => ({createPhoneTurn: (): object => ({ask: (): void => {}, start: (): void => {}, stop: (): void => {}, step: (): object => ({yaw: 0, pitch: 0})})}));
jest.mock('./SelfiePanel', () => ({__esModule: true, default: class {
	public constructor(_screen: unknown, actions: object) { panel.actions = actions; }
	public setState(): void {}
	public ask(onYes: () => void): void { onYes(); }
	public setSize(): void {}
	public setSeated(): void {}
	public destroy(): void {}
}}));

const shown: [object, boolean][] = [];
const busy: boolean[] = [];

jest.mock('./PhotoScreen', () => ({__esModule: true, default: class {
	public hasPicture = false;
	public constructor(public readonly actions: any) { page.now = this; }
	public setZoom(): void {}
	public say(): void {}
	public setBusy(is: boolean): void { busy.push(is); }
	public show(file: object, isSelfie: boolean): void { shown.push([file, isSelfie]); }
	public addTools(): void {}
	public closePicture(): boolean { return false; }
	public destroy(): void {}
}}));
jest.mock('~/app/debug', () => ({getGameStorage: (): object => ({getItem: (): string => '1', setItem: (): void => {}})}));
jest.mock('~/app/screenshot', () => ({photoFrame: {isSharp: false}, onNextFrame: (use: Listener): number => nextFrames.push(use)}));
jest.mock('~/app/sideways', () => ({default: {hold: (): void => {}}, __esModule: true}));
jest.mock('~/app/systems/ControlsSystem', () => ({default: 'controls', __esModule: true}));
jest.mock('~/app/systems/SceneSystem', () => ({default: 'scene', __esModule: true}));
jest.mock('~/app/systems/TerrainSystem', () => ({default: 'terrain', __esModule: true}));
jest.mock('~/app/menu/menuState', () => ({default: {mode: 'relax', open: false}, __esModule: true}));

const page: {now: any} = {now: null};
const listeners = {addEventListener: (): void => {}, removeEventListener: (): void => {}};
const createElement = (): any => ({
	style: {}, dataset: {}, width: 0, height: 0, id: '', remove: (): void => {},
	getContext(): object {
		return {
			clearRect: (): void => {},
			drawImage: (source: any): void => {
				this.id = `copy of ${source.id}`;
			}
		};
	}
});

Object.assign(global, {
	window: {...listeners, innerWidth: 390, innerHeight: 760}, requestAnimationFrame: (): number => 1, cancelAnimationFrame: (): void => {},
	document: {...listeners, createElement, body: {append: (): void => {}}, getElementById: (): object => ({}), documentElement: {classList: {add: (): void => {}, remove: (): void => {}}}}
});

const {openPhoto} = require('./PhotoMode');
const {photoFrame} = require('~/app/screenshot');
const settle = (): Promise<void> => new Promise(done => setTimeout(done, 5));
const drawFrames = (): void => {
	for (let i = 0; i < 6; i++) {
		nextFrames.splice(0).forEach(use => use({id: 'scenery'}));
	}
};

beforeEach(async () => {
	Object.assign(portrait, {trouble: '', loaded: false, loads: 0, asked: [], load: async (): Promise<void> => { portrait.loaded = true; }, cut: async () => ({id: 'careful', width: 1280, height: 960})});
	Object.assign(cutout, {loaded: false, picture: null, load: async (): Promise<void> => { cutout.loaded = true; }});
	jest.spyOn(console, 'warn').mockImplementation(() => {});
	jest.spyOn(console, 'log').mockImplementation(() => {});
	[drawn, shown, busy, nextFrames].forEach(list => list.splice(0));
});
afterEach(() => page.now.actions.close());

const openSelfie = async (): Promise<void> => {
	const navigator: any = {yaw: 1, pitch: 0, isThirdPerson: false, lens: null, ride: null};
	const controls = {navigator, walkState: 'walking', ride: null as object, getLatLon: () => ({lat: 22.65498, lon: 121.47393})};

	openPhoto({getSystem: (name: string) => name === 'controls' ? controls : {objects: {camera: {fov: 40}}}}, async () => '');
	expect(portrait.loads).toBe(0);
	panel.actions.toggle();
	await settle();
	cutout.picture = quick;
};
const shoot = async (): Promise<void> => {
	page.now.actions.shoot();
	drawFrames();
	await settle();
};

test('the careful cut of the moment of the press is in the photo, and until then one sees that it is being made', async () => {
	let finish: (person: object) => void;

	portrait.cut = (): Promise<object> => new Promise(done => { finish = done; });
	await openSelfie();
	expect([portrait.loads, camera.asked]).toEqual([1, {width: 1280, height: 960}]);
	await shoot();
	expect([portrait.asked, busy, shown, photoFrame.isSharp]).toEqual([[['video', 'quick']], [true], [], false]);
	// a second press does nothing
	await shoot();
	expect(portrait.asked.length).toBe(1);
	finish({id: 'careful', width: 1280, height: 960});
	await settle();
	expect([drawn, busy, shown]).toEqual([['dressed careful'], [true, false], [[{name: 'file'}, true]]]);
	await shoot();
	expect(portrait.asked.length).toBe(2);
});

test.each([
	['the person saves data', (): void => { portrait.trouble = 'saving'; }, 0, 0],
	['little memory', (): void => { portrait.trouble = 'memory'; }, 0, 0],
	['the part itself does not come', (): void => { portrait.trouble = 'no part'; }, 0, 0],
	['not there yet', (): void => { portrait.load = (): Promise<void> => new Promise(() => {}); }, 1, 0],
	['it cannot be fetched, or is not the file it should be', (): void => { portrait.load = (): Promise<void> => Promise.reject(new Error('HTTP 503')); }, 1, 0],
	['too slow', (): void => { portrait.cut = (): Promise<object> => Promise.reject(Object.assign(new Error('slow'), {why: 'slow'})); }, 1, 1],
	['it breaks', (): void => { portrait.cut = (): Promise<object> => Promise.reject(Object.assign(new Error('failed'), {why: 'failed'})); }, 1, 1]
])('a photo all the same, with the quick cut: %s', async (_why, arrange, loads, cuts) => {
	arrange();
	await openSelfie();
	await shoot();
	expect([portrait.loads, portrait.asked.length]).toEqual([loads, cuts]);
	expect([drawn, busy, shown]).toEqual([['copy of quick'], [true, false], [[{name: 'file'}, true]]]);
});

test('the camera goes off while the photo is made: the person is still in it, and the memory is given back', async () => {
	let fail: (error: Error) => void;

	portrait.cut = (): Promise<object> => new Promise((_done, refuse) => { fail = refuse; });
	await openSelfie();
	await shoot();

	const before = portrait.released;

	camera.off('hidden');
	expect(portrait.released).toBe(before + 1);
	fail(new Error('released'));
	await settle();
	expect([drawn, shown.length, busy]).toEqual([['copy of quick'], 1, [true, false]]);
});

test('without the quick cut nothing finer is fetched, and a picture of the scenery waits for nobody', async () => {
	cutout.load = (): Promise<void> => Promise.reject(new Error('offline'));
	await openSelfie();
	expect(portrait.loads).toBe(0);
	camera.off('closed');
	page.now.actions.shoot();
	drawFrames();
	await settle();
	expect([drawn, busy, shown]).toEqual([[], [], [[{name: 'file'}, false]]]);
});

test('the edge, the light parts and the limits come from the settings', () => {
	expect(cutout.options).toMatchObject({trim: 4, smear: 8});
	expect(portrait.options).toEqual({size: 448, timeout: 5000, memory: 4});
});
