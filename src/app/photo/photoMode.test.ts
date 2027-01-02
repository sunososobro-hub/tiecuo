import type {View} from './lens';

// Photo mode without a page (#1405): what it does to the way one looks, and that it all comes back

const held: string[] = [];
const heard = new Map<string, Set<(e: any) => void>>();
const classes = new Set<string>();

jest.mock('~/app/sideways', () => ({default: {hold: (way: string): number => held.push(way)}, __esModule: true}));
jest.mock('~/app/systems/ControlsSystem', () => ({default: 'controls', __esModule: true}));
jest.mock('~/app/systems/SceneSystem', () => ({default: 'scene', __esModule: true}));
jest.mock('~/app/systems/TerrainSystem', () => ({default: 'terrain', __esModule: true}));
jest.mock('~/app/menu/menuState', () => ({default: {mode: 'relax', open: false}, __esModule: true}));
jest.mock('./PhotoScreen', () => ({default: class {
	public hasPicture = false;
	public setZoom(): void {}
	public say(): void {}
	public show(): void {}
	public addTools(): void {}
	public closePicture(): boolean { return false; }
	public destroy(): void {}
}, __esModule: true}));
jest.mock('./Selfie', () => ({default: class {
	public isOn = false;
	public aim(): null { return null; }
	public isHit(): boolean { return false; }
	public stop(): void {}
}, __esModule: true}));

const view: View = {eye: {x: 1, y: 2, z: 3}, yaw: 0, pitch: 0, camera: {x: 1, y: 2, z: 3}, isSeated: false, aspect: 1, seconds: 0.016};
const listeners = {
	addEventListener: (name: string, run: (e: any) => void): void => {
		heard.set(name, (heard.get(name) ?? new Set()).add(run));
	},
	removeEventListener: (name: string, run: (e: any) => void): void => {
		heard.get(name)?.delete(run);
	}
};

Object.assign(global, {
	window: {...listeners, innerWidth: 390, innerHeight: 760},
	document: {
		...listeners, getElementById: (): object => ({}),
		documentElement: {classList: {add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name)}}
	}
});

const {openPhoto} = require('./PhotoMode');
const Menu = require('~/app/menu/menuState').default;

const createGame = (navigator: object, walkState: string = 'walking'): {getSystem: (name: string) => object} => {
	const controls = {
		navigator, walkState, get ride(): object { return (navigator as any).ride; }, getLatLon: () => ({lat: 22.65498, lon: 121.47393})
	};

	return {getSystem: name => name === 'controls' ? controls : {objects: {camera: {fov: 40}}}};
};
const press = (code: string): void => [...heard.get('keydown')].forEach(run => run({code, stopPropagation: (): void => {}}));
const nameOf = async (): Promise<string> => '';

test.each([[true, 'behind the shoulder'], [false, 'through the own eyes']])('the way one looked comes back: %s, %s', isThirdPerson => {
	const navigator: any = {yaw: 1, pitch: 0.2, isThirdPerson, lens: null, ride: null};

	held.length = 0;
	openPhoto(createGame(navigator), nameOf);
	expect(navigator.lens).not.toBeNull();
	// as the page is held, and as wide as the game shows there
	expect([held, [...classes]]).toEqual([['portrait'], ['photo-on']]);
	expect(navigator.lens.fov).toBeGreaterThan(70);
	expect(navigator.lens.aim(view)).toBeNull();

	Object.assign(navigator, {yaw: 2.5, pitch: -0.4, isThirdPerson: !isThirdPerson});
	press('Escape');
	expect(navigator).toMatchObject({yaw: 1, pitch: 0.2, isThirdPerson, lens: null});
	expect([held, classes.size, [...heard.values()].reduce((sum, set) => sum + set.size, 0)]).toEqual([['portrait', 'landscape'], 0, 0]);
});

test('in a moving train one goes on looking where one looked last', () => {
	const navigator: any = {yaw: 1, pitch: 0, isThirdPerson: false, lens: null, ride: {seat: {}}};

	openPhoto(createGame(navigator), nameOf);
	navigator.yaw = 2;
	press('Escape');
	expect(navigator).toMatchObject({yaw: 2, lens: null});
});

test('only in the scenery, and only with somebody there', () => {
	const navigator: any = {yaw: 0, pitch: 0, isThirdPerson: false, lens: null, ride: null};

	openPhoto(createGame(navigator, 'landing'), nameOf);

	for (const mode of ['zombie', 'infect', 'race', 'guess']) {
		Menu.mode = mode;
		openPhoto(createGame(navigator), nameOf);
	}

	Menu.mode = 'relax';
	expect(navigator.lens).toBeNull();
});
