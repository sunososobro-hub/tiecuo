import weather from '~/app/world/weather/Weather';
import ControlsSystem from '~/app/systems/ControlsSystem';
import SceneSystem from '~/app/systems/SceneSystem';
import createRain from './rain';

// both names lead to the same file here, so both are the same
jest.mock('three/webgpu', () => ({MathUtils: {smoothstep: (x: number, a: number, b: number): number => x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a)}}), {virtual: true});
jest.mock('three/tsl', () => ({MathUtils: {smoothstep: (x: number, a: number, b: number): number => x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a)}}), {virtual: true});
jest.mock('~/app/systems/ControlsSystem', () => ({__esModule: true, default: class {}}));
jest.mock('~/app/systems/SceneSystem', () => ({__esModule: true, default: class {}}));
jest.mock('~/app/three/engineChoice', () => ({isPhone: (): boolean => false}));

const controls = {isInCar: false, isThirdPerson: false, isSwimming: false, collision: {getRoofHeight: (): number | null => null}};
const position = {x: 0, y: 2, z: 0};
const made = {object: {visible: false, name: ''}, uniforms: {uColor: {value: {setRGB: jest.fn()}}}, update: jest.fn()};
const add = jest.fn();
const context = {
	systemManager: {getSystem: (kind: unknown): unknown => kind === ControlsSystem ? controls : kind === SceneSystem ? {objects: {camera: {position}}} : null},
	warmup: {prepare: (): Promise<void> => Promise.resolve()}, scene: {add}, camera: {position}, mapShare: 0,
	heights: {isKnown: (): boolean => true, getHeightAt: (): number => 0}, sky: {horizon: {value: {r: 0.5, g: 0.5, b: 0.5}}}
};

test('dry: nothing is made. Rain: hidden in a car seen from within, under a roof and under water, and gone high above the ground', async () => {
	const create = jest.spyOn(Partmoor, 'createRain').mockReturnValue(made as unknown as PartmoorRain);
	const part = createRain(context as any);
	const told = (): {amount: number; inside: boolean} => {
		made.update.mockClear();
		part.update(1);

		return made.update.mock.calls[0][2];
	};

	part.update(1);
	expect(create).not.toHaveBeenCalled();

	weather.share([['rain', 0]], 1, () => 0);
	part.update(1);
	await Promise.resolve();
	expect(add).toHaveBeenCalledWith(made.object);
	expect(told()).toMatchObject({amount: 0.7, inside: false, wind: weather.state.wind});

	controls.isInCar = true;
	expect(told().inside).toBe(true);
	controls.isThirdPerson = true;
	expect(told().inside).toBe(false);
	controls.isInCar = false;

	controls.collision.getRoofHeight = (): number => 9;
	expect(told().inside).toBe(true);
	position.y = 10;
	expect(told().inside).toBe(false);
	controls.collision.getRoofHeight = (): null => null;

	controls.isSwimming = true;
	position.y = -1;
	expect(told().inside).toBe(true);
	controls.isSwimming = false;

	position.y = 600;
	expect(told().amount).toBe(0);

	weather.share([['clear', 0]], 1, () => 0);
	made.object.visible = true;
	part.update(1);
	expect(made.object.visible).toBe(false);
});
