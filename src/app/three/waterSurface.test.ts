import Menu from "~/app/menu/menuState";
import {getOpenSea, getSeaSurface, getStream} from "./waterSurface";

jest.mock('three/webgpu', () => ({}), {virtual: true});
jest.mock('three/tsl', () => ({
	cameraPosition: {sub: jest.fn()},
	vec3: (...values: number[]): number[] => values,
	mix: (from: unknown, to: unknown, weight: () => number): (() => unknown) => () => weight() === 1 ? to : from,
	uniform: (): object => ({onRenderUpdate: (update: () => number): (() => number) => update})
}), {virtual: true});
jest.mock('../../../partmoor/water.js', () => ({}));
jest.mock('./waterExtras', () => ({getWaterExtras: (): object => ({})}));
jest.mock('~/app/menu/menuState', () => ({__esModule: true, default: {mode: 'zombie'}}));

const surface = jest.fn();

beforeAll(() => {
	(globalThis as any).Partmoor = {clearWaterNodes: (): object => ({surface})};
});

afterAll(() => {
	delete (globalThis as any).Partmoor;
});

afterEach(() => {
	Menu.mode = 'zombie';
	surface.mockClear();
});

test('the near sea updates its palette when the player switches mode', () => {
	const waves = {};
	getSeaSurface(null, null, null, null, null, null, waves);
	const [input, look] = surface.mock.calls[0];
	const palette = (): unknown[] => [look.shallow(), look.middle(), look.shelf(), look.depthAt()];

	expect(input.waves).toBe(waves);
	expect(look.deep).toBe('#152f3a');
	expect(palette()).toEqual([[89 / 255, 105 / 255, 90 / 255], [38 / 255, 71 / 255, 74 / 255], 2.6, 13]);
	Menu.mode = 'relax';
	expect(palette()).toEqual([[113 / 255, 239 / 255, 203 / 255], [20 / 255, 158 / 255, 170 / 255], 7, 40]);
	Menu.mode = 'infect';
	expect(palette()).toEqual([[89 / 255, 105 / 255, 90 / 255], [38 / 255, 71 / 255, 74 / 255], 2.6, 13]);
});

test('the stream and the distant sea keep the original palette in relax mode', () => {
	Menu.mode = 'relax';
	const flow = {};
	getStream(null, null, null, null, null, null, flow);
	getOpenSea(null, null, null, null, null);
	expect(surface.mock.calls[0][0].flow).toBe(flow);

	for (const [, look] of surface.mock.calls) {
		expect(look).toMatchObject({shallow: '#59695a', middle: '#26474a', deep: '#152f3a'});
		expect(look).not.toHaveProperty('shelf');
		expect(look).not.toHaveProperty('depthAt');
	}
});
