jest.mock('~/app/three/nightDepth', () => ({__esModule: true, default: (): any => ({node: null, night: {value: 0}})}));
jest.mock('~/app/three/townMist', () => ({withTownMist: (): any => ({})}));
import {readFileSync} from 'fs';
import '../../../partmoor/outdoor.js';
import MapLight from './light';
import {getShadowFar, getShadowSize, setShadowBias} from './shadowTuning';
import {applyTuning} from '~/lib/game/tuning';

// The real numbers of partmoor, without a graphics card and without the rest of the game
jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
jest.mock('three/tsl', () => ({}), {virtual: true});
jest.mock('three/addons/tsl/display/GTAONode.js', () => ({ao: null}), {virtual: true});
jest.mock('three/addons/tsl/display/BloomNode.js', () => ({bloom: null}), {virtual: true});
jest.mock('~/app/SystemManager', () => ({}));
// the shaders' numbers of the colour grade, as plain ones
jest.mock('~/app/three/film', () => ({createFilm: (): any => ({film: {}, update: (): void => {}})}));
jest.mock('~/app/systems/MapTimeSystem', () => ({default: 'time'}));
jest.mock('~/app/systems/SceneSystem', () => ({default: 'scene'}));
jest.mock('~/app/systems/TerrainSystem', () => ({default: 'terrain'}));
jest.mock('~/app/systems/SettingsSystem', () => ({default: 'settings'}));

const {OUTDOOR_KEYS, outdoorMoment} = Partmoor as any;

/** The map's light with the sun so many degrees high, and a stand-in for partmoor's that keeps what it was asked */
function createLight(height: number): {light: any; asked: any; update: () => void} {
	const asked: any = {};
	const color = (): any => ({value: {setRGB: (): void => {}}});
	const renderer = {toneMappingExposure: 1};
	const createOutdoorLight = (_three: any, _tsl: any, options: any): any => ({
		uniforms: {air: {value: 1}, zenith: color(), horizon: color(), fill: color()},
		filmColor: (): void => {},
		finish: (): any => ({}),
		toLight: {x: 0, y: 1, z: 0},
		// as in partmoor/outdoor.js: the options are read again in every frame
		apply: (now: any): any => {
			const moment = outdoorMoment(height, {...options, clouds: now.clouds, mist: now.mist});

			options.sun.intensity = 1;
			Object.assign(asked, now, {moment: {...moment}, moon: [...options.moon], cloudLayer: options.cloudLayer, naturalStars: options.naturalStars, bounceAlways: options.bounceAlways});

			return moment;
		}
	});
	const angle = height * Math.PI / 180;
	const systems: Record<string, any> = {
		time: {sunDirection: {x: -Math.cos(angle), y: -Math.sin(angle), z: 0}, moonDirection: {x: 0, y: -1, z: 0}},
		scene: {objects: {camera: {position: {x: 0, z: 0}}}},
		terrain: {terrainHeightProvider: {getHeightGlobalInterpolated: (): number => 0}}
	};
	const light: any = new MapLight(renderer, {add: (): void => {}}, {}, {createOutdoorLight, OUTDOOR_KEYS} as any);

	return {light, asked, update: () => light.update({getSystem: (name: string) => systems[name]} as any, light.sun.position.clone())};
}

beforeAll(() => {
	(global as any).location = {search: ''};
});
afterEach(() => {
	applyTuning();
	(global as any).location.search = '';
});

test('the cloud layer is enabled by default and can be disabled without changing the weather', () => {
	(global as any).location.search = '?cloud=0.44';
	const enabled = createLight(40);

	enabled.update();
	expect(enabled.asked.cloudLayer).toBe(true);
	expect(enabled.asked.clouds).toBe(0.44);

	(global as any).location.search = '?cloud=0.44&cloudlayer=0';
	const disabled = createLight(40);

	disabled.update();
	expect(disabled.asked.cloudLayer).toBe(false);
	expect(disabled.asked.clouds).toBe(0.44);
	expect(disabled.asked.moment).toEqual(enabled.asked.moment);
});

test('the land has one colour in every picture quality and while it loads, not only with the step that throws light back (#1411)', () => {
	const {asked, update} = createLight(40);

	update();
	// what it does to the picture is checked in partmoor test/outdoor.mjs, on WebGPU and WebGL 2; here that it is asked for, of a copy that knows it
	expect(asked.bounceAlways).toBe(true);
	expect(readFileSync('partmoor/outdoor.js', 'utf8')).toContain('.bounceAlways');
});

test('natural stars are enabled by default and can be disabled without changing outdoor lighting', () => {
	const enabled = createLight(-25);
	enabled.update();
	expect(enabled.asked.naturalStars).toBe(true);

	(global as any).location.search = '?naturalstars=0';
	const disabled = createLight(-25);
	disabled.update();
	expect(disabled.asked.naturalStars).toBe(false);
	expect(disabled.asked.moment).toEqual(enabled.asked.moment);
	expect(disabled.asked.cloudLayer).toBe(enabled.asked.cloudLayer);
});

test('without a config the light is what it always was', () => {
	const {asked, light, update} = createLight(-14);

	update();
	expect(asked.fillPower).toBe(1);
	expect(asked.moon).toEqual([0.25, 0.34, 0.54]);
	expect(asked.moment.fill).toEqual(OUTDOOR_KEYS[6].fill.map((v: number) => v * 0.36));
	asked.moment.zenith.forEach((v: number, i: number) => expect(v).toBeCloseTo(OUTDOOR_KEYS[6].zenith[i], 10));
	expect(light.sun.intensity).toBe(1);
});

test('a row with one colour changes that one and nothing becomes NaN', () => {
	applyTuning({light: {keys: [{el: 45, sun: [9, 0, 0]}, {el: 20, sky: [3, 2, 1]}]}});

	const high = createLight(60);
	const low = createLight(20);

	high.update();
	low.update();
	expect(high.asked.moment.sun[0]).toBeGreaterThan(high.asked.moment.sun[1]);
	expect(low.asked.moment.zenith[0]).toBeGreaterThan(low.asked.moment.zenith[2]);

	for (const {moment} of [high.asked, low.asked]) {
		expect(Object.values(moment).flat().every(Number.isFinite)).toBe(true);
	}
});

test('a config that comes after the start counts from the next frame on, and does not add up', () => {
	const {asked, light, update} = createLight(-14);

	update();

	const hands = light.skyLight.intensity;
	const color = light.skyLight.color.clone();

	applyTuning({light: {moon: 2, fill: 1.5, sun: 0.5, keys: [{el: -14, fill: [1, 1, 1]}, {el: -14, fill: [2, 2, 2]}]}});

	for (let frame = 0; frame < 3; frame++) {
		update();
		expect(asked.moon).toEqual([0.5, 0.68, 1.08]);
		expect(asked.moment.fill).toEqual([0.36, 0.36, 0.36]);
		expect(asked.fillPower).toBe(1.5);
		expect(light.sun.intensity).toBe(0.5);
	}

	applyTuning({light: {fill: 1.5}});
	update();
	update();
	expect(light.skyLight.intensity).toBeCloseTo(hands * 1.5, 10);
	expect(light.skyLight.color).toEqual(color);

	applyTuning();
	update();
	expect(light.skyLight.intensity).toBe(hands);
	expect(light.skyLight.color).toEqual(color);
});

test('the four numbers of the shadows reach the maps that are there already', () => {
	const sun = {bias: 0, normalBias: 0};
	const maps = [{...sun}, {...sun}, {...sun}];

	setShadowBias(sun, maps);
	expect(maps.map(({bias}) => bias)).toEqual([-0.0002, -0.0004, -0.0002 * 3]);
	expect([getShadowSize('high', false), getShadowSize('medium', false), getShadowSize('medium', true)]).toEqual([4096, 2048, 1024]);
	expect([getShadowFar(false), getShadowFar(true)]).toEqual([1200, 400]);

	applyTuning({light: {shadowBias: -0.001, shadowNormalBias: 0.2, shadowSize: 0.5, shadowFar: 2}});
	setShadowBias(sun, maps);
	expect(sun).toEqual({bias: -0.001, normalBias: 0.2});
	expect(maps[1]).toEqual({bias: -0.002, normalBias: 0.2});
	expect(getShadowSize('high', false)).toBe(2048);
	expect(getShadowFar(true)).toBe(800);
});
